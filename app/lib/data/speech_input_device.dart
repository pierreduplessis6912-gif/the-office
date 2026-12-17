// The real SpeechInput, over the phone's own speech recognition (the speech_to_text plugin, as the earlier app uses). Android's manifest patch already declares the recognition service it needs.
import 'dart:async';

import 'package:speech_to_text/speech_recognition_result.dart';
import 'package:speech_to_text/speech_to_text.dart';

import 'speech_input.dart';

class DeviceSpeechInput implements SpeechInput {
  final SpeechToText _stt = SpeechToText();
  Completer<String?>? _done;
  String _last = '';

  void _finish(String? words) {
    final d = _done;
    if (d != null && !d.isCompleted) d.complete(words != null && words.trim().isNotEmpty ? words.trim() : null);
  }

  void _onResult(SpeechRecognitionResult r) {
    _last = r.recognizedWords;
    if (r.finalResult) _finish(_last);
  }

  @override
  Future<String?> listen() async {
    final ok = await _stt.initialize(
      onStatus: (s) {
        if (s == 'done' || s == 'notListening') _finish(_last);
      },
      onError: (_) => _finish(_last),
    );
    if (!ok) return null;
    _last = '';
    final done = _done = Completer<String?>();
    await _stt.listen(onResult: _onResult, listenFor: const Duration(seconds: 30), pauseFor: const Duration(seconds: 3));
    return done.future.timeout(const Duration(seconds: 40), onTimeout: () => _last.trim().isEmpty ? null : _last.trim());
  }

  @override
  Future<void> stop() async {
    try {
      await _stt.stop();
    } finally {
      _finish(_last);
    }
  }
}
