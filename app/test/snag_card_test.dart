// A snag on its job's page (app/lib/features/stock/snag_card.dart). Pinned: where each thing stands is said in words, and the one button is always for what comes next: order it, it came, choose the day, it is fixed; what is to be got locally can be ticked off by itself.
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:the_office/core/office_theme.dart';
import 'package:the_office/data/snag.dart';
import 'package:the_office/engine/engine_api.dart';
import 'package:the_office/features/stock/job_story.dart';
import 'package:the_office/features/stock/order_page.dart';
import 'package:the_office/features/stock/snag_card.dart';

class _Api extends FixtureEngineApi implements SnagLocalApi {
  _Api() : super(const <String, EngineResponse>{});
  final List<(String, Map<String, Object?>)> sent = <(String, Map<String, Object?>)>[];

  final List<(int, int, bool)> locals = <(int, int, bool)>[];
  @override
  Future<EngineResponse> snagLocal(int snagId, int itemId, bool local) async {
    locals.add((snagId, itemId, local));
    return const EngineResponse(200, <String, Object?>{'status': 'ok'});
  }

  @override
  Future<EngineResponse> propose(String capability, Map<String, Object?> payload, String transcript) async {
    sent.add((capability, payload));
    return const EngineResponse(200, <String, Object?>{'status': 'held', 'actionId': 7});
  }
}

JobSnag _snag(Map<String, Object?> more) => parseSnags(<Object?>[<String, Object?>{'id': 31, 'note': 'Strip at the door is loose', 'open': true, ...more}]).single;
Map<String, Object?> _need(String key, String name, String stands, {Map<String, Object?> more = const <String, Object?>{}}) => <String, Object?>{'key': key, 'name': name, 'itemId': key.startsWith('item:') ? int.parse(key.substring(5)) : null, 'unit': 'each', 'quantityMilli': 1000, 'pack': null, 'stands': stands, 'toBuyMilli': stands == 'order' || stands == 'local' ? 1000 : 0, ...more};

Future<_Api> _show(WidgetTester t, JobSnag s) async {
  final api = _Api();
  await t.pumpWidget(MaterialApp(theme: officeTheme(), home: Scaffold(body: SingleChildScrollView(child: SnagCard(key: UniqueKey(), api: api, jobId: 4, customer: 'Koos', snag: s, onChanged: () {})))));
  await t.pump();
  return api;
}

String _next(WidgetTester t) => (t.widget<OutlinedButton>(find.byKey(const Key('snag-next-31'))).child! as Text).data!;

void main() {
  testWidgets('to order: the button opens what to order, for this snag', (t) async {
    await _show(t, _snag(<String, Object?>{'stands': 'order', 'needs': <Object?>[_need('item:3', 'Trim', 'order')]}));
    expect(find.text('Trim, 1'), findsOneWidget);
    expect(find.text('To order'), findsOneWidget);
    expect(_next(t), 'Place the order');
    await t.tap(find.byKey(const Key('snag-next-31')));
    await t.pump();
    await t.pump(const Duration(seconds: 1));
    expect(t.widget<OrderPage>(find.byType(OrderPage)).sales, [(invoiceId: null, snagId: 31, itemId: 3, milli: 1000)]);
  });

  testWidgets('on the way it says from whom, and the button is for when it came', (t) async {
    await _show(t, _snag(<String, Object?>{'stands': 'way', 'needs': <Object?>[_need('item:3', 'Trim', 'way', more: <String, Object?>{'orderId': 9, 'number': 41, 'supplier': 'Midland Supplies', 'expectedOn': '2027-01-05'})]}));
    expect(find.text('On the way from Midland Supplies, order 41, due 5 Jan 2027'), findsOneWidget);
    expect(_next(t), 'It came');
  });

  testWidgets('what is got locally is ticked off by itself', (t) async {
    final api = await _show(t, _snag(<String, Object?>{'stands': 'order', 'needs': <Object?>[_need('words:brass screws', 'Brass screws', 'local'), _need('item:3', 'Trim', 'here')]}));
    await t.tap(find.byKey(const Key('snag-got-words:brass screws')));
    await t.pump();
    expect(api.sent.single.$1, 'job.snag_change');
    expect(api.sent.single.$2, <String, Object?>{'jobId': 4, 'snagId': 31, 'got': <String>['words:brass screws']});
  });

  testWidgets('everything here: choose the day; with a day: it is fixed; a day that passed is said', (t) async {
    await _show(t, _snag(<String, Object?>{'stands': 'here', 'needs': <Object?>[_need('item:3', 'Trim', 'here')]}));
    expect(_next(t), 'Choose the day');
    await _show(t, _snag(<String, Object?>{'stands': 'none'}));
    expect(_next(t), 'Choose the day');
    final api = await _show(t, _snag(<String, Object?>{'stands': 'here', 'fixOn': '2026-01-05', 'fixer': 'Sipho', 'needs': <Object?>[_need('item:3', 'Trim', 'here')]}));
    expect(find.text('It was to be fixed on 5 Jan 2026, Sipho'), findsOneWidget);
    await t.tap(find.byKey(const Key('snag-next-31')));
    await t.pump();
    expect(api.sent.single.$1, 'job.snag_close');
    expect(api.sent.single.$2, <String, Object?>{'jobId': 4, 'snagId': 31});
  });

  testWidgets('order it or get it locally: two choices, changed at once', (t) async {
    final api = await _show(t, _snag(<String, Object?>{'stands': 'order', 'needs': <Object?>[_need('item:3', 'Trim', 'order')]}));
    await t.tap(find.byKey(const Key('buy-3-1')));
    await t.pump();
    expect(api.locals, [(31, 3, true)]);
    expect(api.sent, isEmpty, reason: 'a plan, not a fact: no card');
    final other = await _show(t, _snag(<String, Object?>{'stands': 'order', 'needs': <Object?>[_need('item:3', 'Trim', 'local', more: <String, Object?>{'toBuyMilli': 1000})]}));
    expect(t.widget<Text>(find.byKey(const Key('buy-says-3'))).data, 'It is on your shopping list, and on no order.');
    await t.tap(find.byKey(const Key('buy-3-0')));
    await t.pump();
    expect(other.locals, [(31, 3, false)]);
  });

  testWidgets('on order already: cancelled only when nothing else is on it', (t) async {
    final way = <String, Object?>{'orderId': 9, 'number': 41, 'supplier': 'Midland Supplies'};
    await _show(t, _snag(<String, Object?>{'stands': 'way', 'needs': <Object?>[_need('item:3', 'Trim', 'way', more: way)]}));
    await t.tap(find.byKey(const Key('snag-mind-3')));
    await t.pumpAndSettle();
    expect(find.text('Open the order'), findsOneWidget);
    await t.tap(find.byKey(const Key('mind-no')));
    await t.pumpAndSettle();
    final api = await _show(t, _snag(<String, Object?>{'stands': 'way', 'needs': <Object?>[_need('item:3', 'Trim', 'way', more: <String, Object?>{...way, 'alone': true})]}));
    await t.tap(find.byKey(const Key('snag-mind-3')));
    await t.pumpAndSettle();
    await t.tap(find.byKey(const Key('mind-yes')));
    await t.pump();
    expect(api.sent.single.$1, 'purchase_order.cancel');
    expect(api.sent.single.$2['orderId'], 9);
  });

  testWidgets('what was put right stays on the job, and so does every order', (t) async {
    final fixed = parseFixed(<Object?>[<String, Object?>{'id': 31, 'note': 'Loose strip', 'open': false, 'fixedOn': '2027-01-01', 'fixer': 'Sipho', 'costMinor': 2500, 'used': <Object?>[<String, Object?>{'name': 'Trim', 'unit': 'each', 'quantityMilli': 1000}], 'local': <Object?>['Brass screws']}, <String, Object?>{'id': 32, 'note': 'Open one', 'open': true}]);
    final orders = parseJobOrders(<Object?>[<String, Object?>{'id': 9, 'number': 41, 'supplier': 'Midland Supplies', 'stands': 'way', 'expectedOn': '2027-01-05', 'snag': 'Loose strip'}]), opened = <int>[];
    await t.pumpWidget(MaterialApp(theme: officeTheme(), home: Scaffold(body: Column(children: [FixedSnags(snags: fixed), JobOrders(orders: orders, onOpen: opened.add)]))));
    expect(fixed.length, 1);
    expect(t.widget<Text>(find.byKey(const Key('fixed-words-31'))).data, 'Put right on 1 Jan 2027 by Sipho\nTrim, 1\nBrass screws, bought locally');
    expect(t.widget<Text>(find.byKey(const Key('job-order-words-9'))).data, 'On the way, due 5 Jan 2027. For the snag: Loose strip');
    await t.tap(find.byKey(const Key('job-order-9')));
    expect(opened, <int>[9]);
  });
}
