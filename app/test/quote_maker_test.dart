// The page a quote is made on (docs/decisions/quote-page.md). Pinned: the first product brings its cost, what goes with it and the total; the wheel shows the engine's own figure for where it stands and asks nothing while it turns; let go, the margin is kept on the
// product and what goes with it follows; a line in the person's own words asks for its price before a quote can be made; what is sent is the engine's lines at the engine's prices for one approval; nothing half made is lost.
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:the_office/data/draft_keeper.dart';
import 'package:the_office/data/quote_draft.dart';
import 'package:the_office/engine/engine_api.dart';
import 'package:the_office/engine/engine_fixtures.dart';
import 'package:the_office/engine/quotes_room.dart';
import 'package:the_office/features/quoting/maker_words.dart';
import 'package:the_office/features/quoting/quote_maker_page.dart';

EngineResponse _ok(Map<String, Object?> result) => EngineResponse(200, <String, Object?>{'status': 'ok', 'result': result});
List<Map<String, Object?>> _maps(Object? v) => <Map<String, Object?>>[for (final x in (v as List? ?? const <Object?>[])) (x! as Map).cast<String, Object?>()];

class _Memory implements DraftKeeper {
  _Memory([this.kept]);
  Map<String, Object?>? kept;
  @override
  Future<DraftQuote?> read() async => kept == null ? null : DraftQuote.read(kept);
  @override
  Future<void> keep(DraftQuote quote) async => kept = quote.toJson();
  @override
  Future<void> forget() async => kept = null;
}

/// Stands in for the engine with simple sums: laminate costs R100.00 and takes one roll of underlay at R50.00.
class _Api extends FixtureEngineApi implements QuoteDraftApi {
  _Api() : super(engineResponsesFrom(engineFixtureJson));
  final List<Map<String, Object?>> asked = <Map<String, Object?>>[];
  bool down = false, seesCost = true;

  int _at(int cost, double margin) => (cost / (1 - margin / 100)).round();

  @override
  Future<EngineResponse> quoteDraft(Map<String, Object?> draft) async {
    asked.add(draft);
    if (down) return const EngineResponse(500, <String, Object?>{'message': 'It is down.'});
    if (!seesCost && draft['wheel'] != null) return const EngineResponse(409, <String, Object?>{'message': 'A margin needs permission to see what products cost.'});
    final rows = <Map<String, Object?>>[];
    for (final l in _maps(draft['lines'])) {
      final q = l['quantityMilli']! as int, m = (l['marginPercent'] as num?)?.toDouble();
      if (l['itemId'] == null) {
        final p = l['unitPriceMinor'] as int?;
        rows.add(<String, Object?>{'key': l['key'], 'itemId': null, 'description': l['description'], 'unit': l['unit'], 'askedMilli': q, 'quantityMilli': q, 'unitPriceMinor': p, 'netMinor': p == null ? 0 : p * q ~/ 1000, 'priceFrom': p == null ? 'none' : 'typed', 'costed': false});
        continue;
      }
      final p = l['unitPriceMinor'] as int? ?? (m == null ? null : _at(10000, m));
      rows.add(<String, Object?>{'key': l['key'], 'itemId': 1, 'description': 'Oak laminate', 'unit': 'm2', 'askedMilli': q, 'quantityMilli': q, 'unitPriceMinor': p, 'netMinor': p == null ? 0 : p * q ~/ 1000, 'priceFrom': 'margin', 'costed': true, 'supplierName': 'Azura', 'costEachMinor': 10000, 'marginPercent': m});
      final own = _maps(l['companions']).where((c) => c['itemId'] == 2).firstOrNull;
      if (own?['off'] == true) continue;
      final cm = (own?['marginPercent'] as num?)?.toDouble() ?? m, cp = cm == null ? null : _at(5000, cm);
      rows.add(<String, Object?>{'key': '${l['key']}-2', 'of': l['key'], 'itemId': 2, 'description': 'Underlay', 'unit': 'Roll', 'askedMilli': 1000, 'quantityMilli': 1000, 'unitPriceMinor': cp, 'netMinor': cp ?? 0, 'priceFrom': 'margin', 'costed': true, 'supplierName': 'Azura', 'costEachMinor': 5000, 'marginPercent': cm});
    }
    final net = rows.fold<int>(0, (a, r) => a + (r['netMinor']! as int)), costed = rows.where((r) => r['costed'] == true).toList(), wheel = draft['wheel'];
    final turned = costed.where((r) => wheel == 'all' || r['key'] == wheel || r['of'] == wheel).map((r) => r['key']! as String).toList();
    return _ok(<String, Object?>{
      'lines': rows,
      'pricesAre': 'plus_vat',
      'vatRegistered': true,
      'costShown': seesCost,
      'totals': <String, Object?>{'netMinor': net, 'taxMinor': 0, 'grossMinor': net, 'unpricedLines': rows.where((r) => r['unitPriceMinor'] == null).length, 'costMinor': 0, 'profitMinor': 777, 'marginPercent': costed.isEmpty ? null : costed.first['marginPercent'], 'uncostedNetMinor': 0, 'costedLines': costed.length},
      if (wheel != null && turned.isNotEmpty)
        'wheel': <String, Object?>{
          'keys': turned,
          'unitPriceMinor': <String, Object?>{for (final k in turned) k: <int>[for (var i = 0; i <= 120; i++) i]},
          'lineNetMinor': <String, Object?>{for (final k in turned) k: <int>[for (var i = 0; i <= 120; i++) i * 10]},
          'netMinor': <int>[for (var i = 0; i <= 120; i++) i * 100],
          'grossMinor': <int>[for (var i = 0; i <= 120; i++) i * 100],
          'profitMinor': <int>[for (var i = 0; i <= 120; i++) i],
          'marginPercent': <num>[for (var i = 0; i <= 120; i++) i / 2],
        },
    });
  }

  @override
  Future<EngineResponse> quoteProducts(String text, {double? marginPercent}) async => _ok(<String, Object?>{
        'products': 'oak laminate azura'.contains(text.toLowerCase()) ? <Object?>[<String, Object?>{'itemId': 1, 'name': 'Oak laminate', 'unit': 'm2', 'unitPriceMinor': null, 'priceFrom': 'none', 'costMinor': 10000, 'supplierName': 'Azura', 'goesWith': <Object?>['Underlay']}] : <Object?>[],
      });

  @override
  Future<EngineResponse> parties({String? role}) async => _ok(<String, Object?>{'parties': <Object?>[<String, Object?>{'id': 3, 'name': 'Mokoena', 'kind': 'person', 'roles': <Object?>['customer']}]});

  @override
  Future<EngineResponse> propose(String capability, Map<String, Object?> payload, String transcript) async {
    await super.propose(capability, payload, transcript);
    return const EngineResponse(200, <String, Object?>{'status': 'held', 'actionId': 7, 'message': 'Waiting for approval.'});
  }
}

Future<void> _wait(WidgetTester t) async {
  for (var i = 0; i < 6; i++) {
    await t.pump(const Duration(milliseconds: 100));
  }
}

Future<void> _open(WidgetTester t, _Api api, [_Memory? memory]) async {
  t.view.physicalSize = const Size(400, 860);
  t.view.devicePixelRatio = 1;
  addTearDown(t.view.reset);
  await t.pumpWidget(MaterialApp(home: Builder(builder: (c) => Scaffold(body: TextButton(onPressed: () => Navigator.of(c).push(MaterialPageRoute<void>(builder: (_) => QuoteMakerPage(api: api, keeper: memory ?? _Memory(), clock: () => DateTime(2026, 12, 26)))), child: const Text('go'))))));
  await t.tap(find.text('go'));
  await t.pumpAndSettle();
}

Future<void> _tap(WidgetTester t, String key) async {
  await t.ensureVisible(find.byKey(Key(key)));
  await t.pumpAndSettle();
  await t.tap(find.byKey(Key(key)));
  await _wait(t);
}

Future<void> _laminate(WidgetTester t) async {
  await t.enterText(find.byKey(const Key('maker-find')), 'oak');
  await _wait(t);
  await _tap(t, 'maker-found-1');
}

String _words(WidgetTester t, String key) => t.widget<Text>(find.byKey(Key(key))).data!;

void main() {
  testWidgets('a few letters find the product with its cost, and it brings what goes with it', (t) async {
    final api = _Api();
    await _open(t, api);
    await t.enterText(find.byKey(const Key('maker-find')), 'oak');
    await _wait(t);
    expect(find.textContaining('Costs R100.00, Azura'), findsOneWidget);
    expect(find.textContaining('with underlay'), findsOneWidget);
    await _tap(t, 'maker-found-1');
    expect(find.byKey(const Key('maker-row-l1')), findsOneWidget);
    expect(find.byKey(const Key('maker-row-l1-2')), findsOneWidget);
    expect(find.textContaining('Turn the wheel to set your margin'), findsOneWidget);
    expect(find.text('1 m², no price yet'), findsOneWidget);
  });

  testWidgets("the wheel shows the engine's figure for where it stands without asking, and let go it prices the product and what goes with it", (t) async {
    final api = _Api();
    await _open(t, api);
    await _laminate(t);
    await _tap(t, 'maker-row-l1');   // closed: the wheel turns the whole quote
    final before = api.asked.length, g = await t.startGesture(t.getCenter(find.byKey(const Key('margin-dial'))));
    await g.moveBy(const Offset(-40, 0));
    await g.moveBy(const Offset(-40, 0));
    await t.pump();
    expect(api.asked.length, before, reason: 'turning asks nothing');
    final at = double.parse(RegExp(r'([\d.]+)%').firstMatch((t.widget<Text>(find.byKey(const Key('maker-about'))).textSpan! as TextSpan).toPlainText())![1]!);
    expect(at, greaterThan(30));
    expect(_words(t, 'maker-total'), 'R${(at * 2).toStringAsFixed(2)}');
    await g.up();
    await t.pumpAndSettle();
    final sent = _maps(api.asked.last['lines']).single;
    expect(sent['marginPercent'], isA<double>());
    expect((sent['marginPercent']! as double) * 2 % 1, 0, reason: 'in halves');
    expect(_maps(sent['companions']).single, <String, Object?>{'itemId': 2}, reason: 'the underlay follows its laminate');
  });

  testWidgets('a line that is open is turned by itself', (t) async {
    final api = _Api();
    await _open(t, api);
    await _laminate(t);
    await _tap(t, 'margin-plus');
    await _tap(t, 'maker-row-l1-2');
    expect(api.asked.last['wheel'], 'l1-2');
    expect((t.widget<Text>(find.byKey(const Key('maker-about'))).textSpan! as TextSpan).toPlainText(), '31.0% margin on Underlay');
    await _tap(t, 'margin-plus');
    final sent = _maps(api.asked.last['lines']).single;
    expect(sent['marginPercent'], 31.0);
    expect(_maps(sent['companions']).single['marginPercent'], 32.0);
    await _tap(t, 'maker-whole-quote');
    expect(api.asked.last['wheel'], 'all');
  });

  testWidgets('what goes with it can be taken off, and stays off', (t) async {
    final api = _Api();
    await _open(t, api);
    await _laminate(t);
    await _tap(t, 'maker-row-l1-2');
    await _tap(t, 'maker-remove');
    expect(find.byKey(const Key('maker-row-l1-2')), findsNothing);
    await _tap(t, 'margin-plus');
    expect(find.byKey(const Key('maker-row-l1-2')), findsNothing);
  });

  testWidgets('a line in their own words needs a price, a new customer is given on the spot, and one proposal carries the engine\'s own lines', (t) async {
    final api = _Api(), memory = _Memory();
    await _open(t, api, memory);
    await _laminate(t);
    await _tap(t, 'margin-plus');
    await t.enterText(find.byKey(const Key('maker-find')), 'Move the piano');
    await _wait(t);
    await _tap(t, 'maker-as-typed');
    await _tap(t, 'maker-make');
    await t.enterText(find.byKey(const Key('maker-customer-name')), 'Mrs Botha');
    await t.pump();
    await t.enterText(find.byKey(const Key('maker-customer-phone')), '082 555 0000');
    await _tap(t, 'maker-customer-new');
    await t.pumpAndSettle();
    expect(_words(t, 'maker-problem'), 'Give Move the piano a price first.');
    expect(api.proposed, isEmpty);
    await t.enterText(find.byKey(const Key('maker-price')), '450');
    await t.testTextInput.receiveAction(TextInputAction.done);
    await _wait(t);
    await _tap(t, 'maker-make');
    await t.pumpAndSettle();
    expect(api.proposed.single['capability'], 'quotation.create');
    expect(api.proposed.single['payload'], <String, Object?>{
      'newCustomer': <String, Object?>{'on': 'new', 'name': 'Mrs Botha', 'phone': '082 555 0000', 'email': ''},
      'issuedOn': '2026-12-26',
      'currency': 'ZAR',
      'pricesAre': 'plus_vat',
      'lines': <Object?>[
        <String, Object?>{'description': 'Oak laminate', 'quantityMilli': 1000, 'unit': 'm2', 'unitPriceMinor': 14493},
        <String, Object?>{'description': 'Underlay', 'quantityMilli': 1000, 'unit': 'Roll', 'unitPriceMinor': 7246},
        <String, Object?>{'description': 'Move the piano', 'quantityMilli': 1000, 'unit': null, 'unitPriceMinor': 45000},
      ],
      'lineItems': <Object?>[<String, Object?>{'lineNo': 1, 'itemId': 1}, <String, Object?>{'lineNo': 2, 'itemId': 2}],
    });
    expect(find.byKey(const Key('maker-find')), findsNothing, reason: 'the page is finished with');
    expect(memory.kept, isNull);
  });

  testWidgets('what is half made is there again, and can be started over', (t) async {
    final memory = _Memory(<String, Object?>{'customer': <String, Object?>{'id': 3, 'name': 'Mokoena'}, 'options': <Object?>[<Object?>[<String, Object?>{'key': 'l1', 'itemId': 1, 'quantityMilli': 40000, 'marginPercent': 35}]]});
    await _open(t, _Api(), memory);
    expect(find.text('Mokoena'), findsOneWidget);
    expect(find.byKey(const Key('maker-carried')), findsOneWidget);
    expect(find.byKey(const Key('maker-row-l1')), findsOneWidget);
    await _tap(t, 'maker-over');
    expect(find.byKey(const Key('maker-row-l1')), findsNothing);
    expect(memory.kept, isNull);
  });

  testWidgets('the customer\'s side shows no cost and nothing kept', (t) async {
    await _open(t, _Api());
    await _laminate(t);
    await _tap(t, 'margin-plus');
    expect(find.textContaining('Azura'), findsWidgets);
    await _tap(t, 'maker-customer-sees');
    expect(find.textContaining('Azura'), findsNothing);
    expect(find.textContaining('keeps'), findsNothing);
    expect(find.byKey(const Key('maker-kept')), findsNothing);
    expect(find.byKey(const Key('margin-dial')), findsNothing);
    expect(find.byKey(const Key('maker-total')), findsOneWidget);
  });

  testWidgets('somebody who may not see costs still makes quotes, with no wheel', (t) async {
    await _open(t, _Api()..seesCost = false);
    await _laminate(t);
    expect(find.byKey(const Key('maker-row-l1')), findsOneWidget);
    expect(find.byKey(const Key('margin-dial')), findsNothing);
    expect(find.byKey(const Key('maker-kept')), findsNothing);
  });

  testWidgets('when it cannot be worked out it says so, makes nothing, and tries again', (t) async {
    final api = _Api();
    await _open(t, api);
    await _laminate(t);
    api.down = true;
    await _tap(t, 'margin-plus');
    expect(_words(t, 'maker-problem'), 'It is down.');
    expect(t.widget<FilledButton>(find.byKey(const Key('maker-make'))).onPressed, isNull);
    api.down = false;
    await _tap(t, 'maker-again');
    expect(find.byKey(const Key('maker-problem')), findsNothing);
    expect(t.widget<FilledButton>(find.byKey(const Key('maker-make'))).onPressed, isNotNull);
  });

  testWidgets('New quotation in the quotes room opens the page', (t) async {
    await t.pumpWidget(MaterialApp(home: Scaffold(body: QuotesRoom(api: _Api()))));
    await _wait(t);
    await t.tap(find.byKey(const Key('quotes-add')));
    await t.pumpAndSettle();
    expect(find.byKey(const Key('maker-who')), findsOneWidget);
  });

  test('quantities read the way people write them', () {
    expect(howMuch(45600, 'm2'), '45.6 m²');
    expect(howMuch(1000, 'Roll'), '1 roll');
    expect(howMuch(3000, 'Box'), '3 boxes');
    expect(howMuch(2000, 'each'), '2');
    expect(howMuch(2000, null), '2');
    expect(percentWords(-3.2), 'loses 3.2%');
  });

  test('a line that cannot be read spoils the whole answer rather than going missing', () {
    expect(parseDraft(200, <String, Object?>{'result': <String, Object?>{'lines': <Object?>[<String, Object?>{'key': 'a'}], 'totals': <String, Object?>{'netMinor': 1}}}), isNull);
  });
}
