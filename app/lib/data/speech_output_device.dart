// The phone's own voice (flutter_tts) and its screen (wakelock_plus). Android's manifest patch declares the speaking service. Nothing said here leaves the phone through The Office.
import 'dart:async';
import 'dart:ui' show PlatformDispatcher;

import 'package:flutter_tts/flutter_tts.dart';
import 'package:wakelock_plus/wakelock_plus.dart';

import 'best_voice.dart';
import 'speech_output.dart';

class DeviceSpeechOutput implements SpeechOutput {
  /// [language] is the English of the country the business is in; used only when the phone is in English and has it.
  DeviceSpeechOutput({this.language = 'en-ZA'});
  final String language;

  final FlutterTts _tts = FlutterTts();
  Completer<bool>? _now;
  Future<void>? _ready;

  void _over(bool toTheEnd) {
    final n = _now;
    _now = null;
    if (n != null && !n.isCompleted) n.complete(toTheEnd);
  }

  Future<void> _prepare() async {
    _tts.setCompletionHandler(() => _over(true));
    _tts.setCancelHandler(() => _over(false));
    _tts.setErrorHandler((_) => _over(false));
    try {
      if (PlatformDispatcher.instance.locale.languageCode != 'en') return;
      if (await _tts.isLanguageAvailable(language) == true) await _tts.setLanguage(language);
      final all = await _tts.getVoices, voice = all is Iterable ? bestVoice(all.cast<Object?>()) : null;
      if (voice != null) await _tts.setVoice(voice);
    } catch (_) {
      // the phone's own choice of voice
    }
  }

  @override
  Future<bool> say(String words) async {
    _over(false);
    final now = _now = Completer<bool>();
    try {
      await (_ready ??= _prepare()).timeout(const Duration(seconds: 3), onTimeout: () {});
      if (now.isCompleted) return now.future;
      if (await _tts.speak(words) != 1) _over(false);
    } catch (_) {
      _over(false);
    }
    // a voice that never says it is done must not hold the conversation up
    return now.future.timeout(Duration(seconds: 10, milliseconds: words.length * 130), onTimeout: () => false);
  }

  @override
  Future<void> stop() async {
    _over(false);
    try {
      await _tts.stop();
    } catch (_) {
      // nothing was being said
    }
  }
}

class DeviceScreenAwake implements ScreenAwake {
  @override
  Future<void> keep(bool on) async {
    try {
      await WakelockPlus.toggle(enable: on);
    } catch (_) {
      // the phone's own timeout then applies
    }
  }
}
