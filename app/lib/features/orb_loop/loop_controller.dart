// The orb loop's brain: rest, listen, think, answer. It holds no widgets and reaches no network itself: the way to ask, the way to listen and the way to read the embers are handed in, so it is tested with recorded ones. A reply that arrives after the person has gone back (or asked again) is dropped, never shown.
import 'dart:async' show unawaited;

import 'package:flutter/foundation.dart';

import '../../core/orb_answer.dart';
import '../../core/spoken_answer.dart';
import '../../core/voice_mode.dart';
import '../../data/no_signal.dart';
import '../../data/orb_asker.dart';
import '../../data/sent_once.dart';
import '../../data/speech_input.dart';
import 'embers.dart';

enum LoopPhase { resting, listening, thinking, answer, unclear }

typedef EmbersLoader = Future<List<EmberCount>> Function();

class LoopController extends ChangeNotifier {
  LoopController({required this.loadEmbers, required this.ask, this.speech, this.voice, this.onGo});

  /// Voice mode (core/voice_mode.dart); null where the phone has no voice.
  final VoiceMode? voice;

  /// Voice mode is listening for the next thing while the answer stays on the screen.
  bool again = false;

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

  /// The words are fine, the connection was not: they are kept, and can be sent again as they are ([sendAgain]).
  bool lost = false;

  /// Nothing was heard because there is no signal: the words can be typed instead.
  bool deaf = false;
  bool _aloud = false;

  Future<void> sendAgain() async {
    if (!lost || phase != LoopPhase.unclear || heard.isEmpty) return;
    await _think(heard, ++_turn, spoken: _aloud);
  }

  Future<void> speak({bool byItself = false}) async {
    final mic = speech;
    if (mic == null) return;
    if (phase == LoopPhase.listening || again) {
      await mic.stop();
      return;
    }
    if (phase == LoopPhase.thinking) return;
    final turn = ++_turn;
    voice?.hush();   // a tap while it talks: it stops, and listens
    voice?.stir();
    if (byItself) { again = true; } else { phase = LoopPhase.listening; }
    heard = '';
    why = null;
    lost = false;
    deaf = false;
    _tell();
    String? words;
    try {
      words = await mic.listen();
    } on NoSignalToHear {
      deaf = true;
    } catch (e) {
      words = null;
      why = 'the microphone step stopped: ${_short(e)}';
    }
    if (turn != _turn || _gone) return;
    again = false;
    if ((voice?.on ?? false) && words != null && endsTheTalk(words)) return rest();
    if (words == null || words.trim().isEmpty) {
      if (byItself && !deaf) return _tell();   // nothing more was asked: the answer stays, and a tap goes on
      if (!deaf) why ??= 'the phone heard no words';
      phase = LoopPhase.unclear;
      _tell();
      await voice?.say(deaf ? 'There is no signal, so I cannot hear you. You can type it.' : 'I did not catch that. Tap the orb to try again.');
      return;
    }
    await _think(words.trim(), turn, spoken: true);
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

  /// Stops talking and listening, and leaves the screen as it is: another page is being opened over it.
  void quiet() {
    voice?.hush();
    if (!again) return;
    _turn++;
    again = false;
    speech?.stop();
    _tell();
  }

  /// Says the answer on the screen, then listens for the next thing.
  Future<void> sayIt() async {
    final a = answer, v = voice, turn = _turn;
    if (a == null || v == null || phase != LoopPhase.answer) return;
    if (await v.tell(a) && turn == _turn && !_gone && phase == LoopPhase.answer) await speak(byItself: true);
  }

  /// "Which one do you mean?" was answered with a tap: what was asked for goes on.
  Future<void> pick(String said, Future<OrbAnswer?> Function() go) async {
    if (phase != LoopPhase.answer) return;
    voice?.hush();
    if (again) unawaited(speech?.stop());
    again = false;
    await _think(said, ++_turn, spoken: _aloud, go: go);
  }

  Future<void> _think(String sentence, int turn, {bool spoken = false, Future<OrbAnswer?> Function()? go}) async {
    heard = sentence;
    _aloud = spoken;
    lost = false;
    deaf = false;
    why = null;
    phase = LoopPhase.thinking;
    _tell();
    OrbAnswer? a;
    try {
      a = await (go == null ? ask(sentence, _previous) : go());
    } catch (e) {
      a = null;
      lost = e is NoAnswer;
      why = 'the question did not get through: ${_short(e)}';
    }
    if (turn != _turn || _gone) return;
    final to = a?.go;
    if (to != null && onGo != null && onGo!(to)) {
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
    if (!spoken) return;   // what was typed is read, not said
    if (phase == LoopPhase.answer) {
      await sayIt();
    } else {
      await voice?.say(to != null && phase == LoopPhase.resting ? 'Here is ${to.title}.' : lost ? 'I could not reach your Office. Your words are kept.' : 'I could not answer that. Tap the orb to try again.');
    }
  }

  /// Back to the resting orb. Anything still being read is dropped.
  void rest() {
    _turn++;
    voice?.hush();
    again = false;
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
