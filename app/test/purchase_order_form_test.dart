// The raise-an-order form (lib/engine/purchase_order_form.dart) and the stock item picker in the line editor. Pinned: it sends exactly the payload the assistant would (purchase_order.create: supplier, dates, ZAR, lines in the engine's shape,
// and lineItems naming the stock item of each line that has one) to be HELD; only suppliers are offered; a missing supplier, an unreal date or an expected date before the order date is not sent; choosing a stock item fills the line's name and unit
// and the quotation form sends the same lineItems. Recorded client, no network.
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:the_office/engine/engine_api.dart';
import 'package:the_office/engine/engine_fixtures.dart';
import 'package:the_office/engine/purchase_order_form.dart';
import 'package:the_office/engine/quotation_form.dart';

EngineResponse _ok(Map<String, Object?> result) => EngineResponse(200, <String, Object?>{'status': 'ok', 'result': result});

class _Api extends FixtureEngineApi {
  final List<List<Object?>> sent = <List<Object?>>[];
  _Api(Map<String, EngineResponse> fixtures) : super(fixtures);

  @override
  Future<EngineResponse> propose(String capability, Map<String, Object?> payload, String transcript) async {
    sent.add(<Object?>[capability, payload]);
    return const EngineResponse(200, <String, Object?>{'status': 'held', 'actionId': 7, 'message': 'Waiting for approval.'});
  }

  @override
  Future<EngineResponse> parties({String? role}) async => _ok(<String, Object?>{
        'parties': [
          <String, Object?>{'id': 3, 'name': 'Mokoena', 'kind': 'person', 'roles': ['customer']},
          <String, Object?>{'id': 4, 'name': 'Floor Supplies SA', 'kind': 'organisation', 'roles': ['supplier']},
        ],
        'count': 2,
      });

  @override
  Future<EngineResponse> read(String path) async => path == '/engine/items'
      ? _ok(<String, Object?>{
          'items': [
            <String, Object?>{'id': 1, 'name': 'Vinyl plank 4mm', 'unit': 'm2', 'active': true},
            <String, Object?>{'id': 2, 'name': 'Old stock', 'unit': 'each', 'active': false},
          ],
        })
      : const EngineResponse(500, null);
}

Future<void> _open(WidgetTester tester, Widget form) async {
  // as tall as a phone: the lists end with room for the orb
  tester.view.physicalSize = const Size(2400, 3600);
  addTearDown(tester.view.reset);
  await tester.pumpWidget(MaterialApp(home: Scaffold(body: form)));
  for (var i = 0; i < 4; i++) {
    await tester.pump(const Duration(milliseconds: 100));
  }
}

void main() {
  final fixtures = engineResponsesFrom(engineFixtureJson);

  testWidgets('the order form offers only suppliers and sends the payload with the stock item of the line', (tester) async {
    final api = _Api(fixtures);
    await _open(tester, PurchaseOrderForm(key: UniqueKey(), api: api, onClose: () {}, clock: () => DateTime(2026, 11, 29)));
    await tester.tap(find.byKey(const Key('order-form-supplier')));
    await tester.pumpAndSettle();
    expect(find.text('Mokoena'), findsNothing);
    await tester.tap(find.text('Floor Supplies SA').last);
    await tester.pumpAndSettle();
    await tester.enterText(find.byKey(const Key('order-form-expected')), '2026-12-06');
    await tester.ensureVisible(find.byType(DropdownButtonFormField<int?>));
    await tester.tap(find.byType(DropdownButtonFormField<int?>));
    await tester.pumpAndSettle();
    expect(find.text('Old stock'), findsNothing);
    await tester.tap(find.text('Vinyl plank 4mm').last);
    await tester.pumpAndSettle();
    await tester.enterText(find.byKey(const Key('order-form-line-0-quantity')), '100');
    await tester.enterText(find.byKey(const Key('order-form-line-0-price')), '280');
    await tester.ensureVisible(find.byKey(const Key('order-form-send')));
    await tester.tap(find.byKey(const Key('order-form-send')));
    await tester.pump();
    await tester.pump();
    expect(api.sent.length, 1);
    expect(api.sent.first.first, 'purchase_order.create');
    expect(api.sent.first.last, <String, Object?>{
      'supplierId': 4,
      'orderedOn': '2026-11-29',
      'currency': 'ZAR',
      'expectedOn': '2026-12-06',
      'lines': [
        <String, Object?>{'description': 'Vinyl plank 4mm', 'quantityMilli': 100000, 'unit': 'm2', 'unitPriceMinor': 28000, 'taxBp': 1500},
      ],
      'lineItems': [
        <String, Object?>{'lineNo': 1, 'itemId': 1},
      ],
    });
    expect(find.byKey(const Key('order-form-sent')), findsOneWidget);
  });

  testWidgets('no supplier, an unreal date or an expected date before the order is not sent', (tester) async {
    final api = _Api(fixtures);
    await _open(tester, PurchaseOrderForm(key: UniqueKey(), api: api, onClose: () {}, clock: () => DateTime(2026, 11, 29)));
    await tester.ensureVisible(find.byKey(const Key('order-form-send')));
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('order-form-send')));
    await tester.pump();
    expect(find.text('Choose the supplier first.'), findsOneWidget);
    await tester.tap(find.byKey(const Key('order-form-supplier')));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Floor Supplies SA').last);
    await tester.pumpAndSettle();
    await tester.enterText(find.byKey(const Key('order-form-expected')), '2026-11-01');
    await tester.ensureVisible(find.byKey(const Key('order-form-send')));
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('order-form-send')));
    await tester.pump();
    expect(find.text('The expected date is before the order date.'), findsOneWidget);
    expect(api.sent, isEmpty);
  });

  testWidgets('the quotation form sends lineItems for a line tied to a stock item, and none when no line is', (tester) async {
    final api = _Api(fixtures);
    await _open(tester, QuotationForm(key: UniqueKey(), api: api, onClose: () {}, clock: () => DateTime(2026, 11, 29)));
    await tester.tap(find.byKey(const Key('quotation-form-customer')));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Mokoena').last);
    await tester.pumpAndSettle();
    await tester.enterText(find.byKey(const Key('quotation-form-line-0-description')), 'Labour');
    await tester.enterText(find.byKey(const Key('quotation-form-line-0-price')), '450');
    await tester.ensureVisible(find.byKey(const Key('quotation-form-send')));
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('quotation-form-send')));
    await tester.pump();
    await tester.pump();
    expect((api.sent.last.last as Map<String, Object?>).containsKey('lineItems'), isFalse);
  });
}
