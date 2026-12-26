// Loading a supplier's price list, and saying what goes with a product (docs/decisions/price-list-load.md). Pinned: what the list does not say is asked before anything is checked; two prices on one line are never both what is paid; a product that looks like one
// on the books is asked about and left out until answered; a line can be left out; what is sent is the engine's own lines; what goes with a product is asked in a sentence and read back in one.
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:the_office/core/ui/goes_with.dart';
import 'package:the_office/data/goes_with.dart';
import 'package:the_office/data/price_list.dart';
import 'package:the_office/data/quote_draft.dart';
import 'package:the_office/engine/engine_api.dart';
import 'package:the_office/engine/engine_fixtures.dart';
import 'package:the_office/features/stock/price_list_page.dart';

EngineResponse _ok(Map<String, Object?> result) => EngineResponse(200, <String, Object?>{'status': 'ok', 'result': result});

class _Api extends FixtureEngineApi implements PriceListApi, QuoteDraftApi {
  _Api() : super(engineResponsesFrom(engineFixtureJson));
  final List<Map<String, Object?>> checked = <Map<String, Object?>>[];
  Map<String, Object?> list = <String, Object?>{
    'lines': <Object?>[
      <String, Object?>{'name': 'Natura line', 'unit': 'm2', 'packMicro': 2292000, 'packOf': 'm2', 'prices': <String, Object?>{'Retail': 26429, 'Nett': 18500}},
      <String, Object?>{'name': 'Grey laminate', 'prices': <String, Object?>{'Retail': 26000, 'Nett': 17200}},
      <String, Object?>{'name': 'Oak', 'unit': 'm2', 'prices': <String, Object?>{'Retail': 26500, 'Nett': 18600}},
      <String, Object?>{'name': 'Scotia', 'unit': 'length', 'prices': <String, Object?>{'Retail': 5500, 'Nett': 3800}},
    ],
    'priceNames': <Object?>[<String, Object?>{'name': 'Retail', 'is': 'retail', 'count': 4}, <String, Object?>{'name': 'Nett', 'is': 'cost', 'count': 4}],
    'unit': 'm2',
    'date': '2026-07-01',
    'vat': null,
    'truncated': false,
  };
  Map<String, Object?>? system;
  bool refuse = false;

  @override
  Future<EngineResponse> readPriceList(List<int> bytes, String filename) async => refuse ? const EngineResponse(422, <String, Object?>{'message': 'That PDF is a picture of a list.'}) : _ok(list);

  @override
  Future<EngineResponse> checkPriceList(Map<String, Object?> asked) async {
    checked.add(asked);
    final told = (asked['lines']! as List<Object?>).map((l) => (l! as Map).cast<String, Object?>()).toList()[1]['itemId'];
    return _ok(<String, Object?>{
      'lines': <Object?>[
        <String, Object?>{'n': 0, 'name': 'Natura line', 'status': 'new', 'line': <String, Object?>{'name': 'Natura line', 'unit': 'm2', 'pack': <String, Object?>{'name': 'Box', 'factorMicro': 2292000}, 'costMinor': 18500}},
        if (told == null)
          <String, Object?>{'n': 1, 'name': 'Grey laminate', 'status': 'similar', 'suggestions': <Object?>[<String, Object?>{'itemId': 9, 'name': 'Grey laminate 8mm'}], 'line': <String, Object?>{'name': 'Grey laminate', 'unit': 'm2', 'costMinor': 17200}}
        else
          <String, Object?>{'n': 1, 'name': 'Grey laminate', 'status': 'known', 'itemName': 'Grey laminate 8mm', 'oldCostMinor': null, 'line': <String, Object?>{'itemId': told, 'unit': 'm2', 'costMinor': 17200}},
        <String, Object?>{'n': 2, 'name': 'Oak', 'status': 'known', 'itemName': 'Oak laminate', 'oldCostMinor': 17000, 'changePercent': 9.4, 'line': <String, Object?>{'itemId': 4, 'unit': 'm2', 'costMinor': 18600}},
        <String, Object?>{'n': 3, 'name': 'Scotia', 'status': 'problem', 'why': 'no price in the column you pay'},
      ],
      'summary': <String, Object?>{'costAboveRetail': 0},
    });
  }

  @override
  Future<EngineResponse> quoteDraft(Map<String, Object?> draft) async => _ok(<String, Object?>{});

  @override
  Future<EngineResponse> quoteProducts(String text, {double? marginPercent}) async => _ok(<String, Object?>{
        'products': <Object?>[
          <String, Object?>{'itemId': 7, 'name': 'Underlay', 'unit': 'm2', 'units': <Object?>['m2', 'Roll'], 'packs': <Object?>[<String, Object?>{'name': 'Roll', 'holdsMilli': 15000}]},
          <String, Object?>{'itemId': 8, 'name': 'Adhesive', 'unit': 'tub', 'units': <Object?>['tub']},
        ],
      });

  @override
  Future<EngineResponse> read(String path) async => path.startsWith('/engine/item-systems') ? _ok(<String, Object?>{'systems': <Object?>[if (system != null) system]}) : await super.read(path);

  @override
  Future<EngineResponse> parties({String? role}) async => _ok(<String, Object?>{'parties': <Object?>[<String, Object?>{'id': 2, 'name': 'Azura', 'kind': 'organisation', 'roles': <Object?>['supplier']}]});

  @override
  Future<EngineResponse> propose(String capability, Map<String, Object?> payload, String transcript) async {
    await super.propose(capability, payload, transcript);
    return const EngineResponse(200, <String, Object?>{'status': 'held', 'actionId': 7, 'message': 'Waiting for approval.'});
  }
}

Future<void> _tap(WidgetTester t, String key) async {
  await t.ensureVisible(find.byKey(Key(key)));
  await t.pumpAndSettle();
  await t.tap(find.byKey(Key(key)));
  await t.pumpAndSettle();
}

Future<void> _open(WidgetTester t, Widget page) async {
  t.view.physicalSize = const Size(420, 2400);
  t.view.devicePixelRatio = 1;
  addTearDown(t.view.reset);
  await t.pumpWidget(MaterialApp(home: Builder(builder: (c) => Scaffold(body: TextButton(onPressed: () => Navigator.of(c).push(MaterialPageRoute<void>(builder: (_) => page)), child: const Text('go'))))));
  await t.tap(find.text('go'));
  await t.pumpAndSettle();
}

Future<void> _chosen(WidgetTester t, _Api api) async {
  pickListFile = () async => ('Azura July 2026.xlsx', <int>[1, 2, 3]);
  await _open(t, PriceListPage(api: api, clock: () => DateTime(2026, 12, 26)));
  await _tap(t, 'list-supplier');
  await _tap(t, 'supplier-2');
  await _tap(t, 'list-file');
}

String _problem(WidgetTester t, String key) => t.widget<Text>(find.byKey(Key(key))).data!;

void main() {
  testWidgets('what the list does not say is asked first, and only then is it checked', (t) async {
    final api = _Api();
    await _chosen(t, api);
    expect(find.textContaining('4 lines with a price'), findsOneWidget);
    expect(find.text('Natura line: R185.00'), findsOneWidget, reason: 'an example shows which price was taken');
    await _tap(t, 'list-check');
    expect(_problem(t, 'list-problem'), 'Say whether VAT is in these prices.');
    await _tap(t, 'list-vat-false');
    await _tap(t, 'list-check');
    expect(_problem(t, 'list-problem'), 'Say what the prices are for.');
    expect(api.checked, isEmpty);
    await _tap(t, 'list-unit-m2');
    await _tap(t, 'list-check');
    expect(api.checked.single['supplierId'], 2);
    expect(api.checked.single['vatIncluded'], false);
    expect((api.checked.single['lines']! as List<Object?>).first, <String, Object?>{'name': 'Natura line', 'unit': 'm2', 'packMicro': 2292000, 'packOf': 'm2', 'costMinor': 18500, 'retailMinor': 26429});
  });

  testWidgets('another price can be the one paid, and never two on one line', (t) async {
    final api = _Api();
    await _chosen(t, api);
    await _tap(t, 'list-paid-Retail');
    expect(find.text('Natura line: R264.29'), findsOneWidget);
    expect(t.widget<FilterChip>(find.byKey(const Key('list-paid-Nett'))).selected, isFalse);
  });

  testWidgets('a close one is left out until it is answered, a line can be left out, and the engine\'s own lines are sent', (t) async {
    final api = _Api();
    await _chosen(t, api);
    await _tap(t, 'list-vat-false');
    await _tap(t, 'list-unit-m2');
    await _tap(t, 'list-check');
    expect(find.text('Load 2 prices'), findsOneWidget);
    expect(find.textContaining('Was R170.00, up 9.4%'), findsOneWidget);
    expect(find.textContaining('2.292 m² in a box'), findsOneWidget);
    expect(find.textContaining('Scotia: no price in the column you pay'), findsOneWidget);
    await _tap(t, 'list-is-1-9');
    expect(((api.checked.last['lines']! as List<Object?>)[1]! as Map)['itemId'], 9);
    expect(find.text('Load 3 prices'), findsOneWidget);
    await _tap(t, 'list-line-2');
    await _tap(t, 'list-load');
    expect(api.proposed.single['capability'], 'price_list.load');
    expect(api.proposed.single['payload'], <String, Object?>{
      'supplierId': 2,
      'effectiveFrom': '2026-07-01',
      'listName': 'Azura July 2026',
      'lines': <Object?>[
        <String, Object?>{'name': 'Natura line', 'unit': 'm2', 'pack': <String, Object?>{'name': 'Box', 'factorMicro': 2292000}, 'costMinor': 18500},
        <String, Object?>{'itemId': 9, 'unit': 'm2', 'costMinor': 17200},
      ],
    });
  });

  testWidgets('a file that cannot be read says why', (t) async {
    await _chosen(t, _Api()..refuse = true);
    expect(_problem(t, 'list-problem'), 'That PDF is a picture of a list.');
    expect(find.byKey(const Key('list-check')), findsNothing);
  });

  testWidgets('what goes with a product is said once, and a roll that says what it covers needs nothing typed', (t) async {
    final api = _Api();
    await _open(t, GoesWithPage(api: api, itemId: 1, name: 'Oak laminate', unit: 'm2'));
    await t.enterText(find.byKey(const Key('goes-with-waste')), '10');
    await _tap(t, 'goes-with-add');
    await _tap(t, 'found-product-7');
    expect(find.text('1 roll for every 15 m²'), findsOneWidget);
    await _tap(t, 'goes-with-add');
    await _tap(t, 'found-product-8');
    await _tap(t, 'goes-with-save');
    expect(_problem(t, 'goes-with-problem'), 'Say how much Adhesive it takes.');
    expect(api.proposed, isEmpty);
    await _tap(t, 'along-perJob-8');
    await t.enterText(find.byKey(const Key('along-much-8')), '2');
    await t.pump();
    expect(find.text('2 tubs on every job'), findsOneWidget);
    await _tap(t, 'goes-with-save');
    expect(api.proposed.single['capability'], 'item.system.set');
    expect(api.proposed.single['payload'], <String, Object?>{
      'itemId': 1,
      'wastagePercent': 10,
      'companions': <Object?>[
        <String, Object?>{'itemId': 7, 'unit': 'Roll', 'rule': <String, Object?>{'kind': 'coverage', 'coverageMilli': 15000}},
        <String, Object?>{'itemId': 8, 'unit': 'tub', 'rule': <String, Object?>{'kind': 'per_job', 'quantityMilli': 2000}},
      ],
    });
  });

  testWidgets('a product shows what goes with it in a sentence', (t) async {
    final api = _Api()..system = <String, Object?>{'itemId': 1, 'wastagePercent': 10, 'companions': <Object?>[<String, Object?>{'itemId': 7, 'itemName': 'Underlay', 'unit': 'Roll', 'rule': <String, Object?>{'kind': 'coverage', 'coverageMilli': 15000}}]};
    await _open(t, Scaffold(body: GoesWith(api: api, itemId: 1, name: 'Oak laminate', unit: 'm2')));
    expect(find.text('Underlay: 1 roll for every 15 m²'), findsOneWidget);
    expect(find.text('10% extra for cutting'), findsOneWidget);
  });

  test('something that cannot be read is never dropped by saving over it', () {
    expect(parseSystem(200, <String, Object?>{'result': <String, Object?>{'systems': <Object?>[<String, Object?>{'companions': <Object?>[<String, Object?>{'itemId': 7, 'rule': <String, Object?>{'kind': 'new kind'}}]}]}}), isNull);
    expect(parseSystem(200, <String, Object?>{'result': <String, Object?>{'systems': <Object?>[]}})!.recorded, isFalse);
  });
}
