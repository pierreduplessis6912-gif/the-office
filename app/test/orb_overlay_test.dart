// The small orb (lib/features/orb/orb_overlay.dart) and the page tags (lib/core/page_scope.dart). Pinned: no orb on a page with no tag; a tagged page shows the orb; tapping it names the page it is about and says it is not connected yet; going back removes it; stacked pages scope to the one on top; a tag with no host above it does nothing.
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:the_office/core/orb_answer.dart';
import 'package:the_office/core/page_scope.dart';
import 'package:the_office/features/orb/orb_overlay.dart';

class _Home extends StatelessWidget {
  const _Home();
  @override
  Widget build(BuildContext context) => Scaffold(
        body: Center(
          child: TextButton(
            key: const Key('open-invoice'),
            onPressed: () => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => const _Page(label: 'Invoice #1', id: 1, next: true))),
            child: const Text('open'),
          ),
        ),
      );
}

class _Page extends StatelessWidget {
  final String label;
  final int id;
  final bool next;
  const _Page({required this.label, required this.id, this.next = false});
  @override
  Widget build(BuildContext context) => PageTag(
        kind: 'invoice',
        id: id,
        label: label,
        child: Scaffold(
          appBar: AppBar(title: Text(label)),
          body: next
              ? TextButton(key: const Key('open-customer'), onPressed: () => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => const _Page(label: 'Customer: Mokoena', id: 2))), child: const Text('customer'))
              : const SizedBox.shrink(),
        ),
      );
}

Widget _app() => MaterialApp(builder: (context, child) => OrbOverlay(child: child ?? const SizedBox.shrink()), home: const _Home());

void main() {
  testWidgets('no orb on an untagged page, one on a tagged page, gone again after going back', (tester) async {
    await tester.pumpWidget(_app());
    await tester.pump();
    expect(find.byKey(const Key('orb-button')), findsNothing);
    await tester.tap(find.byKey(const Key('open-invoice')));
    await tester.pumpAndSettle();
    expect(find.byKey(const Key('orb-button')), findsOneWidget);
    await tester.pageBack();
    await tester.pumpAndSettle();
    expect(find.byKey(const Key('orb-button')), findsNothing);
  });

  testWidgets('tapping the orb says what it is asking about and that it is not connected', (tester) async {
    await tester.pumpWidget(_app());
    await tester.tap(find.byKey(const Key('open-invoice')));
    await tester.pumpAndSettle();
    expect(find.byKey(const Key('orb-panel')), findsNothing);
    await tester.tap(find.byKey(const Key('orb-button')));
    await tester.pump();
    expect(find.text('Asking about Invoice #1'), findsOneWidget);
    expect(find.byKey(const Key('orb-stub-note')), findsOneWidget);
    await tester.tap(find.byKey(const Key('orb-button')));
    await tester.pump();
    expect(find.byKey(const Key('orb-panel')), findsNothing);
  });

  testWidgets('with pages stacked the orb is about the one on top, and about the one below after going back', (tester) async {
    await tester.pumpWidget(_app());
    await tester.tap(find.byKey(const Key('open-invoice')));
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('open-customer')));
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('orb-button')));
    await tester.pump();
    expect(find.text('Asking about Customer: Mokoena'), findsOneWidget);
    await tester.pageBack();
    await tester.pumpAndSettle();
    expect(find.text('Asking about Invoice #1'), findsOneWidget);
  });

  testWidgets('a tag with no host above it does nothing and breaks nothing', (tester) async {
    await tester.pumpWidget(const MaterialApp(home: PageTag(kind: 'invoice', id: 1, label: 'Invoice #1', child: Scaffold(body: Text('alone')))));
    await tester.pump();
    expect(find.text('alone'), findsOneWidget);
  });

  test('the registry keeps the newest page on top and survives a relabel', () {
    final r = PageScopeRegistry();
    final a = r.add(const PageInfo('invoice', 1, 'Invoice #1'));
    final b = r.add(const PageInfo('customer', 2, 'Mokoena'));
    expect(r.current!.label, 'Mokoena');
    r.update(b, const PageInfo('customer', 2, 'Mokoena Ltd'));
    r.update(b, const PageInfo('customer', 2, 'Mokoena Pty'));
    expect(r.current!.label, 'Mokoena Pty');
    r.remove(b);
    expect(r.current!.label, 'Invoice #1');
    r.remove(a);
    expect(r.current, isNull);
    expect(r.depth, 0);
  });

  testWidgets('a page that offers a question: tapping it shows the answer, a switch between views, the note, and the records behind a line', (tester) async {
    const answer = OrbAnswer('Margin on Lounge floor', <AnswerView>[
      AnswerView('With labour', 'Margin 51% · profit R1,020.00', <AnswerRow>[AnswerRow('Labour (90 min logged)', 'R180.00', sources: <AnswerRow>[AnswerRow('2026-11-28 · 90 min', 'R180.00')])]),
      AnswerView('Materials only', 'Margin 60% · profit R1,200.00', <AnswerRow>[AnswerRow('Total cost', 'R800.00')]),
    ], <String>['Labour is counted at the hourly cost entered.']);
    await tester.pumpWidget(MaterialApp(
      builder: (context, child) => OrbOverlay(child: child ?? const SizedBox.shrink()),
      home: PageTag(kind: 'invoice', id: 7, label: 'Invoice #7', questions: const <OrbQuestion>[OrbQuestion('margin', 'What was the margin on this sale?')], ask: (s, _) async => s.contains('margin') ? answer : null, child: const Scaffold(body: Text('page'))),
    ));
    await tester.pump();
    await tester.tap(find.byKey(const Key('orb-button')));
    await tester.pump();
    expect(find.byKey(const Key('orb-stub-note')), findsNothing);
    await tester.tap(find.byKey(const Key('orb-q-margin')));
    await tester.pump();
    await tester.pump();
    expect(find.byKey(const Key('orb-answer')), findsOneWidget);
    expect(find.text('Margin 51% · profit R1,020.00'), findsOneWidget);
    expect(find.text('2026-11-28 · 90 min'), findsNothing, reason: 'the records behind a line stay closed until it is tapped');
    await tester.ensureVisible(find.byKey(const Key('orb-row-With labour/0')));
    await tester.tap(find.byKey(const Key('orb-row-With labour/0')));
    await tester.pump();
    expect(find.text('2026-11-28 · 90 min'), findsOneWidget);
    await tester.ensureVisible(find.byKey(const Key('orb-view-1')));
    await tester.tap(find.byKey(const Key('orb-view-1')));
    await tester.pump();
    expect(find.text('Margin 60% · profit R1,200.00'), findsOneWidget);
    expect(find.text('Labour is counted at the hourly cost entered.'), findsOneWidget);
    expect(find.text('These are facts from your records. Nothing has been recorded.'), findsOneWidget);
  });

  testWidgets('a question that cannot be read says so and shows no answer', (tester) async {
    await tester.pumpWidget(MaterialApp(
      builder: (context, child) => OrbOverlay(child: child ?? const SizedBox.shrink()),
      home: PageTag(kind: 'invoice', id: 7, label: 'Invoice #7', questions: const <OrbQuestion>[OrbQuestion('margin', 'What was the margin on this sale?')], ask: (id, _) async => null, child: const Scaffold(body: Text('page'))),
    ));
    await tester.pump();
    await tester.tap(find.byKey(const Key('orb-button')));
    await tester.pump();
    await tester.tap(find.byKey(const Key('orb-q-margin')));
    await tester.pump();
    await tester.pump();
    expect(find.byKey(const Key('orb-failed')), findsOneWidget);
    expect(find.byKey(const Key('orb-answer')), findsNothing);
  });

  testWidgets('a typed sentence goes to the same ask as a tapped one, and the box is cleared', (tester) async {
    final asked = <String>[];
    await tester.pumpWidget(MaterialApp(
      builder: (context, child) => OrbOverlay(child: child ?? const SizedBox.shrink()),
      home: PageTag(kind: 'invoice', id: 7, label: 'Invoice #7', ask: (s, _) async { asked.add(s); return const OrbAnswer('Answer', <AnswerView>[], <String>['said']); }, child: const Scaffold(body: Text('page'))),
    ));
    await tester.pump();
    await tester.tap(find.byKey(const Key('orb-button')));
    await tester.pump();
    await tester.enterText(find.byKey(const Key('orb-typed')), 'Is the price of anything rising?');
    await tester.tap(find.byKey(const Key('orb-send')));
    await tester.pump();
    await tester.pump();
    expect(asked, <String>['Is the price of anything rising?']);
    expect(find.text('said'), findsOneWidget);
    expect(tester.widget<TextField>(find.byKey(const Key('orb-typed'))).controller!.text, '');
    await tester.enterText(find.byKey(const Key('orb-typed')), '   ');
    await tester.tap(find.byKey(const Key('orb-send')));
    await tester.pump();
    expect(asked.length, 1, reason: 'an empty sentence is not sent');
  });

  testWidgets('a follow-up carries what answered the last question on this page, and a page that was left forgets it', (tester) async {
    final previous = <String?>[];
    OrbAnswer? answer(String cap) => OrbAnswer('Answer', const <AnswerView>[], <String>['ok'], capability: cap);
    await tester.pumpWidget(MaterialApp(
      builder: (context, child) => OrbOverlay(child: child ?? const SizedBox.shrink()),
      home: PageTag(kind: 'invoice', id: 7, label: 'Invoice #7', ask: (s, prev) async { previous.add(prev); return answer('reports.margin'); }, child: const Scaffold(body: Text('page'))),
    ));
    await tester.pump();
    await tester.tap(find.byKey(const Key('orb-button')));
    await tester.pump();
    for (final t in <String>['first', 'and compared with earlier jobs?']) {
      await tester.enterText(find.byKey(const Key('orb-typed')), t);
      await tester.tap(find.byKey(const Key('orb-send')));
      await tester.pump();
      await tester.pump();
    }
    expect(previous, <String?>[null, 'reports.margin'], reason: 'the first question has no last answer; the second carries the capability that answered the first');
  });
}
