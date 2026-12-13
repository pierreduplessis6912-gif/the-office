// The small orb (lib/features/orb/orb_overlay.dart) and the page tags (lib/core/page_scope.dart). Pinned: no orb on a page with no tag; a tagged page shows the orb; tapping it names the page it is about and says it is not connected yet; going back removes it; stacked pages scope to the one on top; a tag with no host above it does nothing.
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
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
}
