// The orb loop's brain: rest, listen, think, answer. It holds no widgets and reaches no network itself: the way to ask, the way to listen and the way to read the embers are handed in, so it is tested with recorded ones. A reply that arrives after the person has gone back (or asked again) is dropped, never shown.
import 'package:flutter/foundation.dart';

import '../../core/orb_answer.dart';
import '../../data/speech_input.dart';
import 'embers.dart';

enum LoopPhase { resting, listening, thinking, answer, unclear }

typedef EmbersLoader = Future<List<EmberCount>> Function();

class LoopController extends ChangeNotifier {
  LoopController({required this.loadEmbers, required this.ask, this.speech});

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
    _tell();
    String? words;
    try {
      words = await mic.listen();
    } catch (_) {
      words = null;
    }
    if (turn != _turn || _gone) return;
    if (words == null || words.trim().isEmpty) {
      phase = LoopPhase.unclear;
      _tell();
      return;
    }
    await _think(words.trim(), turn);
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
    } catch (_) {
      a = null;
    }
    if (turn != _turn || _gone) return;
    if (a == null) {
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
