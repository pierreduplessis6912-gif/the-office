import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:the_office/core/office_theme.dart';
import 'package:the_office/data/reminder_offer.dart';
import 'package:the_office/engine/assistant_model.dart';
import 'package:the_office/core/ui/items_page.dart';

const offer = ReminderOffer(text: 'Chase Mokoena about the invoice', aboutKind: 'document', aboutId: 7, dueOn: '2026-12-19', dueTime: '09:00');
const entry = AttentionEntry(kind: 'invoice_late', title: 'Mokoena still owes R1 150.00', detail: 'No due date was recorded.', amountMinor: 115000, offer: offer);
const plain = AttentionEntry(kind: 'stock_low', title: 'Oak is below its reorder level', detail: '');

Widget host(Future<bool> Function(ReminderOffer)? onRemind, List<AttentionEntry> items) =>
    MaterialApp(theme: officeTheme(), home: ItemsPage(name: 'Money', items: items, onEverything: () {}, onRemind: onRemind));

void main() {
  test('the engine\'s offer is read from the attention answer, and becomes the reminder to add', () {
    final r = parseAttention(200, <String, Object?>{
      'status': 'ok',
      'result': <String, Object?>{
        'items': <Object?>[
          <String, Object?>{'kind': 'invoice_late', 'title': 'Mokoena still owes R1 150.00', 'detail': 'x', 'suggestion': <String, Object?>{'text': 'Chase Mokoena about the invoice', 'about': <String, Object?>{'kind': 'document', 'id': 7}, 'dueOn': '2026-12-19', 'dueTime': '09:00'}},
          <String, Object?>{'kind': 'stock_low', 'title': 'Oak is low', 'detail': ''},
        ],
        'count': 2,
      },
    });
    expect(r!.items[0].offer!.item, <String, Object?>{'text': 'Chase Mokoena about the invoice', 'dueOn': '2026-12-19', 'dueTime': '09:00', 'about': <String, Object?>{'kind': 'document', 'id': 7}});
    expect(r.items[1].offer, isNull);
  });

  testWidgets('an offered reminder is a tap, and says so once it is set; an item with no offer has none', (t) async {
    final asked = <String>[];
    await t.pumpWidget(host((o) async { asked.add(o.text); return true; }, const [entry, plain]));
    await t.pump();
    await t.pump(const Duration(milliseconds: 900));
    expect(find.textContaining('Remind me tomorrow at 09:00'), findsOneWidget);
    await t.tap(find.textContaining('Remind me tomorrow at 09:00'));
    await t.pump();
    await t.pump(const Duration(milliseconds: 100));
    expect(asked, ['Chase Mokoena about the invoice']);
    expect(find.byKey(const Key('reminder-set')), findsOneWidget);
    expect(find.textContaining('Remind me tomorrow'), findsNothing);
  });

  testWidgets('where reminders are not available no button is shown, and a failed add says nothing changed', (t) async {
    await t.pumpWidget(host(null, const [entry]));
    await t.pump();
    expect(find.textContaining('Remind me'), findsNothing);
    await t.pumpWidget(host((o) async => false, const [entry]));
    await t.pump();
    await t.tap(find.textContaining('Remind me tomorrow at 09:00'));
    await t.pump();
    await t.pump(const Duration(milliseconds: 100));
    expect(find.byKey(const Key('remind-problem')), findsOneWidget);
    expect(find.textContaining('Remind me tomorrow at 09:00'), findsOneWidget);
  });

  test('the record an item is about is read from the attention answer', () {
    final r = parseAttention(200, <String, Object?>{
      'status': 'ok',
      'result': <String, Object?>{
        'items': <Object?>[
          <String, Object?>{'kind': 'job_overdue', 'title': 'Mokoena: gate is overdue', 'detail': '', 'ref': <String, Object?>{'kind': 'job', 'id': 9}},
          <String, Object?>{'kind': 'stock_low', 'title': 'Oak is low', 'detail': ''},
        ],
        'count': 2,
      },
    });
    expect(r!.items[0].refKind, 'job');
    expect(r.items[0].refId, 9);
    expect(r.items[1].refKind, isNull);
  });

  testWidgets('an item about a record offers to open it; others, and a page with nowhere to go, do not', (t) async {
    t.view.physicalSize = const Size(1080, 2400);
    t.view.devicePixelRatio = 3;
    addTearDown(t.view.reset);
    const bill = AttentionEntry(kind: 'bill_overdue', title: 'Cape Timber bill is overdue', detail: '', refKind: 'document', refId: 4);
    const job = AttentionEntry(kind: 'job_overdue', title: 'Gate is overdue', detail: '', refKind: 'job', refId: 9);
    final opened = <int>[];
    await t.pumpWidget(MaterialApp(theme: officeTheme(), home: ItemsPage(name: 'Jobs', items: const [bill, job, plain], onEverything: () {}, onOpen: (i) => opened.add(i.refId!))));
    await t.pump();
    await t.pump(const Duration(milliseconds: 900));
    expect(find.textContaining('Open the bill'), findsOneWidget);
    expect(find.textContaining('Open the job'), findsOneWidget);
    await t.tap(find.textContaining('Open the job'));
    expect(opened, <int>[9]);
    await t.pumpWidget(MaterialApp(theme: officeTheme(), home: ItemsPage(name: 'Jobs', items: const [bill], onEverything: () {})));
    await t.pump();
    expect(find.textContaining('Open the bill'), findsNothing);
  });
}
