// The words appear while a person talks, and the orb moves with the voice, on Home and on the small orb (docs/decisions/orb-hearing.md). Run in CI.
import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:the_office/core/office_theme.dart';
import 'package:the_office/core/orb_answer.dart';
import 'package:the_office/core/page_scope.dart';
import 'package:the_office/data/speech_input.dart';
import 'package:the_office/features/orb/orb_overlay.dart';
import 'package:the_office/features/orb_loop/thinking_view.dart';

class _LiveMic implements SpeechInput, LiveSpeech {
  Completer<String?> now = Completer<String?>();
  @override
  final ValueNotifier<String> soFar = ValueNotifier<String>('');
  @override
  final ValueNotifier<double> loudness = ValueNotifier<double>(0);
  @override
  Future<String?> listen() => (now = Completer<String?>()).future;
  @override
  Future<void> stop() async => now.isCompleted ? null : now.complete(soFar.value);
}

class _PlainMic implements SpeechInput {
  @override
  Future<String?> listen() => Completer<String?>().future;
  @override
  Future<void> stop() async {}
}

void main() {
  final live = find.byKey(const Key('live-words'));
  double scale(WidgetTester t) => t.widget<AnimatedScale>(find.byType(AnimatedScale)).scale;

  Widget home(SpeechInput mic, {bool thinking = false, String heard = '', bool still = false}) => MaterialApp(
        theme: officeTheme(),
        home: MediaQuery(data: MediaQueryData(size: const Size(360, 800), disableAnimations: still), child: Scaffold(body: ListeningView(mic: mic, thinking: thinking, heard: heard, onOrb: () {}))),
      );

  testWidgets('Home: the words grow as they are said, the orb swells with the voice, and nothing is shown twice once it is over', (t) async {
    final mic = _LiveMic();
    await t.pumpWidget(home(mic));
    expect(live, findsNothing);
    mic.soFar.value = 'who owes';
    mic.loudness.value = 1;
    await t.pump();
    expect(find.text('who owes'), findsOneWidget);
    expect(scale(t), greaterThan(1.1));
    mic.soFar.value = 'who owes me the most';
    await t.pump();
    expect(find.text('who owes me the most'), findsOneWidget);
    await t.pumpWidget(home(mic, thinking: true, heard: 'Who owes me the most?'));
    await t.pump();
    expect(live, findsNothing);
    expect(find.text('“Who owes me the most?”'), findsOneWidget);
    expect(scale(t), 1);
  });

  testWidgets('the orb stands in the middle, however short the words are, also while the screens change over', (t) async {
    await t.pumpWidget(MaterialApp(theme: officeTheme(), home: Scaffold(body: AnimatedSwitcher(duration: const Duration(milliseconds: 200), layoutBuilder: (now, before) => Stack(children: <Widget>[...before, if (now != null) now]), child: ListeningView(mic: _LiveMic(), thinking: true, heard: 'open Pierre', onOrb: () {})))));
    await t.pump(const Duration(milliseconds: 300));
    expect((t.getCenter(find.text('“open Pierre”')).dx - t.getSize(find.byType(Scaffold)).width / 2).abs(), lessThan(1));
  });

  testWidgets('two minutes of talking fits the screen, and the newest words stay in sight', (t) async {
    final mic = _LiveMic();
    await t.pumpWidget(home(mic));
    mic.soFar.value = '${'the tiles came and then we had to wait '.padRight(40) * 45}END';
    await t.pump();
    expect(t.takeException(), isNull);
    final box = t.getRect(find.ancestor(of: live, matching: find.byType(SingleChildScrollView)).first), words = t.getRect(live);
    expect(box.height, lessThanOrEqualTo(230));
    expect((words.bottom - box.bottom).abs(), lessThan(1), reason: 'scrolled to the end');
  });

  testWidgets('a microphone that cannot show its words, and a phone set to less motion, are both fine', (t) async {
    await t.pumpWidget(home(_PlainMic()));
    expect(live, findsNothing);
    expect(find.byType(AnimatedScale), findsNothing);
    final mic = _LiveMic();
    await t.pumpWidget(home(mic, still: true));
    mic.soFar.value = 'still here';
    mic.loudness.value = 1;
    await t.pump();
    expect(find.text('still here'), findsOneWidget);
    expect(find.byType(AnimatedScale), findsNothing);
  });

  testWidgets('the small orb on a page shows the words as they are said, then the question that was asked', (t) async {
    t.view.physicalSize = const Size(1080, 2400);
    t.view.devicePixelRatio = 3;
    addTearDown(t.view.reset);
    final mic = _LiveMic(), pages = PageScopeRegistry(), asked = <String>[];
    pages.house = OrbHouse(
      ask: (page) => (s, _) async {
        asked.add(s);
        return const OrbAnswer('Answer', <AnswerView>[AnswerView('All', 'R9 200', <AnswerRow>[AnswerRow('Invoice #4', 'R9 200')])], <String>[], words: 'Dube owes R9 200.');
      },
      speech: mic,
      open: (_, __) {},
    );
    await t.pumpWidget(MaterialApp(theme: officeTheme(), navigatorObservers: <NavigatorObserver>[OrbRoutes(pages)], builder: (_, child) => OrbOverlay(pages: pages, child: child!), home: const Scaffold(body: Text('Home'))));
    await t.pump();
    unawaited(pages.navigator!.push(MaterialPageRoute<void>(builder: (_) => const Scaffold(body: Text('a page')))));
    await t.pump();
    await t.pump(const Duration(seconds: 1));
    await t.pump();
    await t.tap(find.byKey(const Key('orb-button')));
    await t.pump();
    await t.pump();
    mic.soFar.value = 'what does Dube owe';
    await t.pump();
    expect(live, findsOneWidget);
    expect(find.text('what does Dube owe'), findsOneWidget);
    await t.tap(find.byKey(const Key('orb-button')));
    await t.pump();
    await t.pump(const Duration(milliseconds: 300));
    await t.pump();
    expect(asked, ['what does Dube owe']);
    expect(live, findsNothing);
    expect(find.text('“what does Dube owe”'), findsOneWidget);
  });
}
