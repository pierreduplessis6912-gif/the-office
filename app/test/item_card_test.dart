// The stock card in the app (lib/engine/item_card_fields.dart, item_edit_page.dart, item_page.dart, stock_forms.dart ItemForm). Pinned: the item page shows the card the engine holds (description, brand, barcode, supplier code,
// origin, pack sizes) and says so when there is none; a new item sends only the card fields that were typed, packs in thousandths; an edit starts from the card and proposes ONLY what changed, an emptied field as null and a
// changed pack list whole; an edit that changed nothing sends nothing; a pack with no size is not sent. Recorded client, no network.
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:the_office/engine/engine_api.dart';
import 'package:the_office/engine/engine_fixtures.dart';
import 'package:the_office/engine/item_edit_page.dart';
import 'package:the_office/engine/item_page.dart';
import 'package:the_office/engine/stock_forms.dart';

class _Api extends FixtureEngineApi {
  final Map<String, Object?> row;
  final List<List<Object?>> sent = <List<Object?>>[];
  _Api(Map<String, EngineResponse> fixtures, this.row) : super(fixtures);

  @override
  Future<EngineResponse> read(String path) async => path.startsWith('/engine/stock?itemId=')
      ? EngineResponse(200, <String, Object?>{'status': 'ok', 'result': <String, Object?>{'stock': [row], 'locations': <Object?>[]}})
      : const EngineResponse(500, null);

  @override
  Future<EngineResponse> propose(String capability, Map<String, Object?> payload, String transcript) async {
    sent.add(<Object?>[capability, payload]);
    return const EngineResponse(200, <String, Object?>{'status': 'held', 'actionId': 7});
  }

  @override
  Future<EngineResponse> parties({String? role}) async => const EngineResponse(200, <String, Object?>{'status': 'ok', 'result': <String, Object?>{'parties': <Object?>[], 'count': 0}});
}

Map<String, Object?> _row({bool card = true}) => <String, Object?>{
      'itemId': 1, 'sku': 'VP-4', 'name': 'Vinyl plank 4mm', 'unit': 'm2', 'quantityMilli': 80000, 'availableMilli': 80000, 'reorderLevelMilli': 20000, 'reorderQtyMilli': 50000,
      'card': card
          ? <String, Object?>{
              'description': 'Click-lock plank', 'category': 'Flooring', 'brand': 'Floorline', 'barcode': '6001234567890', 'supplierCode': 'FL-VP4', 'origin': 'South Africa',
              'packs': [<String, Object?>{'name': 'Box', 'unitsMilli': 2600, 'barcode': '6001234567891'}, <String, Object?>{'name': 'Pallet', 'unitsMilli': 78000}],
            }
          : <String, Object?>{'description': null, 'category': null, 'brand': null, 'barcode': null, 'supplierCode': null, 'origin': null, 'packs': <Object?>[]},
      'locations': <Object?>[],
    };

Future<void> _settle(WidgetTester tester) async {
  for (var i = 0; i < 5; i++) {
    await tester.pump(const Duration(milliseconds: 100));
  }
}

void main() {
  final fixtures = engineResponsesFrom(engineFixtureJson);

  testWidgets('the item page shows the stock card and its pack sizes', (tester) async {
    tester.view.physicalSize = const Size(800, 2400);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.reset);
    await tester.pumpWidget(MaterialApp(home: ItemPage(api: _Api(fixtures, _row()), itemId: 1, name: 'Vinyl plank 4mm')));
    await _settle(tester);
    expect(find.text('Click-lock plank'), findsOneWidget);
    expect(find.text('Floorline'), findsOneWidget);
    expect(find.text('6001234567890'), findsOneWidget);
    expect(find.text('FL-VP4'), findsOneWidget);
    expect(find.text('South Africa'), findsOneWidget);
    expect(find.textContaining('Box · 2.6 m2 · 6001234567891'), findsOneWidget);
    expect(find.textContaining('Pallet · 78 m2'), findsOneWidget);
    expect(find.byKey(const Key('item-edit')), findsOneWidget);
  });

  testWidgets('an item with no card says so', (tester) async {
    await tester.pumpWidget(MaterialApp(home: ItemPage(api: _Api(fixtures, _row(card: false)), itemId: 1, name: 'Vinyl plank 4mm')));
    await _settle(tester);
    expect(find.byKey(const Key('item-no-card')), findsOneWidget);
  });

  testWidgets('a new item sends the card fields that were typed and its pack in thousandths', (tester) async {
    tester.view.physicalSize = const Size(800, 2400);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.reset);
    final api = _Api(fixtures, _row());
    await tester.pumpWidget(MaterialApp(home: Scaffold(body: ItemForm(api: api, onClose: () {}))));
    await _settle(tester);
    await tester.enterText(find.byKey(const Key('item-form-name')), 'Skirting 2.4m');
    await tester.enterText(find.byKey(const Key('item-form-sku')), 'SK-24');
    await tester.enterText(find.byKey(const Key('item-form-unit')), 'each');
    await tester.enterText(find.byKey(const Key('item-form-brand')), 'Floorline');
    await tester.enterText(find.byKey(const Key('item-form-barcode')), '600999');
    await tester.tap(find.byKey(const Key('item-form-add-pack')));
    await tester.pumpAndSettle();
    await tester.enterText(find.byKey(const Key('item-form-pack-0-name')), 'Bundle');
    await tester.enterText(find.byKey(const Key('item-form-pack-0-units')), '10');
    await tester.ensureVisible(find.byKey(const Key('item-form-send')));
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('item-form-send')));
    await _settle(tester);
    expect(api.sent.single.first, 'item.create');
    expect(api.sent.single.last, <String, Object?>{
      'sku': 'SK-24', 'name': 'Skirting 2.4m', 'unit': 'each', 'brand': 'Floorline', 'barcode': '600999',
      'packs': [<String, Object?>{'name': 'Bundle', 'unitsMilli': 10000}],
    });
  });

  testWidgets('a pack with no size is not sent', (tester) async {
    tester.view.physicalSize = const Size(800, 2400);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.reset);
    final api = _Api(fixtures, _row());
    await tester.pumpWidget(MaterialApp(home: Scaffold(body: ItemForm(api: api, onClose: () {}))));
    await _settle(tester);
    await tester.enterText(find.byKey(const Key('item-form-name')), 'Skirting');
    await tester.enterText(find.byKey(const Key('item-form-sku')), 'SK');
    await tester.enterText(find.byKey(const Key('item-form-unit')), 'each');
    await tester.tap(find.byKey(const Key('item-form-add-pack')));
    await tester.pumpAndSettle();
    await tester.enterText(find.byKey(const Key('item-form-pack-0-name')), 'Bundle');
    await tester.ensureVisible(find.byKey(const Key('item-form-send')));
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('item-form-send')));
    await _settle(tester);
    expect(api.sent, isEmpty);
    expect(find.textContaining('Each pack needs a name'), findsOneWidget);
  });

  testWidgets('an edit proposes only what changed, an emptied field as null and a changed pack list whole', (tester) async {
    tester.view.physicalSize = const Size(800, 3000);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.reset);
    final api = _Api(fixtures, _row());
    await tester.pumpWidget(MaterialApp(home: ItemEditPage(api: api, itemId: 1, item: _row())));
    await _settle(tester);
    expect(find.text('Floorline'), findsOneWidget);
    await tester.enterText(find.byKey(const Key('item-edit-brand')), 'Floorline Pro');
    await tester.enterText(find.byKey(const Key('item-edit-category')), '');
    await tester.enterText(find.byKey(const Key('item-edit-pack-0-units')), '3');
    await tester.ensureVisible(find.byKey(const Key('item-edit-send')));
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('item-edit-send')));
    await _settle(tester);
    expect(api.sent.single.first, 'item.revise');
    expect(api.sent.single.last, <String, Object?>{
      'itemId': 1, 'brand': 'Floorline Pro', 'category': null,
      'packs': [<String, Object?>{'name': 'Box', 'unitsMilli': 3000, 'barcode': '6001234567891'}, <String, Object?>{'name': 'Pallet', 'unitsMilli': 78000}],
    });
    expect(find.byKey(const Key('item-edit-sent')), findsOneWidget);
  });

  testWidgets('an edit that changed nothing sends nothing', (tester) async {
    tester.view.physicalSize = const Size(800, 3000);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.reset);
    final api = _Api(fixtures, _row());
    await tester.pumpWidget(MaterialApp(home: ItemEditPage(api: api, itemId: 1, item: _row())));
    await _settle(tester);
    await tester.ensureVisible(find.byKey(const Key('item-edit-send')));
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('item-edit-send')));
    await _settle(tester);
    expect(api.sent, isEmpty);
    expect(find.text('Nothing has changed.'), findsOneWidget);
  });
}
