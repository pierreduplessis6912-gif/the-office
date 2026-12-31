// Stock on one line (lib/features/stock, docs/decisions/stock-line.md). Pinned: Stock opens on what needs doing, each with one button, and the red button names the first; each stop shows what stands there; an order is put together with the engine's figures after every tap, what is open is asked first, and only what is chosen is sent; what came back starts at none, goes by whole boxes, and "nothing" is an answer too; boxes are said as boxes. Recorded answers, no network.
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:the_office/data/stock_line.dart';
import 'package:the_office/features/stock/work_done.dart';
import 'package:the_office/features/stock/back_page.dart';
import 'package:the_office/features/stock/item_line.dart';
import 'package:the_office/features/stock/now_page.dart';
import 'package:the_office/features/stock/order_page.dart';
import 'package:the_office/features/stock/short_page.dart';
import 'package:the_office/features/stock/stage_page.dart';

import 'stock_line_data.dart';

Future<void> _show(WidgetTester t, Widget w) async {
  t.view.physicalSize = const Size(1200, 4500);   // all of it on one screen
  addTearDown(t.view.reset);
  await t.pumpWidget(MaterialApp(home: Scaffold(body: w)));
  await t.pumpAndSettle();
}

void main() {
  test('amounts are said as a person counts them', () {
    const box = (name: 'Box', holdsMilli: 2400);
    expect(amountWords(50400, 'm2', box), '21 boxes');
    expect(amountWords(2400, 'm2', box), '1 box');
    expect(amountWords(19000, 'm2', box), '19 m²');
    expect(amountInFull(50400, 'm2', box), '21 boxes, 50.4 m²');
    expect(amountWords(6000, 'tub', null), '6 tubs');
    expect(amountWords(1000, 'tub', null), '1 tub');
    expect(parseStockLine(200, <String, Object?>{'result': <String, Object?>{}}), isNull);
  });

  testWidgets('Stock opens on what needs doing, and the red button names the first', (t) async {
    final api = StockLineFixture();
    await _show(t, StockNow(api: api));
    expect(find.text('4 things to do'), findsOneWidget);
    expect(find.text('Midland Supplies delivers today'), findsOneWidget);
    expect(find.text('Order 41, for Mr Dube.'), findsOneWidget);
    expect(find.text('For Mrs Ward and your shelf.'), findsOneWidget);
    expect(find.text('Everything is here'), findsOneWidget);
    expect(find.text('2 on the way'), findsOneWidget);
    expect(find.text('Finished. Did anything come back?'), findsOneWidget);
    expect(find.textContaining('Get some of it locally.'), findsOneWidget);
    expect(find.text('Load it'), findsNothing, reason: 'on its day a job is taken to have its material');
    expect(find.descendant(of: find.byKey(const Key('next-go')), matching: find.text('What is missing for the jobs')), findsOneWidget);
    await t.tap(find.text('It came'));
    await t.pump();
    expect(api.sent.single.$1, 'delivery.arrive');
    expect(api.sent.single.$2['orderId'], 41);
  });

  testWidgets('what the next jobs lack: got locally or waited for, one tap each, and a list to send', (t) async {
    final api = StockLineFixture();
    await _show(t, ShortPage(api: api));
    expect(find.text('Get it locally'), findsOneWidget);
    expect(find.text('Still to come'), findsOneWidget);
    expect(find.text('1 tub'), findsOneWidget);
    expect(find.text('2 boxes, 4.8 m²'), findsOneWidget);
    expect(find.textContaining('On the way from Midland Supplies, order 41, due'), findsOneWidget);
    expect(find.text('Send the shopping list'), findsOneWidget);
    await t.tap(find.byKey(const Key('got-1-5')));
    await t.pump();
    expect(api.sent.single.$1, 'job.sourced');
    expect(api.sent.single.$2, <String, Object?>{'jobId': 1, 'lines': <Object?>[<String, Object?>{'itemId': 5, 'quantityMilli': 1000}]});
    expect(shoppingWords(parseStockLine(200, stockLineBody)!.short), 'For Mrs Naidoo, Kitchen floor:\n- Flooring adhesive, 5 litre: 1 tub', reason: 'only what is got locally');
  });

  testWidgets('each stop shows what stands there', (t) async {
    await _show(t, StagePage(api: StockLineFixture(), stage: Stage.way));
    expect(find.text('Midland Supplies, order 41'), findsOneWidget);
    expect(find.text('14 boxes'), findsOneWidget);
    expect(find.text('For your shelf'), findsOneWidget);
    expect(find.byKey(const Key('way-came-42')), findsOneWidget);
    await t.tap(find.byKey(const Key('track-here')));
    await t.pumpAndSettle();
    expect(find.byKey(const Key('stage-load-1')), findsOneWidget);
    expect(find.descendant(of: find.byKey(const Key('stage-load-2')), matching: find.text('Load what is here')), findsOneWidget);
    await t.tap(find.byKey(const Key('track-out')));
    await t.pumpAndSettle();
    expect(find.byKey(const Key('stage-back-4')), findsOneWidget);
  });

  testWidgets('an order: what is open is asked first, amounts go by the box, and only what is chosen is sent', (t) async {
    final api = StockLineFixture();
    await _show(t, OrderPage(api: api, quoteIds: const <int>[9], shelf: const <({int itemId, int milli})>[(itemId: 3, milli: 60000)], maybe: const <({int id, String customer, int number})>[(id: 12, customer: 'Mr Pillay', number: 12)]));
    Finder next(String s) => find.descendant(of: find.byKey(const Key('next-go')), matching: find.text(s));
    expect(find.text('First say this'), findsOneWidget);
    expect(next('Choose the supplier'), findsOneWidget);
    expect(find.text('For Mrs Ward, 48 m². 4.8 m² more is on your shelf'), findsOneWidget);
    await t.tap(find.byKey(const Key('order-from-shelf-3-2')));
    await t.pumpAndSettle();
    expect(next('Say if VAT is added'), findsOneWidget);
    await t.tap(find.byKey(const Key('order-vat-off')));
    await t.pumpAndSettle();
    expect(find.text('20 boxes'), findsOneWidget);
    expect(next('Approve 2 orders, R12,520.00'), findsOneWidget);
    await t.tap(find.byKey(const Key('more-9-1')));
    await t.pumpAndSettle();
    expect(find.text('21 boxes'), findsOneWidget);
    await t.tap(find.byKey(const Key('order-maybe-12')));
    await t.pumpAndSettle();
    expect(find.text('For Mr Pillay, 48 m². 4.8 m² more is on your shelf'), findsOneWidget);
    await t.tap(find.byKey(const Key('order-maybe-12')));
    await t.pumpAndSettle();
    await t.tap(find.byKey(const Key('next-go')));
    await t.pump();
    expect(api.sent.single.$1, 'stock.order');
    expect(api.sent.single.$2, <String, Object?>{
      'vat': false,
      'quotes': <Object?>[<String, Object?>{'quotationId': 9, 'choose': <Object?>[<String, Object?>{'itemId': 1, 'quantityMilli': 21 * 2400 - 21}]}],
      'shelf': <Object?>[<String, Object?>{'itemId': 3, 'supplierId': 2, 'stockMilli': 60000}],
    });
  });

  testWidgets('a straight invoice: what is here is handed over, what is not is ordered for them', (t) async {
    var api = SaleLineFixture();
    await _show(t, StockNow(api: api));
    expect(find.text('Stick-down vinyl, grey ash is here for Mrs Naidoo'), findsOneWidget);
    expect(find.text('Invoice #58. Not handed over yet.'), findsOneWidget);
    expect(find.byKey(const Key('stock-job-i77')), findsOneWidget);
    await t.tap(find.text('Handed over'));
    await t.pumpAndSettle();
    expect(api.sent.single.$1, 'sale.handover');
    expect(api.sent.single.$2, <String, Object?>{'invoiceId': 77});
    api = SaleLineFixture();
    await _show(t, StagePage(key: UniqueKey(), api: api, stage: Stage.order));
    await t.tap(find.text('They have it all'));
    await t.pumpAndSettle();
    expect(api.sent.single.$2, <String, Object?>{'invoiceId': 77, 'all': true});
    await _show(t, OrderPage(key: UniqueKey(), api: api, quoteIds: const <int>[], shelf: const <({int itemId, int milli})>[(itemId: 3, milli: 60000)], sales: const <SaleNeed>[(invoiceId: 77, snagId: null, itemId: 3, milli: 30000)]));
    expect(api.asked.last['shelf'], <Object?>[<String, Object?>{'itemId': 3, 'stockMilli': 60000}, <String, Object?>{'itemId': 3, 'stockMilli': 30000, 'invoiceId': 77}]);
    expect(find.textContaining('For Mrs Naidoo'), findsOneWidget);
    expect(find.byKey(const Key('order-sale77-3')), findsOneWidget);
    await t.tap(find.byKey(const Key('order-from-sale77-3-2')));
    await t.pumpAndSettle();
    expect(api.asked.last['shelf'], <Object?>[<String, Object?>{'itemId': 3, 'stockMilli': 60000}, <String, Object?>{'itemId': 3, 'supplierId': 2, 'stockMilli': 30000, 'invoiceId': 77}], reason: 'a choice for her is not a choice for the shelf');
  });

  testWidgets('the work is done: what never came is asked first, thing by thing', (t) async {
    final api = StockLineFixture();
    await _show(t, Builder(builder: (c) => TextButton(onPressed: () => workIsDone(c, api, 2), child: const Text('go'))));
    await t.tap(find.text('go'));
    await t.pumpAndSettle();
    expect(find.text('Did this get to the job?'), findsOneWidget);
    expect(find.text('Midland Supplies, order 41'), findsOneWidget);
    expect(find.text('Never ordered'), findsOneWidget);
    expect(find.text('Still to say: 3 things'), findsOneWidget);
    await t.ensureVisible(find.byKey(const Key('done-else-5')));
    await t.tap(find.byKey(const Key('done-else-5')));
    await t.pumpAndSettle();
    expect(api.sent.last.$1, 'job.sourced');
    expect(api.sent.last.$2, <String, Object?>{'jobId': 2, 'lines': <Object?>[<String, Object?>{'itemId': 5, 'quantityMilli': 1000}]});
    for (final id in const <int>[2, 4, 5]) {
      await t.ensureVisible(find.byKey(Key('done-without-$id')));
      await t.tap(find.byKey(Key('done-without-$id')));
      await t.pumpAndSettle();
    }
    expect(find.text('The job did without it'), findsNWidgets(3));
    await t.pump(const Duration(seconds: 5));   // what was said about the last card makes way for the button
    await t.pumpAndSettle();
    expect(find.byKey(const Key('done-came-41')), findsNothing, reason: 'nothing on that order is still to be said');
    await t.tap(find.byKey(const Key('next-go')));
    await t.pumpAndSettle();
    expect(api.sent.last.$2, <String, Object?>{'jobId': 2, 'without': <Object?>[2, 4, 5]});
    expect(find.text('go'), findsOneWidget, reason: 'and the page is finished with');
  });

  testWidgets('what came back starts at none, goes by whole boxes, and nothing is an answer', (t) async {
    final api = StockLineFixture();
    await _show(t, BackPage(api: api, jobId: 4));
    expect(find.text('From Mr Botha'), findsOneWidget);
    expect(find.text('None'), findsNWidgets(2));
    expect(find.text('Nothing came back'), findsOneWidget);
    await t.tap(find.byKey(const Key('more-6')));
    await t.pump();
    expect(find.text('1 box'), findsOneWidget);
    for (var n = 0; n < 9; n++) {
      await t.tap(find.byKey(const Key('more-6')), warnIfMissed: false);
      await t.pump();
    }
    expect(find.text('7 boxes'), findsOneWidget, reason: '19 m² went out, so an eighth box is not whole');
    for (var n = 0; n < 6; n++) {
      await t.tap(find.byKey(const Key('less-6')));
      await t.pump();
    }
    await t.tap(find.text('Check and approve'));
    await t.pump();
    expect(api.sent.single.$1, 'job.returned');
    expect(api.sent.single.$2, <String, Object?>{'jobId': 4, 'lines': <Object?>[<String, Object?>{'itemId': 6, 'quantityMilli': 2400}]});
  });

  testWidgets('a product: where all of it stands, and more can be ordered from here', (t) async {
    await _show(t, SingleChildScrollView(child: ItemLine(api: StockLineFixture(), itemId: 5, unit: 'tub')));
    expect(find.text('Mrs Naidoo'), findsOneWidget);
    expect(find.text('On the way from Tides Flooring, order 42'), findsOneWidget);
    await t.tap(find.byKey(const Key('item-order')));
    await t.pumpAndSettle();
    expect(find.byType(OrderPage), findsOneWidget);
  });
}
