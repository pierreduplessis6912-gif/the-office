// When the office may speak unasked (lib/core/unprompted.dart, lib/features/orb/orb_overlay.dart): rare (a daily cap and a gap), never while input is open, a kind dismissed twice stops until asked, switched off means silent, and an ember is a brightening plus one line with its evidence, never a dialog.
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:the_office/core/page_scope.dart';
import 'package:the_office/core/unprompted.dart';
import 'package:the_office/features/orb/orb_overlay.dart';

const Ember _e = Ember(kind: 'morning_note', evidence: 'Pine rose 12% since March.');
final DateTime _t = DateTime(2026, 12, 15, 8);

void main() {
  test('allowed once, then not within the gap, then once more later, then not past the daily cap', () {
    final g = UnpromptedGate();
    expect(g.allow(_e, _t, inputOpen: false), isTrue);
    g.shown(_t);
    expect(g.allow(_e, _t.add(const Duration(hours: 1)), inputOpen: false), isFalse);
    expect(g.allow(_e, _t.add(const Duration(hours: 5)), inputOpen: false), isTrue);
    g.shown(_t.add(const Duration(hours: 5)));
    expect(g.allow(_e, _t.add(const Duration(hours: 10)), inputOpen: false), isFalse);
    expect(g.allow(_e, _t.add(const Duration(days: 1)), inputOpen: false), isTrue);
  });

  test('never while input is open, never with no evidence, never when switched off', () {
    final g = UnpromptedGate();
    expect(g.allow(_e, _t, inputOpen: true), isFalse);
    expect(g.allow(const Ember(kind: 'x', evidence: '  '), _t, inputOpen: false), isFalse);
    g.switchedOff = true;
    expect(g.allow(_e, _t, inputOpen: false), isFalse);
  });

  test('dismissed twice stops that kind until asked; another kind is unaffected', () {
    final g = UnpromptedGate();
    g.dismissed('morning_note');
    expect(g.allow(_e, _t, inputOpen: false), isTrue);
    g.dismissed('morning_note');
    expect(g.allow(_e, _t, inputOpen: false), isFalse);
    expect(g.allow(const Ember(kind: 'other', evidence: 'x'), _t, inputOpen: false), isTrue);
    g.asked('morning_note');
    expect(g.allow(_e, _t, inputOpen: false), isTrue);
  });

  Widget app(EmberHub hub, {int? about}) => MaterialApp(
        builder: (context, child) => OrbOverlay(hub: hub, clock: () => _t, child: child ?? const SizedBox.shrink()),
        home: PageTag(kind: about == null ? 'room' : 'invoice', id: about, label: about == null ? 'Jobs' : 'Invoice #1', child: const Scaffold(body: TextField(key: Key('field')))),
      );

  testWidgets('an ember brightens the orb and shows one line only when it is tapped; no dialog', (tester) async {
    final hub = EmberHub()..offer(_e);
    await tester.pumpWidget(app(hub));
    await tester.pump();
    expect(find.byKey(const Key('orb-ember')), findsOneWidget);
    expect(find.byType(AlertDialog), findsNothing);
    expect(find.text(_e.evidence), findsNothing);
    await tester.tap(find.byKey(const Key('orb-button')));
    await tester.pump();
    expect(find.byKey(const Key('orb-ember-line')), findsOneWidget);
    expect(find.text(_e.evidence), findsOneWidget);
  });

  testWidgets('never under the name of one customer or paper', (tester) async {
    await tester.pumpWidget(app(EmberHub()..offer(_e), about: 1));
    await tester.pump();
    expect(find.byKey(const Key('orb-ember')), findsNothing);
    await tester.tap(find.byKey(const Key('orb-button')));
    await tester.pump();
    expect(find.byKey(const Key('orb-ember-line')), findsNothing);
  });

  testWidgets('"Not now" twice mutes the kind: no glow the third time', (tester) async {
    final hub = EmberHub(gate: UnpromptedGate(minGap: Duration.zero, maxPerDay: 9))..offer(_e);
    await tester.pumpWidget(app(hub));
    await tester.pump();
    for (var n = 0; n < 2; n++) {
      await tester.tap(find.byKey(const Key('orb-button')));   // open
      await tester.pump();
      await tester.tap(find.byKey(const Key('orb-ember-dismiss')));
      await tester.pump();
      await tester.tap(find.byKey(const Key('orb-button')));   // close
      await tester.pump();
      hub.offer(_e);
      await tester.pump();
    }
    await tester.tap(find.byKey(const Key('orb-button')));
    await tester.pump();
    expect(hub.gate.mutedKind('morning_note'), isTrue);
    expect(find.byKey(const Key('orb-ember')), findsNothing);
    expect(find.byKey(const Key('orb-panel')), findsOneWidget); // the orb still answers when asked
    expect(find.byKey(const Key('orb-ember-line')), findsNothing);
  });

  testWidgets('the orb steps out of the way while the keyboard is up', (tester) async {
    final hub = EmberHub()..offer(_e);
    tester.view.viewInsets = const FakeViewPadding(bottom: 300);
    addTearDown(tester.view.resetViewInsets);
    await tester.pumpWidget(app(hub));
    await tester.pump();
    expect(find.byKey(const Key('orb-button')), findsNothing);
  });
}
