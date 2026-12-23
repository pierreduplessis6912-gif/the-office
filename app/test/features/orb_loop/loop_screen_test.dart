import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:the_office/core/office_theme.dart';
import 'package:the_office/core/ui/office_rooms.dart';
import 'package:the_office/core/ui/orb_view.dart';
import 'package:the_office/data/orb_asker.dart';
import 'package:the_office/data/speech_input.dart';
import 'package:the_office/engine/engine_api.dart';
import 'package:the_office/features/orb_loop/loop_screen.dart';

// A small engine that answers only what the loop asks, with recorded shapes.
class FakeApi implements EngineApi {
  FakeApi({this.held = true});
  bool held;
  final List<int> confirmed = <int>[];
  final List<int> rejected = <int>[];
  final List<String> asked = <String>[];
  EngineResponse confirmReply = const EngineResponse(200, <String, Object?>{'status': 'ok'});

  @override
  Future<EngineResponse> pending() async => EngineResponse(200, <String, Object?>{
        'pending': held
            ? [
                {'id': 7, 'type': 'engine.party.create', 'payload': {'name': 'Dlamini Flooring', 'role': 'supplier'}, 'transcript': 'add Dlamini Flooring as a supplier'}
              ]
            : <Object?>[],
      });

  @override
  Future<EngineResponse> attention() async => const EngineResponse(200, <String, Object?>{
        'status': 'ok',
        'result': {
          'count': 2,
          'items': [
            {'kind': 'invoice_late', 'title': 'Mokoena', 'detail': 'Owing 41 days.', 'amountMinor': 1240000},
            {'kind': 'stock_low', 'title': 'Laminate 8mm', 'detail': 'Below the reorder level.'},
          ],
        },
      });

  @override
  Future<EngineResponse> interpret(String text, {Map<String, Object?>? scope, String? previous}) async {
    asked.add(text);
    return const EngineResponse(200, <String, Object?>{
      'status': 'ok',
      'understood': {'capability': 'reports.margin_history'},
      'result': {
        'found': true,
        'description': 'Mokoena lounge',
        'thisJob': {'materialsOnlyPercent': 31, 'withLabourPercent': 22},
        'products': [
          {
            'name': 'Laminate 8mm',
            'overallMaterialsOnlyPercent': 27,
            'overallWithLabourPercent': 18,
            'otherJobs': [
              {'description': 'Dlamini bedroom', 'partyName': 'Dlamini', 'materialsOnlyPercent': 29, 'withLabourPercent': 20},
              {'description': 'Nkosi hall', 'partyName': 'Nkosi', 'materialsOnlyPercent': 25, 'withLabourPercent': null},
            ],
          }
        ],
        'withheld': <Object?>[],
        'notes': <Object?>[],
      },
    });
  }

  @override
  Future<EngineResponse> confirm(int actionId) async {
    confirmed.add(actionId);
    if (confirmReply.status == 200) held = false;
    return confirmReply;
  }

  @override
  Future<EngineResponse> reject(int actionId) async {
    rejected.add(actionId);
    held = false;
    return const EngineResponse(200, <String, Object?>{'status': 'ok'});
  }

  @override
  Future<EngineResponse> record(String kind, int id) async => const EngineResponse(404, null);

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

class FakeSpeech implements SpeechInput {
  @override
  Future<String?> listen() async => 'margin on the Mokoena lounge';
  @override
  Future<void> stop() async {}
}

Widget host(FakeApi api, {SpeechInput? speech}) => MaterialApp(
      theme: officeTheme(),
      builder: (c, w) => MediaQuery(data: MediaQuery.of(c).copyWith(disableAnimations: true), child: w!),
      home: LoopScreen(api: api, speech: speech),
    );

void main() {
  setUp(() => OrbAsker.forBusiness(FakeApi()));

  void phone(WidgetTester t) {
    t.view.physicalSize = const Size(1080, 2400);
    t.view.devicePixelRatio = 3;
    addTearDown(t.view.reset);
  }

  testWidgets('home: the orb, the five embers (lit where something waits), and Everything', (t) async {
    phone(t);
    final h = t.ensureSemantics();
    await t.pumpWidget(host(FakeApi()));
    await t.pumpAndSettle();
    expect(find.text('What would you like to know?'), findsOneWidget);
    expect(find.bySemanticsLabel('Approve, 1 waiting'), findsOneWidget);
    expect(find.bySemanticsLabel('Money, 1 waiting'), findsOneWidget);
    expect(find.bySemanticsLabel('Jobs'), findsOneWidget);
    expect(find.bySemanticsLabel('To do'), findsOneWidget);
    expect(find.bySemanticsLabel('Inbox'), findsOneWidget);
    await t.tap(find.textContaining('Everything'));
    await t.pumpAndSettle();
    expect(find.text('Everything else'), findsNothing);   // there is no older app behind the rooms any more
    h.dispose();
  });

  testWidgets('Everything has the six rooms and what comes in, each opens, and an ember leads to its whole room', (t) async {
    phone(t);
    Widget page(String name) => Scaffold(body: Text('The $name room'));
    final rooms = OfficeRooms(people: (_, w) => page('people'), quotes: (_, w) => page('quotes'), jobs: (_, w) => page('jobs'), money: (_, w) => page('money'), stock: (_, w) => page('stock'), inbox: (_, w) => page('inbox'), attention: (_, w) => page('attention'), settings: (_, w) => page('settings'));
    await t.pumpWidget(MaterialApp(
      theme: officeTheme(),
      builder: (c, w) => MediaQuery(data: MediaQuery.of(c).copyWith(disableAnimations: true), child: w!),
      home: LoopScreen(api: FakeApi(), rooms: rooms),
    ));
    await t.pumpAndSettle();
    await t.tap(find.textContaining('Everything'));
    await t.pumpAndSettle();
    for (final (row, name) in const <(String, String)>[('People', 'people'), ('Quotes', 'quotes'), ('Jobs', 'jobs'), ('Money', 'money'), ('Stock', 'stock'), ('Inbox', 'inbox'), ('What needs attention', 'attention'), ('Settings', 'settings')]) {
      await t.ensureVisible(find.text(row).last);
      await t.tap(find.text(row).last);
      await t.pumpAndSettle();
      expect(find.text('The $name room'), findsOneWidget, reason: row);
      t.state<NavigatorState>(find.byType(Navigator)).pop();
      await t.pumpAndSettle();
    }
    t.state<NavigatorState>(find.byType(Navigator)).pop();
    await t.pumpAndSettle();
    await t.tap(find.text('Jobs'));
    await t.pumpAndSettle();
    await t.tap(find.textContaining('Open the whole Jobs room'));
    await t.pumpAndSettle();
    expect(find.text('The jobs room'), findsOneWidget);
  });

  testWidgets('typing a question: the answer, the proof behind a line, and back home', (t) async {
    phone(t);
    final api = FakeApi();
    await t.pumpWidget(host(api));
    await t.pumpAndSettle();
    await t.tap(find.byType(OrbView));
    await t.pumpAndSettle();
    await t.enterText(find.byType(TextField), 'how does the Mokoena lounge compare');
    await t.testTextInput.receiveAction(TextInputAction.send);
    await t.pumpAndSettle();
    expect(api.asked, ['how does the Mokoena lounge compare']);
    expect(find.text('This job 22%'), findsOneWidget);
    expect(find.text('Facts from your records. Nothing was recorded.'), findsOneWidget);
    await t.tap(find.text('Laminate 8mm · 2 other finished jobs'));
    await t.pumpAndSettle();
    expect(find.text('Dlamini bedroom · Dlamini'), findsOneWidget);
    await t.tapAt(const Offset(20, 60));
    await t.pumpAndSettle();
    await t.tap(find.text('Done  →'));
    await t.pumpAndSettle();
    expect(find.text('What would you like to know?'), findsOneWidget);
  });

  testWidgets('speaking: the words are heard, the answer comes, and Ask something else listens again', (t) async {
    phone(t);
    final h = t.ensureSemantics();
    final api = FakeApi();
    await t.pumpWidget(host(api, speech: FakeSpeech()));
    await t.pumpAndSettle();
    expect(find.text('Tap and talk'), findsOneWidget);
    await t.tap(find.bySemanticsLabel('The Office, ready'));
    await t.pumpAndSettle();
    expect(api.asked, ['margin on the Mokoena lounge']);
    expect(find.text('This job 22%'), findsOneWidget);
    await t.tap(find.text('Ask something else  →'));
    await t.pumpAndSettle();
    expect(api.asked.length, 2);
    h.dispose();
  });

  testWidgets('approve: one held item, exactly what would be recorded, then Done', (t) async {
    phone(t);
    final api = FakeApi();
    await t.pumpWidget(host(api));
    await t.pumpAndSettle();
    await t.tap(find.text('Approve'));
    await t.pumpAndSettle();
    expect(find.text('Add a customer or supplier'), findsOneWidget);
    expect(find.text('Dlamini Flooring'), findsWidgets);
    expect(find.text('Nothing is recorded until you approve.'), findsOneWidget);
    expect(api.confirmed, isEmpty);
    await t.tap(find.byKey(const Key('approve')));
    await t.pumpAndSettle();
    expect(api.confirmed, [7]);
    expect(find.text('Done: it is now recorded.'), findsOneWidget);
    await t.tap(find.text('Back home  →'));
    await t.pumpAndSettle();
    expect(find.text('What would you like to know?'), findsOneWidget);
  });

  testWidgets('approve: a refusal is shown as the engine said it, and nothing is lost', (t) async {
    phone(t);
    final api = FakeApi()..confirmReply = const EngineResponse(403, <String, Object?>{'error': 'step_up_required', 'message': 'Confirm with a fresh Google sign-in.'});
    await t.pumpWidget(host(api));
    await t.pumpAndSettle();
    await t.tap(find.text('Approve'));
    await t.pumpAndSettle();
    await t.tap(find.byKey(const Key('approve')));
    await t.pumpAndSettle();
    expect(find.text('Confirm with a fresh Google sign-in.'), findsOneWidget);
    expect(find.byKey(const Key('approve')), findsOneWidget);
  });

  testWidgets('an ember opens the engine\'s own items for it', (t) async {
    phone(t);
    await t.pumpWidget(host(FakeApi()));
    await t.pumpAndSettle();
    await t.tap(find.text('Money'));
    await t.pumpAndSettle();
    expect(find.text('One thing is waiting in Money.'), findsOneWidget);
    expect(find.text('Owing 41 days.'), findsOneWidget);
    expect(find.text('Laminate 8mm'), findsNothing);
  });

  testWidgets('nothing waiting: Approve says so plainly', (t) async {
    phone(t);
    await t.pumpWidget(host(FakeApi(held: false)));
    await t.pumpAndSettle();
    await t.tap(find.text('Approve'));
    await t.pumpAndSettle();
    expect(find.text('Nothing is waiting for your approval.'), findsOneWidget);
  });
}
