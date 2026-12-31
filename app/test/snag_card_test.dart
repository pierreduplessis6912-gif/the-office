// A snag on its job's page (app/lib/features/stock/snag_card.dart). Pinned: where each thing stands is said in words, and the one button is always for what comes next: order it, it came, choose the day, it is fixed; what is to be got locally can be ticked off by itself.
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:the_office/core/office_theme.dart';
import 'package:the_office/data/snag.dart';
import 'package:the_office/engine/engine_api.dart';
import 'package:the_office/features/stock/order_page.dart';
import 'package:the_office/features/stock/snag_card.dart';

class _Api extends FixtureEngineApi {
  _Api() : super(const <String, EngineResponse>{});
  final List<(String, Map<String, Object?>)> sent = <(String, Map<String, Object?>)>[];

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
    expect(_next(t), 'Order it');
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
}
