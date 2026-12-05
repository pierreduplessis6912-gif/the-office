// The live engine screen (lib/engine/engine_live_home.dart): shown by main.dart only when the server says the signed-in business is an engine business (docs/decisions/app-connection.md, decision 2).
// What this pins: it builds its client from the address and the session it is given and nothing else; it has the two rooms (what is owed, the assistant); the assistant has the capture buttons; signing out
// is the person's own button and calls back; the client is never built from anything but those two values. It uses the recorded answers through the factory: no network.
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:the_office/engine/assistant_panel.dart' show EngineCaptureFile;
import 'package:the_office/engine/engine_api.dart';
import 'package:the_office/engine/engine_fixtures.dart';
import 'package:the_office/engine/engine_live_home.dart';

class _AttApi extends FixtureEngineApi {
  final EngineResponse answer;
  _AttApi(Map<String, EngineResponse> fixtures, this.answer) : super(fixtures);
  @override
  Future<EngineResponse> attention() async => answer;
}

class _InboxApi extends FixtureEngineApi {
  final EngineResponse answer;
  final List<String> asked = <String>[];
  _InboxApi(Map<String, EngineResponse> fixtures, this.answer) : super(fixtures);
  @override
  Future<EngineResponse> read(String path) async {
    asked.add(path);
    if (path.startsWith('/engine/inbox')) return answer;
    return super.read(path);
  }
}

void main() {
  final fixtures = engineResponsesFrom(engineFixtureJson);

  Widget app({EngineApiFactory? factory, VoidCallback? onSignOut, Future<EngineCaptureFile?> Function()? pickPhoto}) {
    return MaterialApp(
      home: EngineLiveHome(
        baseUrl: 'https://example.test',
        sessionToken: 'tok-123',
        onSignOut: onSignOut ?? () {},
        apiFactory: factory ?? (String b, String t) => FixtureEngineApi(fixtures),
        pickPhoto: pickPhoto,
      ),
    );
  }

  testWidgets('the client is built from the address and the session it was given, once', (tester) async {
    var built = 0;
    String? gotBase;
    String? gotToken;
    await tester.pumpWidget(app(factory: (String b, String t) {
      built++;
      gotBase = b;
      gotToken = t;
      return FixtureEngineApi(fixtures);
    }));
    await tester.pump(const Duration(milliseconds: 100));
    expect(gotBase, 'https://example.test');
    expect(gotToken, 'tok-123');
    expect(built, 1);
  });

  testWidgets('it has the two rooms, and the assistant has the capture buttons', (tester) async {
    await tester.pumpWidget(app());
    await tester.pump(const Duration(milliseconds: 100));
    expect(find.byKey(const Key('live-tabs')), findsOneWidget);
    expect(find.descendant(of: find.byKey(const Key('live-tabs')), matching: find.text('What is owed')), findsOneWidget);
    await tester.tap(find.descendant(of: find.byKey(const Key('live-tabs')), matching: find.text('Assistant')));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 300));
    expect(find.byKey(const Key('assistant-field')), findsOneWidget);
    expect(find.byKey(const Key('capture-photo')), findsOneWidget);
    expect(find.byKey(const Key('capture-receipt')), findsOneWidget);
    expect(find.byKey(const Key('capture-bill')), findsOneWidget);
  });

  testWidgets('the third room lists what is waiting for approval', (tester) async {
    await tester.pumpWidget(app());
    await tester.pump(const Duration(milliseconds: 100));
    await tester.tap(find.descendant(of: find.byKey(const Key('live-tabs')), matching: find.text('To approve')));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 300));
    expect(find.byKey(const Key('pending-refresh')), findsOneWidget);
  });

  testWidgets('the More list opens the expenses', (tester) async {
    await tester.pumpWidget(app());
    await tester.pump(const Duration(milliseconds: 100));
    await tester.tap(find.descendant(of: find.byKey(const Key('live-tabs')), matching: find.text('More')));
    await tester.pump();
    await tester.tap(find.byKey(const Key('more-expenses')));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 300));
    expect(find.byKey(const Key('expenses-refresh')), findsOneWidget);
  });

  testWidgets('the More list opens the stock', (tester) async {
    await tester.pumpWidget(app());
    await tester.pump(const Duration(milliseconds: 100));
    await tester.tap(find.descendant(of: find.byKey(const Key('live-tabs')), matching: find.text('More')));
    await tester.pump();
    await tester.tap(find.byKey(const Key('more-stock')));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 300));
    expect(find.byKey(const Key('stock-refresh')), findsOneWidget);
  });

  testWidgets('the More list opens the bills', (tester) async {
    await tester.pumpWidget(app());
    await tester.pump(const Duration(milliseconds: 100));
    await tester.tap(find.descendant(of: find.byKey(const Key('live-tabs')), matching: find.text('More')));
    await tester.pump();
    await tester.tap(find.byKey(const Key('more-bills')));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 300));
    expect(find.byKey(const Key('bills-refresh')), findsOneWidget);
  });

  testWidgets('the More list opens the orders', (tester) async {
    await tester.pumpWidget(app());
    await tester.pump(const Duration(milliseconds: 100));
    await tester.tap(find.descendant(of: find.byKey(const Key('live-tabs')), matching: find.text('More')));
    await tester.pump();
    await tester.tap(find.byKey(const Key('more-orders')));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 300));
    expect(find.byKey(const Key('orders-refresh')), findsOneWidget);
  });

  testWidgets('the More list opens the quotations', (tester) async {
    await tester.pumpWidget(app());
    await tester.pump(const Duration(milliseconds: 100));
    await tester.tap(find.descendant(of: find.byKey(const Key('live-tabs')), matching: find.text('More')));
    await tester.pump();
    await tester.scrollUntilVisible(find.byKey(const Key('more-quotes')), 100, scrollable: find.byType(Scrollable).first);
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('more-quotes')));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 300));
    expect(find.byKey(const Key('quotes-refresh')), findsOneWidget);
  });

  testWidgets('the More list opens the customers and suppliers', (tester) async {
    await tester.pumpWidget(app());
    await tester.pump(const Duration(milliseconds: 100));
    await tester.tap(find.descendant(of: find.byKey(const Key('live-tabs')), matching: find.text('More')));
    await tester.pump();
    await tester.scrollUntilVisible(find.byKey(const Key('more-parties')), 100, scrollable: find.byType(Scrollable).first);
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('more-parties')));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 300));
    expect(find.byKey(const Key('parties-refresh')), findsOneWidget);
  });

  testWidgets('the More list opens the jobs', (tester) async {
    await tester.pumpWidget(app());
    await tester.pump(const Duration(milliseconds: 100));
    await tester.tap(find.descendant(of: find.byKey(const Key('live-tabs')), matching: find.text('More')));
    await tester.pump();
    await tester.scrollUntilVisible(find.byKey(const Key('more-jobs')), 100, scrollable: find.byType(Scrollable).first);
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('more-jobs')));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 300));
    expect(find.byKey(const Key('jobs-refresh')), findsOneWidget);
  });

  testWidgets('the More tab shows how many things need attention, and no badge when there are none or it cannot be read', (tester) async {
    Widget withAttention(EngineResponse r) => app(factory: (String b, String t) => _AttApi(fixtures, r));
    await tester.pumpWidget(const SizedBox());
    await tester.pumpWidget(withAttention(const EngineResponse(200, <String, Object?>{'status': 'ok', 'result': <String, Object?>{'items': [<String, Object?>{'kind': 'job_snag', 'title': 'A snag'}], 'count': 3, 'truncated': false}})));
    await tester.pump(const Duration(milliseconds: 100));
    expect(tester.widget<Badge>(find.byKey(const Key('more-badge'))).isLabelVisible, isTrue);
    expect(find.text('3'), findsOneWidget);
    await tester.pumpWidget(const SizedBox());
    await tester.pumpWidget(withAttention(const EngineResponse(200, <String, Object?>{'status': 'ok', 'result': <String, Object?>{'items': <Object?>[], 'count': 0, 'truncated': false}})));
    await tester.pump(const Duration(milliseconds: 100));
    expect(tester.widget<Badge>(find.byKey(const Key('more-badge'))).isLabelVisible, isFalse);
    await tester.pumpWidget(const SizedBox());
    await tester.pumpWidget(withAttention(const EngineResponse(500, null)));
    await tester.pump(const Duration(milliseconds: 100));
    expect(tester.widget<Badge>(find.byKey(const Key('more-badge'))).isLabelVisible, isFalse, reason: 'an unreadable answer shows no badge rather than a wrong one');
  });

  testWidgets('the Inbox tile says how many inbound messages are waiting, and nothing when none or unreadable', (tester) async {
    Future<void> more(EngineResponse r) async {
      await tester.pumpWidget(const SizedBox());
      await tester.pumpWidget(app(factory: (String b, String t) => _InboxApi(fixtures, r)));
      await tester.pump(const Duration(milliseconds: 100));
      await tester.tap(find.descendant(of: find.byKey(const Key('live-tabs')), matching: find.text('More')));
      await tester.pumpAndSettle();
      await tester.scrollUntilVisible(find.byKey(const Key('more-inbox')), 300);
    }

    await more(const EngineResponse(200, <String, Object?>{'status': 'ok', 'result': <String, Object?>{'messages': [
      <String, Object?>{'id': 3, 'channel': 'whatsapp', 'direction': 'in', 'fromName': 'A', 'body': 'x', 'match': null},
      <String, Object?>{'id': 2, 'channel': 'email', 'direction': 'in', 'fromName': 'B', 'body': 'y', 'match': null},
      <String, Object?>{'id': 1, 'channel': 'app', 'direction': 'out', 'fromName': 'C', 'body': 'z', 'match': null},
    ]}}));
    expect(find.text('Inbox (2 waiting)'), findsOneWidget, reason: 'only inbound, unmatched messages are counted');
    await more(const EngineResponse(200, <String, Object?>{'status': 'ok', 'result': <String, Object?>{'messages': <Object?>[]}}));
    expect(find.text('Inbox'), findsOneWidget);
    await more(const EngineResponse(500, null));
    expect(find.text('Inbox'), findsOneWidget);
  });

  testWidgets('the More list opens what needs attention', (tester) async {
    await tester.pumpWidget(app());
    await tester.pump(const Duration(milliseconds: 100));
    await tester.tap(find.descendant(of: find.byKey(const Key('live-tabs')), matching: find.text('More')));
    await tester.pump();
    await tester.ensureVisible(find.byKey(const Key('more-attention')));
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('more-attention')));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 300));
    expect(find.byKey(const ValueKey<String>('attention-live')), findsOneWidget);
  });

  testWidgets('signing out is the person\'s own button and calls back', (tester) async {
    var out = 0;
    await tester.pumpWidget(app(onSignOut: () => out++));
    await tester.pump(const Duration(milliseconds: 100));
    expect(out, 0);
    await tester.tap(find.byKey(const Key('live-sign-out')));
    await tester.pump();
    expect(out, 1);
  });
}
