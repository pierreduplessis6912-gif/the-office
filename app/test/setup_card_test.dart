// The setup card (lib/features/setup/setup_card.dart, lib/data/setup_next.dart): the item the engine offers next, an answer box that goes to the interpreter, the answer shown as waiting for approval, and "Not now" hiding it on this device only.
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:the_office/data/setup_next.dart';
import 'package:the_office/engine/attention_room.dart';
import 'package:the_office/engine/engine_api.dart';
import 'package:the_office/features/setup/setup_card.dart';

EngineResponse _ok(Object? result) => EngineResponse(200, <String, Object?>{'status': 'ok', 'result': result});

class _SApi extends FixtureEngineApi {
  final EngineResponse? setup;
  final List<String> sentences = <String>[];
  final List<Map<String, Object?>?> scopes = <Map<String, Object?>?>[];
  _SApi(this.setup) : super(<String, EngineResponse>{});

  @override
  Future<EngineResponse> attention() async => _ok(<String, Object?>{'items': <Object?>[], 'truncated': false});

  @override
  Future<EngineResponse> read(String path) async {
    if (path == '/engine/setup' && setup != null) return setup!;
    return super.read(path);
  }

  @override
  Future<EngineResponse> interpret(String text, {Map<String, Object?>? scope, String? previous}) async {
    sentences.add(text);
    scopes.add(scope);
    return EngineResponse(200, <String, Object?>{'status': 'held', 'actionId': 3, 'message': 'Add Tile Co as a supplier. Waiting for approval.', 'understood': <String, Object?>{'capability': 'party.create'}});
  }
}

EngineResponse _next(String id) => _ok(<String, Object?>{
      'items': <Object?>[],
      'remaining': 4,
      'next': <String, Object?>{'id': id, 'title': 'Your suppliers', 'ask': 'Tell me a supplier you buy from.', 'example': 'Add Tile Co as a supplier', 'evidence': '0 suppliers on record', 'done': false},
    });

Future<_SApi> _show(WidgetTester tester, EngineResponse? setup) async {
  final api = _SApi(setup);
  await tester.pumpWidget(MaterialApp(home: Scaffold(body: AttentionRoom(api: api))));
  await tester.pumpAndSettle();
  return api;
}

void main() {
  testWidgets('a list item offers "Add a list", and a bank account does not', (tester) async {
    var opened = 0;
    final api = _SApi(null);
    await tester.pumpWidget(MaterialApp(home: Scaffold(body: SingleChildScrollView(child: Column(children: [
      SetupCard(key: const ValueKey<String>('a'), api: api, onImport: () => opened++, next: const SetupNext(id: 'customers', title: 'Your first customers', ask: 'x', example: 'y', evidence: '', remaining: 4)),
      SetupCard(key: const ValueKey<String>('b'), api: api, onImport: () => opened++, next: const SetupNext(id: 'bank', title: 'Your bank account', ask: 'x', example: 'y', evidence: '', remaining: 1)),
    ])))));
    expect(find.byKey(const Key('setup-import')), findsOneWidget);
    await tester.tap(find.byKey(const Key('setup-import')));
    expect(opened, 1);
  });

  test('the next item is read, and anything unreadable or finished is nothing', () {
    final n = parseSetupNext(200, _next('suppliers').body)!;
    expect(n.id, 'suppliers');
    expect(n.ask, 'Tell me a supplier you buy from.');
    expect(n.remaining, 4);
    expect(parseSetupNext(200, _ok(<String, Object?>{'next': null, 'remaining': 0}).body), isNull, reason: 'everything is on record');
    expect(parseSetupNext(500, null), isNull);
    expect(parseSetupNext(200, _ok(<String, Object?>{'next': <String, Object?>{'id': 'x'}}).body), isNull, reason: 'an item missing its words is not drawn');
  });

  testWidgets('the card shows the item and sends the sentence with no page named; the answer says it waits for approval', (tester) async {
    final api = await _show(tester, _next('suppliers'));
    expect(find.byKey(const Key('setup-card')), findsOneWidget);
    expect(find.text('Your suppliers'), findsOneWidget);
    await tester.enterText(find.byKey(const Key('setup-input')), 'Add Tile Co as a supplier');
    await tester.tap(find.byKey(const Key('setup-send')));
    await tester.pumpAndSettle();
    expect(api.sentences, ['Add Tile Co as a supplier']);
    expect(api.scopes.single, isNull, reason: 'a business-wide sentence names no page');
    expect(find.byKey(const Key('setup-answer-title')), findsOneWidget);
    expect(find.text('Waiting for your approval'), findsOneWidget);
    expect(find.text('Nothing is recorded until you approve it.'), findsOneWidget);
  });

  testWidgets('an empty sentence sends nothing', (tester) async {
    final api = await _show(tester, _next('products'));
    await tester.tap(find.byKey(const Key('setup-send')));
    await tester.pumpAndSettle();
    expect(api.sentences, isEmpty);
  });

  testWidgets('Not now hides the card on this device and sends nothing', (tester) async {
    final api = await _show(tester, _next('bank'));
    await tester.tap(find.byKey(const Key('setup-not-now')));
    await tester.pumpAndSettle();
    expect(find.text('Your suppliers'), findsNothing);
    expect(api.sentences, isEmpty);
  });

  testWidgets('with nothing left to set up the room is as it was', (tester) async {
    await _show(tester, _ok(<String, Object?>{'next': null, 'remaining': 0}));
    expect(find.byKey(const Key('setup-card')), findsNothing);
    expect(find.byKey(const Key('attention-empty')), findsOneWidget);
  });

  testWidgets('the business card step opens its own screen; no other step does', (tester) async {
    var made = 0;
    Widget card(String id) => MaterialApp(home: Scaffold(body: SetupCard(key: ValueKey<String>(id), api: _SApi(null), onCard: () => made++, next: SetupNext(id: id, title: 'Your business card', ask: 'Make a card.', example: 'x', evidence: '', remaining: 3))));
    await tester.pumpWidget(card('suppliers'));
    expect(find.byKey(const Key('setup-make-card')), findsNothing);
    await tester.pumpWidget(card('card'));
    await tester.tap(find.byKey(const Key('setup-make-card')));
    expect(made, 1);
  });
}
