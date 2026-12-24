// VOICE MODE (Pierre, 2026-12-24; docs/decisions/orb-hearing.md): a switch, off when the app starts. While it is on, an answer to something SPOKEN is said aloud and the orb listens again by itself. One switch for the big orb and the small one.
// It never decides anything: where something must be approved or sent it says so and waits for a tap.
import 'dart:async';

import 'package:flutter/foundation.dart';

import '../data/speech_output.dart';
import 'orb_answer.dart';
import 'spoken_answer.dart';

class VoiceMode extends ChangeNotifier {
  VoiceMode(this._out, {ScreenAwake? awake}) : _awake = awake;
  final SpeechOutput _out;
  final ScreenAwake? _awake;

  bool on = false;
  bool speaking = false;
  bool _away = false;
  bool _bright = false;
  int _turn = 0;
  Timer? _dim;

  /// The screen stays on this long after the last thing said, then the phone's own timeout applies again.
  static const Duration bright = Duration(minutes: 3);

  void flip() {
    on = !on;
    if (on) {
      stir();
    } else {
      hush();
      _dark();
    }
    notifyListeners();
  }

  /// The conversation is going on.
  void stir() {
    if (!on) return;
    _dim?.cancel();
    _dim = Timer(bright, _dark);
    if (!_bright) {
      _bright = true;
      unawaited(_awake?.keep(true));
    }
  }

  void _dark() {
    _dim?.cancel();
    _dim = null;
    if (!_bright) return;
    _bright = false;
    unawaited(_awake?.keep(false));
  }

  /// Another app is in front, or the screen is locked: nothing is said there.
  void away(bool gone) {
    _away = gone;
    if (gone) {
      hush();
      _dark();
    }
  }

  /// Stops talking now. Whoever was waiting for the end is told it did not get there, so nothing listens again by itself.
  void hush() {
    _turn += 1;
    if (!speaking) return;
    speaking = false;
    unawaited(_out.stop());
    notifyListeners();
  }

  /// Says the answer. True when the orb should now listen again: it was said to the end, and nothing waits for a tap.
  Future<bool> tell(OrbAnswer a) async => await say(spokenAnswer(a)) && !needsATap(a);

  /// Says it, when voice mode is on and the app is in front. True when it was said to the end.
  Future<bool> say(String words) async {
    if (!on || _away || words.isEmpty) return false;
    hush();
    final turn = _turn;
    stir();
    speaking = true;
    notifyListeners();
    var done = false;
    try {
      done = await _out.say(words);
    } catch (_) {
      done = false;
    }
    if (turn != _turn) return false;
    speaking = false;
    stir();
    notifyListeners();
    return done && on && !_away;
  }

  @override
  void dispose() {
    _turn += 1;
    _dark();
    super.dispose();
  }
}
