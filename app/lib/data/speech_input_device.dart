// The real SpeechInput, over the phone's own speech recognition (the speech_to_text plugin, as the earlier app uses). Android's manifest patch already declares the recognition service it needs. When a message is over is decided in one_utterance.dart.
import 'dart:async';
import 'dart:ui' show PlatformDispatcher;

import 'package:flutter/foundation.dart';
import 'package:speech_to_text/speech_recognition_error.dart';
import 'package:speech_to_text/speech_recognition_result.dart';
import 'package:speech_to_text/speech_to_text.dart';

import 'one_utterance.dart';
import 'speech_input.dart';

class DeviceSpeechInput implements SpeechInput, LiveSpeech {
  /// [language] is the English of the country the business is in.
  DeviceSpeechInput({this.language = 'en_ZA'});
  final String language;

  final SpeechToText _stt = SpeechToText();
  OneUtterance? _now;
  Future<void>? _choosing;
  String? _locale;
  bool _languageFailed = false;

  @override
  final ValueNotifier<String> soFar = ValueNotifier<String>('');
  @override
  final ValueNotifier<double> loudness = ValueNotifier<double>(0);

  void _onResult(SpeechRecognitionResult r) {
    final now = _now;
    if (now == null || now.over) return;
    if (r.recognizedWords.trim().isNotEmpty) soFar.value = r.recognizedWords.trim();
    now.heard(r.recognizedWords, last: r.finalResult);
  }

  /// Android gives about -2 for silence to 10 for a loud voice.
  void _onLoudness(double level) => loudness.value = (_now?.over ?? true) ? 0 : ((level + 2) / 12).clamp(0.0, 1.0).toDouble();

  void _onStatus(String s) {
    if (s == 'done' || s == 'notListening') _now?.closing();
  }

  void _onError(SpeechRecognitionError e) {
    if (_locale != null && e.errorMsg.contains('language')) {
      _languageFailed = true;   // the phone lists it but cannot use it now: its own choice from here on
    }
    _now?.finish();
  }

  /// Asked of the phone once. The first tap does not wait long for the answer: it is then used from the next one.
  Future<void> _choose() async {
    try {
      final all = await _stt.locales();
      _locale = languageFor(language, phoneLanguage: PlatformDispatcher.instance.locale.languageCode, available: all.map((l) => l.localeId));
    } catch (_) {
      _locale = null;
    }
  }

  Future<String?> _once() async {
    soFar.value = '';
    final now = _now = OneUtterance(onEnough: () => unawaited(_close()));
    try {
      await _stt.listen(onResult: _onResult, onSoundLevelChange: _onLoudness, localeId: _languageFailed ? null : _locale);
    } catch (_) {
      now.finish();
      rethrow;
    }
    final words = await now.words;
    loudness.value = 0;
    return words;
  }

  Future<void> _close() async {
    try {
      await _stt.stop();
    } catch (_) {
      _now?.finish();
    }
  }

  @override
  Future<String?> listen() async {
    final ok = await _stt.initialize(onStatus: _onStatus, onError: _onError);
    if (!ok) return null;
    await (_choosing ??= _choose()).timeout(const Duration(milliseconds: 400), onTimeout: () {});
    final failedBefore = _languageFailed, words = await _once();
    if (words == null && _languageFailed && !failedBefore) return _once();   // the phone could not use the language asked for
    return words;
  }

  @override
  Future<void> stop() async {
    _now?.closing();
    await _close();
  }
}
