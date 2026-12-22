// Typing quantities in packs (lib/engine/pack_units.dart, line_editor.dart, record_page.dart). Pinned: the arithmetic (3 boxes of 2.6 m2 is 7.8 m2, rounded to the nearest thousandth, nothing under a thousandth); an order line
// typed in boxes goes to the engine in the item's own unit, with the box left as a typing aid only; the hint under the quantity shows the conversion; a line with no pack chosen is sent as typed; receiving goods in boxes sends the
// item's unit. Recorded client, no network.
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:the_office/engine/engine_api.dart';
import 'package:the_office/engine/engine_fixtures.dart';
import 'package:the_office/engine/pack_units.dart';
import 'package:the_office/engine/purchase_order_form.dart';
import 'package:the_office/engine/record_page.dart';

EngineResponse _ok(Map<String, Object?> r) => EngineResponse(200, <String, Object?>{'status': 'ok', 'result': r});

class _Api extends FixtureEngineApi {
  final Map<String, EngineResponse> records;
  final List<List<Object?>> sent = <List<Object?>>[];
  _Api(Map<String, EngineResponse> fixtures, {this.records = const <String, EngineResponse>{}}) : super(fixtures);

  @override
  Future<EngineResponse> propose(String capability, Map<String, Object?> payload, String transcript) async {
    sent.add(<Object?>[capability, payload]);
    return const EngineResponse(200, <String, Object?>{'status': 'held', 'actionId': 7});
  }

  @override
  Future<EngineResponse> record(String kind, int id) async => records['$kind/$id'] ?? const EngineResponse(404, null);

  @override
  Future<EngineResponse> parties({String? role}) async => _ok(<String, Object?>{
        'parties': [<String, Object?>{'id': 4, 'name': 'Floor Supplies SA', 'kind': 'organisation', 'roles': ['supplier']}],
        'count': 1,
      });

  @override
  Future<EngineResponse> read(String path) async => path == '/engine/items'
      ? _ok(<String, Object?>{
          'items': [
            <String, Object?>{
              'id': 1, 'name': 'Vinyl plank 4mm', 'unit': 'm2', 'active': true,
              'packs': [<String, Object?>{'name': 'Box', 'unitsMilli': 2600}, <String, Object?>{'name': 'Pallet', 'unitsMilli': 78000}],
            },
          ],
        })
      : const EngineResponse(500, null);
}

Future<void> _settle(WidgetTester tester) async {
  for (var i = 0; i < 5; i++) {
    await tester.pump(const Duration(milliseconds: 100));
  }
}

void main() {
  final fixtures = engineResponsesFrom(engineFixtureJson);
  const box = PackSize('Box', 2600);

  test('packs convert to the unit in whole thousandths and nothing is made up', () {
    expect(unitsMilliOf('3', box), 7800);
    expect(unitsMilliOf('2.5', box), 6500);
    expect(unitsMilliOf('3', null), 3000);
    expect(unitsMilliOf('0', box), isNull);
    expect(unitsMilliOf('abc', box), isNull);
    expect(unitsMilliOf('0.0001', const PackSize('Tiny', 1)), isNull);
    expect(packHint('3', box, 'm2'), '= 7.8 m2');
    expect(packHint('3', null, 'm2'), '');
    expect(parsePacks(<Object?>[<String, Object?>{'name': 'Box', 'unitsMilli': 2600}, <String, Object?>{'name': 'Bad', 'unitsMilli': 0}, 'x']).length, 1);
  });

  testWidgets('an order line typed in boxes is sent in the item\'s unit, and the hint shows the conversion', (tester) async {
    tester.view.physicalSize = const Size(800, 2600);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.reset);
    final api = _Api(fixtures);
    await tester.pumpWidget(MaterialApp(home: Scaffold(body: PurchaseOrderForm(key: UniqueKey(), api: api, onClose: () {}, clock: () => DateTime(2026, 11, 29)))));
    await _settle(tester);
    await tester.tap(find.byKey(const Key('order-form-supplier')));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Floor Supplies SA').last);
    await tester.pumpAndSettle();
    await tester.ensureVisible(find.byType(DropdownButtonFormField<int?>));
    await tester.tap(find.byType(DropdownButtonFormField<int?>));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Vinyl plank 4mm').last);
    await tester.pumpAndSettle();
    expect(find.byKey(const Key('order-form-line-0-pack-hint')), findsOneWidget);
    await tester.tap(find.byType(DropdownButtonFormField<PackSize?>));
    await tester.pumpAndSettle();
    await tester.tap(find.textContaining('Box (2.6').last);
    await tester.pumpAndSettle();
    await tester.enterText(find.byKey(const Key('order-form-line-0-quantity')), '3');
    await tester.pumpAndSettle();
    expect(find.text('= 7.8 m2'), findsOneWidget);
    await tester.enterText(find.byKey(const Key('order-form-line-0-price')), '280');
    await tester.ensureVisible(find.byKey(const Key('order-form-send')));
    await tester.tap(find.byKey(const Key('order-form-send')));
    await _settle(tester);
    final payload = api.sent.single.last as Map<String, Object?>;
    expect((payload['lines'] as List).single, <String, Object?>{'description': 'Vinyl plank 4mm', 'quantityMilli': 7800, 'unit': 'm2', 'unitPriceMinor': 28000, 'taxBp': 1500});
  });

  testWidgets('goods received in boxes are sent in the item\'s unit', (tester) async {
    final po = _ok(<String, Object?>{
      'ref': <String, Object?>{'kind': 'document', 'id': 3},
      'version': 1,
      'title': 'Purchase order #1',
      'fields': <Object?>[
        <String, Object?>{'key': 'kind', 'label': 'Kind', 'value': 'purchase_order'},
        <String, Object?>{'key': 'status', 'label': 'Status', 'value': 'open'},
      ],
      'collections': <String, Object?>{
        'progress': <Object?>[
          <String, Object?>{'lineNo': 1, 'description': 'Vinyl plank 4mm', 'unit': 'm2', 'orderedMilli': 78000, 'receivedMilli': 0, 'remainingMilli': 78000, 'stockedMilli': 0, 'itemId': 1},
        ],
      },
      'relations': <Object?>[],
      'actions': <Object?>[],
      'history': <Object?>[],
    });
    final api = _Api(fixtures, records: <String, EngineResponse>{'document/3': po});
    await tester.pumpWidget(MaterialApp(home: RecordPage(api: api, kind: 'document', id: 3)));
    await _settle(tester);
    await tester.tap(find.byKey(const Key('action-receive-goods')));
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('receive-pack-1')));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Pallet').last);
    await tester.pumpAndSettle();
    await tester.enterText(find.byKey(const Key('receive-line-1')), '0.5');
    await tester.pumpAndSettle();
    expect(find.text('= 39 m2'), findsOneWidget);
    await tester.tap(find.byKey(const Key('receive-send')));
    await _settle(tester);
    expect(api.sent.single.first, 'delivery.arrive');
    expect(((api.sent.single.last as Map<String, Object?>)['lines'] as List).single, <String, Object?>{'lineNo': 1, 'arrivedMilli': 39000});
  });
}
