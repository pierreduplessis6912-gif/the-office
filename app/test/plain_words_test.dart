// The one way the app writes days, moments and units, and the day field of every form (docs/decisions/screens.md).
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:the_office/core/plain_words.dart';
import 'package:the_office/core/ui/day_field.dart';
import 'package:the_office/core/ui/record_facts.dart';
import 'package:the_office/slice_model.dart';

void main() {
  test('days and square metres in a sentence are written for a person; numbers that only look like days are left alone', () {
    expect(plain('Bill INV-2026/00418 was due 2026-12-15, 10 days ago.'), 'Bill INV-2026/00418 was due 15 Dec 2026, 10 days ago.');
    expect(plain('Oak · 22 m2 × R385.00'), 'Oak · 22 m² × R385.00');
    expect(plain('Model 5 m25 and BM2'), 'Model 5 m25 and BM2');
    expect(plain('Ref 12-2026-12-15-9'), 'Ref 12-2026-12-15-9');
    expect(dayWords('soon'), 'soon');
  });

  test('a moment is on the phone\'s own clock', () {
    final local = DateTime.utc(2026, 12, 25, 17, 50).toLocal();
    expect(momentWords('2026-12-25T17:50:37.905Z'), endsWith('${'${local.hour}'.padLeft(2, '0')}:50'));
  });

  test('one name when the same person asked and approved', () {
    expect(byWords('a@x.example', 'a@x.example'), 'by a@x.example');
    expect(byWords('a@x.example', 'b@x.example'), 'asked by a@x.example, approved by b@x.example');
    expect(eventWords('credit_note.issued'), 'Credit note made');
    expect(eventWords('stock.moved_on'), 'Stock moved on');
  });

  testWidgets('bookkeeping is one tap away, never left out', (t) async {
    await t.pumpWidget(const MaterialApp(
      home: Scaffold(
        body: RecordFacts(fields: <SliceField>[
          SliceField(key: 'grossMinor', label: 'Total', display: 'R115.00', derivedBy: null),
          SliceField(key: 'capital', label: 'Capital', display: 'false', derivedBy: null),
          SliceField(key: 'particularsComplete', label: 'Tax particulars complete', display: 'false', derivedBy: null),
        ]),
      ),
    ));
    expect(find.text('Total'), findsOneWidget);
    expect(find.text('Tax particulars complete'), findsOneWidget, reason: 'something missing is said at once');
    expect(find.text('Capital'), findsNothing);
    await t.tap(find.text('More details'));
    await t.pumpAndSettle();
    expect(find.text('Capital'), findsOneWidget);
  });

  testWidgets('a day is chosen on the calendar, read in words, and can be taken away when it may be left out', (t) async {
    final c = TextEditingController(text: '2026-12-25');
    await t.pumpWidget(MaterialApp(home: Scaffold(body: DayField(controller: c, label: 'Valid until', optional: true))));
    expect(find.text('25 Dec 2026'), findsOneWidget);
    await t.tap(find.text('25 Dec 2026'));
    await t.pumpAndSettle();
    await t.tap(find.text('28'));
    await t.tap(find.text('OK'));
    await t.pumpAndSettle();
    expect(c.text, '2026-12-28');
    await t.tap(find.byTooltip('No day'));
    await t.pump();
    expect(c.text, isEmpty);
    expect(find.byTooltip('No day'), findsNothing);
  });
}
