// VOICE MODE (docs/decisions/orb-hearing.md): what is said, when the orb listens again by itself, and that it never listens for a yes. A recorded voice and microphone; no phone. Run in CI.
import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:the_office/core/office_theme.dart';
import 'package:the_office/core/orb_answer.dart';
import 'package:the_office/core/page_scope.dart';
import 'package:the_office/core/spoken_answer.dart';
import 'package:the_office/core/voice_mode.dart';
import 'package:the_office/data/speech_input.dart';
import 'package:the_office/data/speech_output.dart';
import 'package:the_office/features/orb/orb_overlay.dart';
import 'package:the_office/features/orb_loop/loop_controller.dart';

class _Voice implements SpeechOutput {
  final List<String> said = <String>[];
  Completer<bool>? now;
  int stops = 0;
  @override
  Future<bool> say(String words) {
    said.add(words);
    return (now = Completer<bool>()).future;
  }

  void end() => now!.complete(true);
  @override
  Future<void> stop() async {
    stops++;
    if (!(now?.isCompleted ?? true)) now!.complete(false);
  }
}

class _Awake implements ScreenAwake {
  final List<bool> kept = <bool>[];
  @override
  Future<void> keep(bool on) async => kept.add(on);
}

class _Mic implements SpeechInput {
  Completer<String?>? now;
  int listens = 0;
  @override
  Future<String?> listen() {
    listens++;
    return (now = Completer<String?>()).future;
  }

  void hear(String? w) => now!.complete(w);
  @override
  Future<void> stop() async {
    if (!(now?.isCompleted ?? true)) now!.complete(null);
  }
}

const dube = OrbAnswer('Dube', <AnswerView>[AnswerView('All', 'R9 200', <AnswerRow>[AnswerRow('Invoice #4', 'R9 200')])], <String>[], words: 'Dube owes R9,200.50 on invoice #4.');
const held = OrbAnswer('Waiting for approval', <AnswerView>[], <String>['Record R500 from Dube'], held: <int>[7]);
const letter = OrbAnswer('A reminder', <AnswerView>[], <String>['x'], letter: OrbLetter(to: 'Dube', message: 'Hi'));

Future<void> turn() => Future<void>.delayed(Duration.zero);

void main() {
  test('what is written is made fit to be heard', () {
    expect(forEar('Dube owes R45,522.00 on #56.'), 'Dube owes 45522 rand on number 56.');
    expect(forEar('R9 200 and R1,234.50, minus -R300'), '9200 rand and 1234 rand 50, minus minus 300 rand');
    expect(forEar('VAR500 and 12 m² of “oak”'), 'VAR500 and 12 square metres of oak');
    expect(spokenAnswer(dube), 'Dube owes 9200 rand 50 on number 4.'.replaceFirst('on number', 'on invoice number'));
    expect(spokenAnswer(const OrbAnswer('Overdue', <AnswerView>[AnswerView('All', 'R900', <AnswerRow>[])], <String>[])), 'Overdue: 900 rand');
    expect(spokenAnswer(letter), 'The message to Dube is on the screen. Check it, then send it.');
    final long = spokenAnswer(OrbAnswer('x', const <AnswerView>[], <String>['One thing happened here today. ' * 40]));
    expect(long.length, lessThan(460));
    expect(long, endsWith('The rest is on the screen.'));
  });

  test('the words that end the talk, and the ones that do not', () {
    for (final s in ["That's all", 'stop', 'No thanks', 'ok thank you.', 'Thanks, bye']) {
      expect(endsTheTalk(s), isTrue, reason: s);
    }
    for (final s in ['no', 'ok', 'stop the job at Dube', 'thanks, and what about Nkosi?', '']) {
      expect(endsTheTalk(s), isFalse, reason: s);
    }
  });

  test('off, nothing is said; away, nothing is said; and the screen is let go when it is switched off', () async {
    final v = _Voice(), a = _Awake(), m = VoiceMode(v, awake: a);
    expect(await m.tell(dube), isFalse);
    expect(v.said, isEmpty);
    m.flip();
    expect(a.kept, [true]);
    final first = m.tell(dube);
    m.away(true);
    expect(await first, isFalse);
    expect(await m.tell(dube), isFalse);
    expect(v.said.length, 1);
    m.away(false);
    final again = m.tell(dube);
    v.end();
    expect(await again, isTrue);
    m.flip();
    expect(a.kept, [true, false, true, false]);
  });

  testWidgets('three quiet minutes let the screen go dark again', (t) async {
    final a = _Awake(), m = VoiceMode(_Voice(), awake: a)..flip();
    await t.pump(const Duration(minutes: 2));
    m.stir();
    await t.pump(const Duration(minutes: 2));
    expect(a.kept, [true]);
    await t.pump(const Duration(minutes: 2));
    expect(a.kept, [true, false]);
    m.dispose();
  });

  group('the big orb', () {
    late _Voice v;
    late _Mic mic;
    late VoiceMode m;
    late LoopController c;
    late List<String> asked;
    OrbAnswer? next;

    setUp(() {
      v = _Voice();
      mic = _Mic();
      m = VoiceMode(v)..flip();
      asked = <String>[];
      next = dube;
      c = LoopController(loadEmbers: () async => const [], speech: mic, voice: m, ask: (s, p) async {
        asked.add(s);
        return next;
      });
    });
    tearDown(() => m.dispose());

    test('it says the answer, listens again with the answer still there, and stops when told that is all', () async {
      unawaited(c.speak());
      mic.hear('what does Dube owe');
      await turn();
      expect(v.said.single, contains('9200 rand'));
      expect(mic.listens, 1, reason: 'never while it is talking');
      v.end();
      await turn();
      expect((mic.listens, c.again, c.phase), (2, true, LoopPhase.answer));
      mic.hear('and Nkosi?');
      await turn();
      expect(asked, ['what does Dube owe', 'and Nkosi?']);
      v.end();
      await turn();
      mic.hear("that's all");
      await turn();
      expect((asked.length, c.phase, c.again), (2, LoopPhase.resting, false));
    });

    test('silence leaves the answer standing; a tap goes on', () async {
      unawaited(c.speak());
      mic.hear('what does Dube owe');
      await turn();
      v.end();
      await turn();
      mic.hear(null);
      await turn();
      expect((c.phase, c.again, mic.listens), (LoopPhase.answer, false, 2));
      unawaited(c.speak());
      expect(mic.listens, 3);
    });

    test('a tap while it talks cuts it off and listens', () async {
      unawaited(c.speak());
      mic.hear('what does Dube owe');
      await turn();
      unawaited(c.speak());
      await turn();
      expect((v.stops, mic.listens, c.phase), (1, 2, LoopPhase.listening));
    });

    test('where something must be approved or sent it says so and does NOT listen: a yes is never heard', () async {
      for (final a in [held, letter]) {
        next = a;
        final before = mic.listens;
        unawaited(c.speak());
        mic.hear('do it');
        await turn();
        v.end();
        await turn();
        expect((mic.listens, c.again, c.phase), (before + 1, false, LoopPhase.answer));
      }
    });

    test('opening another page stops both; what was typed is not said', () async {
      unawaited(c.speak());
      mic.hear('what does Dube owe');
      await turn();
      v.end();
      await turn();
      c.quiet();
      await turn();
      expect((c.again, c.phase, asked.length), (false, LoopPhase.answer, 1));
      await c.type('what does Nkosi owe');
      expect(v.said.length, 1);
    });
  });

  testWidgets('the small orb: switched on in its panel, it says the answer, listens again, and leaving the page ends it', (t) async {
    t.view.physicalSize = const Size(1080, 2400);
    t.view.devicePixelRatio = 3;
    addTearDown(t.view.reset);
    final v = _Voice(), mic = _Mic(), m = VoiceMode(v), pages = PageScopeRegistry(), asked = <String>[];
    pages.house = OrbHouse(
      ask: (page) => (s, _) async {
        asked.add(s);
        return dube;
      },
      speech: mic,
      voice: m,
      open: (_, __) {},
    );
    Future<void> some() async {
      for (var i = 0; i < 4; i++) {
        await t.pump(const Duration(milliseconds: 100));
      }
    }

    await t.pumpWidget(MaterialApp(theme: officeTheme(), navigatorObservers: <NavigatorObserver>[OrbRoutes(pages)], builder: (_, child) => OrbOverlay(pages: pages, child: child!), home: const Scaffold(body: Text('Home'))));
    await t.pump();
    unawaited(pages.navigator!.push(MaterialPageRoute<void>(builder: (_) => const Scaffold(body: Text('a page')))));
    await t.pump();
    await t.pump(const Duration(seconds: 1));
    await some();
    await t.tap(find.byKey(const Key('orb-button')));
    await some();
    await t.tap(find.byKey(const Key('voice-switch')));
    await some();
    expect(m.on, isTrue);
    mic.hear('what does Dube owe');
    await some();
    expect(v.said.length, 1);
    expect(find.byKey(const Key('orb-speaking')), findsOneWidget);
    v.end();
    await some();
    expect(mic.listens, 2);
    expect(find.byKey(const Key('orb-listening')), findsOneWidget);
    mic.hear('and Nkosi');
    await some();
    expect((asked.length, v.said.length), (2, 2));
    pages.navigator!.pop();
    await t.pump();
    await t.pump(const Duration(seconds: 1));
    await some();
    expect(v.stops, 1);
    expect((m.speaking, mic.listens), (false, 2));
    m.dispose();
  });
}
