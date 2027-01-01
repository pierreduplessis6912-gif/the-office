// A fault, reported by a person (lib/features/faults). Pinned: a picture taken of the app brings one quiet bar that goes by itself; only when it is tapped is anything made of it; what goes is the words, the picture and what the app knew; nobody signed in, no bar; the list says how far each is.
import 'dart:typed_data';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:the_office/core/office_theme.dart';
import 'package:the_office/core/page_scope.dart';
import 'package:the_office/data/fault_report.dart';
import 'package:the_office/data/screen_taken.dart';
import 'package:the_office/engine/engine_api.dart';
import 'package:the_office/features/faults/fault_catcher.dart';
import 'package:the_office/features/faults/fault_page.dart';
import 'package:the_office/features/faults/faults_page.dart';

class _Taken extends ScreenTaken {
  void Function()? now;
  @override
  void listen(void Function() taken) => now = taken;
  @override
  void stop() => now = null;
}

class _Api implements FaultsApi {
  final List<Map<String, Object?>> sent = <Map<String, Object?>>[];
  final List<(int, String)> states = <(int, String)>[];
  int status = 200;
  @override
  Future<EngineResponse> sendFault(Map<String, Object?> report) async {
    sent.add(report);
    return EngineResponse(status, status == 200 ? const <String, Object?>{'status': 'ok'} : const <String, Object?>{'message': 'That picture is too big.'});
  }

  @override
  Future<EngineResponse> faults() async => EngineResponse(200, <String, Object?>{'result': <String, Object?>{'mayChange': true, 'reports': <Object?>[
        <String, Object?>{'id': 7, 'at': '2027-01-01T14:00:00Z', 'by': 'sipho@example.com', 'mine': false, 'words': 'The page is empty', 'facts': <String, Object?>{'page': 'Marketing', 'refused': <Object?>['403, not switched on']}, 'picture': true, 'state': states.isEmpty ? 'new' : states.last.$2},
      ]}});
  @override
  Future<EngineResponse> faultPicture(int id) async => const EngineResponse(200, <String, Object?>{'result': <String, Object?>{'picture': 'iVBORw0KGgo='}});
  @override
  Future<EngineResponse> faultState(int id, String state) async {
    states.add((id, state));
    return const EngineResponse(200, <String, Object?>{'status': 'ok'});
  }
}

void main() {
  setUp(LastSteps.instance.clear);

  Future<_Taken> start(WidgetTester t, FaultsApi? Function() api, {Duration stays = const Duration(seconds: 9)}) async {
    final pages = PageScopeRegistry(), taken = _Taken();
    await t.pumpWidget(MaterialApp(theme: officeTheme(), navigatorObservers: <NavigatorObserver>[OrbRoutes(pages)], builder: (_, child) => FaultCatcher(pages: pages, api: api, taken: taken, stays: stays, child: child!), home: const Scaffold(body: Text('Home'))));
    await t.pump();
    return taken;
  }

  testWidgets('a picture was taken: one bar, which opens the report or goes by itself', (t) async {
    final api = _Api();
    var taken = await start(t, () => api, stays: const Duration(milliseconds: 1500));
    await t.runAsync(() async { taken.now!(); await Future<void>.delayed(const Duration(milliseconds: 500)); });
    await t.pump();
    expect(find.byKey(const Key('fault-bar')), findsOneWidget);
    await t.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 2000)));
    await t.pump();
    expect(find.byKey(const Key('fault-bar')), findsNothing, reason: 'most pictures are only to share');
    await t.pumpWidget(const SizedBox());
    taken = await start(t, () => api);
    await t.runAsync(() async { taken.now!(); await Future<void>.delayed(const Duration(milliseconds: 300)); });
    await t.pump();
    await t.tap(find.byKey(const Key('fault-report')));
    await t.pump();
    await t.pump(const Duration(seconds: 1));
    expect(find.byType(FaultPage), findsOneWidget);
    expect(find.byKey(const Key('fault-bar')), findsNothing);
    expect(api.sent, isEmpty, reason: 'nothing goes until it is sent');
  });

  testWidgets('nobody signed in: no bar', (t) async {
    final taken = await start(t, () => null);
    await t.runAsync(() async { taken.now!(); await Future<void>.delayed(const Duration(milliseconds: 100)); });
    await t.pump();
    expect(find.byKey(const Key('fault-bar')), findsNothing);
  });

  testWidgets('the words and what the app knew go; a refusal keeps the words', (t) async {
    LastSteps.instance
      ..page('Today')
      ..page('Marketing')
      ..answer('GET', '/engine/marketing', 403, <String, Object?>{'message': 'Not switched on.'})
      ..answer('GET', '/engine/jobs', 200, null);
    final api = _Api()..status = 422;
    await t.pumpWidget(MaterialApp(theme: officeTheme(), home: FaultPage(api: api, page: 'Marketing', facts: LastSteps.instance.facts('Marketing'))));
    expect(t.widget<FilledButton>(find.byKey(const Key('fault-send'))).onPressed, isNull, reason: 'without a picture there must be words');
    await t.enterText(find.byKey(const Key('fault-words')), 'The page is empty');
    await t.pump();
    await t.tap(find.byKey(const Key('fault-send')));
    await t.pumpAndSettle();
    expect(find.text('That picture is too big.'), findsOneWidget);
    api.status = 200;
    await t.tap(find.byKey(const Key('fault-send')));
    await t.pumpAndSettle();
    final said = api.sent.last;
    expect((said['words'], said['page'], (said['steps']! as List).length), ('The page is empty', 'Marketing', 2));
    expect((said['refused']! as List).single, endsWith('GET /engine/marketing: 403, Not switched on.'));
    expect(t.widget<Text>(find.byKey(const Key('fault-title'))).data, 'Thank you, it is reported');
  });

  testWidgets('the list: how far it is, handed on with its words, and marked fixed', (t) async {
    final api = _Api(), shared = <String>[];
    await t.pumpWidget(MaterialApp(theme: officeTheme(), home: Scaffold(body: FaultsList(api: api, sharer: (Uint8List p, String words, String name) async { shared.add(words); return true; }))));
    await t.pumpAndSettle();
    expect(t.widget<Text>(find.byKey(const Key('faults-title'))).data, '1 still to fix');
    expect(t.widget<Text>(find.byKey(const Key('fault-words-7'))).data, 'New · Marketing · 1 Jan 2027 · sipho@example.com');
    await t.tap(find.byKey(const Key('fault-share-7')));
    await t.pumpAndSettle();
    expect(shared.single, allOf(contains('The page is empty'), contains('Page: Marketing'), contains('not switched on')));
    await t.tap(find.byKey(const Key('fault-fixed-7')));
    await t.pumpAndSettle();
    expect(api.states, <(int, String)>[(7, 'fixed')]);
    expect(t.widget<Text>(find.byKey(const Key('faults-title'))).data, '0 still to fix');
  });
}
