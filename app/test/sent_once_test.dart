// A dropped connection (lib/data/sent_once.dart): the same key every time, no answer is never called "nothing happened", and words are kept. Docs: docs/decisions/reliability.md.
import 'dart:async';
import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:the_office/core/orb_answer.dart';
import 'package:the_office/core/page_scope.dart';
import 'package:the_office/core/ui/trouble.dart';
import 'package:the_office/data/approvable.dart';
import 'package:the_office/data/problem_report.dart';
import 'package:the_office/data/sent_once.dart';
import 'package:the_office/engine/engine_api.dart';
import 'package:the_office/engine/http_engine_api.dart';
import 'package:the_office/features/orb/orb_overlay.dart';
import 'package:the_office/features/orb_loop/loop_controller.dart';
import 'package:the_office/features/orb_loop/thinking_view.dart';

SentOnce quick({DateTime Function()? clock}) => SentOnce(pause: (_) async {}, clock: clock);
http.Response ok([Object? body]) => http.Response(jsonEncode(body ?? <String, Object?>{'status': 'ok'}), 200);
final Exception gone = http.ClientException('Connection closed before full header was received');
final Exception offline = http.ClientException("Failed host lookup: 'office.example'");

class _Problems implements ProblemsApi {
  _Problems({this.down = false});
  bool down;
  final List<Map<String, Object?>> got = <Map<String, Object?>>[];
  @override
  Future<EngineResponse> reportProblem(Map<String, Object?> report) async {
    if (down) throw gone;
    got.add(report);
    return const EngineResponse(200, <String, Object?>{'status': 'ok'});
  }
}

void main() {
  test('an answer that got lost is asked for again with the same key', () async {
    final keys = <String>[];
    final r = await quick().send('POST /x {}', const Duration(seconds: 1), (key, _) async {
      keys.add(key);
      if (keys.length < 3) throw gone;
      return ok();
    });
    expect(r.statusCode, 200);
    expect(keys, hasLength(3));
    expect(keys.toSet(), hasLength(1));
    expect(RegExp(r'^[A-Za-z0-9_-]{16,64}$').hasMatch(keys.first), isTrue);
  });

  test('still no answer: it may have arrived, and trying again later is the same request', () async {
    final once = quick(), keys = <String>[];
    Future<http.Response> down(String key, Duration _) async {
      keys.add(key);
      throw TimeoutException('x');
    }

    await expectLater(once.send('a', const Duration(seconds: 1), down), throwsA(isA<NoAnswer>().having((e) => e.maybe, 'maybe', isTrue)));
    await once.send('a', const Duration(seconds: 1), (key, _) async {
      keys.add(key);
      return ok();
    });
    expect(keys.toSet(), hasLength(1));
    // answered: the same words said on purpose once more are a new request; so is anything that was corrected
    await once.send('a', const Duration(seconds: 1), (key, _) async {
      keys.add(key);
      return ok();
    });
    expect(keys.toSet(), hasLength(2));
  });

  test('no signal at all: it never left, and that is what is said', () async {
    Object? seen;
    try {
      await quick().send('a', const Duration(seconds: 1), (_, __) async => throw offline);
    } catch (e) {
      seen = e;
    }
    expect((seen! as NoAnswer).maybe, isFalse);
    expect(noAnswerWords(seen, other: 'x'), contains('nothing was sent'));
    expect(noAnswerWords(const NoAnswer(maybe: true), other: 'x'), contains('will not be done twice'));
    expect(noAnswerWords(StateError('x'), other: 'other words'), 'other words');
  });

  test('two taps are one request; the engine being busy is waited for; its own refusal is an answer', () async {
    final once = quick(), keys = <String>{};
    final gate = Completer<void>();
    Future<http.Response> slow(String key, Duration _) async {
      keys.add(key);
      await gate.future;
      return ok();
    }

    final both = Future.wait(<Future<http.Response>>[once.send('a', const Duration(seconds: 1), slow), once.send('a', const Duration(seconds: 1), slow)]);
    gate.complete();
    await both;
    expect(keys, hasLength(1));
    var n = 0;
    final r = await quick().send('b', const Duration(seconds: 1), (_, __) async => ++n < 4 ? http.Response('{"status":"still_processing"}', 409) : ok());
    expect(r.statusCode, 200);
    n = 0;
    final refused = await quick().send('c', const Duration(seconds: 1), (_, __) async {
      n++;
      return http.Response('{"error":"model_unavailable"}', 503);
    });
    expect((refused.statusCode, n), (503, 1));
    n = 0;
    await expectLater(quick().send('d', const Duration(seconds: 1), (_, __) async {
      n++;
      return http.Response('<html>bad gateway</html>', 502);
    }), throwsA(isA<NoAnswer>()));
    expect(n, 3);
  });

  test('everything the app sends carries a key, and reading does not', () async {
    final sent = <String, String?>{};
    final api = HttpEngineApi(baseUrl: 'https://office.example.test', sessionToken: 't', once: quick(), client: MockClient((r) async {
      sent['${r.method} ${r.url.path}'] = r.headers['X-Sent-Once'];
      return ok(<String, Object?>{'status': 'held', 'actionId': 1});
    }));
    await api.propose('party.create', const <String, Object?>{}, 'x');
    await api.confirm(4);
    await api.askOffice('hello');
    await api.fileMessage(3);
    await api.attention();
    expect(sent['POST /engine/proposals'], isNotNull);
    expect(sent['POST /actions/4/confirm'], isNotNull);
    expect(sent['POST /engine/ask'], isNotNull);
    expect(sent['POST /engine/inbox/paper'], isNotNull);
    expect(sent.entries.where((e) => e.key.startsWith('GET')).every((e) => e.value == null), isTrue);
  });

  test('approving over a dropped connection never says that nothing was changed', () async {
    final api = HttpEngineApi(baseUrl: 'https://office.example.test', sessionToken: 't', once: quick(), client: MockClient((r) async => throw gone));
    final out = await Approvable(api, 4).decide(approve: true);
    expect(out.ok, isFalse);
    expect(out.message, isNot(contains('Nothing was changed')));
    expect(out.message, contains('will not be done twice'));
  });

  test('the home orb keeps the words, and sends the same ones again', () async {
    final asked = <String>[];
    final c = LoopController(loadEmbers: () async => const [], ask: (s, p) async {
      asked.add(s);
      if (asked.length == 1) throw const NoAnswer(maybe: true);
      return const OrbAnswer('Here', <AnswerView>[], <String>['x']);
    });
    await c.type('quote Mokoena R4,500 for a shower');
    expect((c.phase, c.lost, c.heard), (LoopPhase.unclear, true, 'quote Mokoena R4,500 for a shower'));
    await c.sendAgain();
    expect((c.phase, c.lost), (LoopPhase.answer, false));
    expect(asked.toSet(), hasLength(1));
  });

  testWidgets('its screen shows the words and one way to send them', (tester) async {
    tester.view.physicalSize = const Size(320, 640);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    var again = 0;
    await tester.pumpWidget(MaterialApp(home: Scaffold(body: UnclearView(canSpeak: true, onTryAgain: () {}, onBack: () {}, kept: 'quote Mokoena R4,500 for a shower', onSendAgain: () => again++))));
    expect(find.byKey(const Key('kept-words')), findsOneWidget);
    expect(find.textContaining('Nothing was done'), findsNothing);
    await tester.tap(find.textContaining('Send it again'));
    expect(again, 1);
  });

  testWidgets('the small orb puts the words back in its box', (tester) async {
    final page = PageTag(
      kind: 'invoice',
      id: 1,
      label: 'Invoice #1',
      ask: (s, p) async => throw const NoAnswer(maybe: true),
      questions: const <OrbQuestion>[],
      child: const Scaffold(body: SizedBox.shrink()),
    );
    await tester.pumpWidget(MaterialApp(builder: (context, child) => OrbOverlay(child: child ?? const SizedBox.shrink()), home: page));
    await tester.pump();
    await tester.tap(find.byKey(const Key('orb-button')));
    await tester.pumpAndSettle();
    await tester.enterText(find.byKey(const Key('orb-typed')), 'send him a reminder');
    await tester.tap(find.byKey(const Key('orb-send')));
    await tester.pumpAndSettle();
    expect(tester.widget<TextField>(find.byKey(const Key('orb-typed'))).controller!.text, 'send him a reminder');
    expect(find.textContaining('Your words are kept'), findsOneWidget);
  });

  group('what breaks', () {
    final trace = StackTrace.fromString('#0      InvoicePage.build (package:the_office/features/money/invoice.dart:12:3)\nMrs Naidoo owes R50,000\n#1      StatelessElement.build (package:flutter/src/widgets/framework.dart:5687:49)');

    test('its kind and our own lines are sent, once, and never its words', () async {
      final api = _Problems(), reports = ProblemReports()..api = api;
      reports.saw(FormatException('Mrs Naidoo owes R50,000'), trace, page: 'invoice');
      reports.saw(FormatException('another customer'), trace, page: 'invoice');
      await pumpEventQueue();
      expect(api.got, hasLength(1));
      expect(api.got.single['what'], 'FormatException');
      expect(api.got.single['page'], 'invoice');
      expect(api.got.single['frames'], hasLength(2));
      expect(jsonEncode(api.got), isNot(contains('Naidoo')));
    });

    test('a dropped connection is no break; a report waits until it can go', () async {
      final api = _Problems(down: true), reports = ProblemReports();
      reports.saw(const NoAnswer(maybe: true), trace);
      reports.saw(gone, trace);
      reports.saw(TimeoutException('x'), trace);
      expect(reports.waiting, isEmpty);
      reports.saw(StateError('x'), trace);
      reports.api = api;
      await pumpEventQueue();
      expect(reports.waiting, hasLength(1));
      api.down = false;
      reports.saw(RangeError('y'), trace);
      await pumpEventQueue();
      expect(reports.waiting, isEmpty);
      expect(api.got.map((r) => r['what']), <String>['StateError', 'RangeError']);
    });

    testWidgets('a broken part is shown calmly and reports itself', (tester) async {
      final onError = FlutterError.onError, builder = ErrorWidget.builder, late = tester.binding.platformDispatcher.onError;
      final present = FlutterError.presentError;
      final api = _Problems(), reports = ProblemReports()..api = api;
      FlutterError.presentError = (_) {};
      watchForTrouble(reports: reports, page: () => 'invoice');
      await tester.pumpWidget(MaterialApp(home: Scaffold(body: Builder(builder: (_) => throw StateError('Mrs Naidoo')))));
      final shown = find.byKey(const Key('trouble')).evaluate().length, words = find.textContaining('Naidoo').evaluate().length;
      FlutterError.onError = onError;
      ErrorWidget.builder = builder;
      FlutterError.presentError = present;
      tester.binding.platformDispatcher.onError = late;
      await tester.pump();
      expect((shown, words), (1, 0));
      expect(api.got.single['what'], 'StateError');
      expect(api.got.single['page'], 'invoice');
    });
  });
}
