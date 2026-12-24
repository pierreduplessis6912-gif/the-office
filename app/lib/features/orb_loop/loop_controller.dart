// The orb loop's brain: rest, listen, think, answer. It holds no widgets and reaches no network itself: the way to ask, the way to listen and the way to read the embers are handed in, so it is tested with recorded ones. A reply that arrives after the person has gone back (or asked again) is dropped, never shown.
import 'package:flutter/foundation.dart';

import '../../core/orb_answer.dart';
import '../../data/orb_asker.dart';
import '../../data/speech_input.dart';
import 'embers.dart';

enum LoopPhase { resting, listening, thinking, answer, unclear }

typedef EmbersLoader = Future<List<EmberCount>> Function();

class LoopController extends ChangeNotifier {
  LoopController({required this.loadEmbers, required this.ask, this.speech, this.onGo});

  /// Opens a page that was asked for; false when it cannot be opened from here.
  final bool Function(OrbGo go)? onGo;

  final EmbersLoader loadEmbers;
  final OrbAsk ask;
  final SpeechInput? speech;

  LoopPhase phase = LoopPhase.resting;
  List<EmberCount> embers = const <EmberCount>[];

  /// The words the person said or typed, shown while the Office reads their records.
  String heard = '';
  OrbAnswer? answer;
  String? _previous;
  int _turn = 0;
  bool _gone = false;

  bool get canSpeak => speech != null;

  void _tell() {
    if (!_gone) notifyListeners();
  }

  Future<void> refresh() async {
    try {
      embers = await loadEmbers();
    } catch (_) {
      // no light is better than a wrong one: the embers stay as they were
    }
    _tell();
  }

  /// Tap to speak. Tapping again while listening ends it.
  /// Why the last try ended on the 'did not catch that' screen, in plain words, so it is not a guess.
  String? why;

  Future<void> speak() async {
    final mic = speech;
    if (mic == null) return;
    if (phase == LoopPhase.listening) {
      await mic.stop();
      return;
    }
    if (phase == LoopPhase.thinking) return;
    final turn = ++_turn;
    phase = LoopPhase.listening;
    heard = '';
    why = null;
    _tell();
    String? words;
    try {
      words = await mic.listen();
    } catch (e) {
      words = null;
      why = 'the microphone step stopped: ${_short(e)}';
    }
    if (turn != _turn || _gone) return;
    if (words == null || words.trim().isEmpty) {
      why ??= 'the phone heard no words';
      phase = LoopPhase.unclear;
      _tell();
      return;
    }
    await _think(words.trim(), turn);
  }

  static String _short(Object e) {
    final t = e.toString().replaceAll(RegExp(r'\s+'), ' ');
    return t.length > 90 ? t.substring(0, 90) : t;
  }

  Future<void> type(String sentence) async {
    final s = sentence.trim();
    if (s.isEmpty || phase == LoopPhase.thinking) return;
    await _think(s, ++_turn);
  }

  Future<void> _think(String sentence, int turn) async {
    heard = sentence;
    phase = LoopPhase.thinking;
    _tell();
    OrbAnswer? a;
    try {
      a = await ask(sentence, _previous);
    } catch (e) {
      a = null;
      why = 'the question did not get through: ${_short(e)}';
    }
    if (turn != _turn || _gone) return;
    final go = a?.go;
    if (go != null && onGo != null && onGo!(go)) {
      answer = null;
      heard = '';
      _previous = null;
      phase = LoopPhase.resting;
    } else if (a == null) {
      why ??= OrbAsker.lastNote ?? 'no answer came back';
      phase = LoopPhase.unclear;
    } else {
      answer = a;
      _previous = a.capability;
      phase = LoopPhase.answer;
    }
    _tell();
  }

  /// Back to the resting orb. Anything still being read is dropped.
  void rest() {
    _turn++;
    speech?.stop();
    phase = LoopPhase.resting;
    answer = null;
    heard = '';
    _previous = null;
    _tell();
    refresh();
  }

  @override
  void dispose() {
    _gone = true;
    super.dispose();
  }
}
