// The demo app's invoice page with the small orb: the recorded margin answer (lib/data/demo_margin_fixture.dart) is offered as a question and drawn with both views and the double-count warning. Proves the pieces fit end to end on the real invoice page, with the real parser.
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:the_office/engine_main.dart';
import 'package:the_office/core/office_theme.dart';

// The demo's first screen has an orb that never stops moving, so pumpAndSettle would never return: pump a few frames instead.
Future<void> _settle(WidgetTester tester) async {
  for (var i = 0; i < 6; i++) {
    await tester.pump(const Duration(milliseconds: 150));
  }
}

void main() {
  testWidgets('on the invoice page the orb offers the margin question and shows the recorded answer', (tester) async {
    demoLight.value = false;
    await tester.pumpWidget(const EngineDemoApp());
    await _settle(tester);
    await tester.tap(find.text('Invoices'));
    await _settle(tester);
    await tester.tap(find.byKey(const Key('invoice-row-1')));
    await _settle(tester);
    await tester.tap(find.byKey(const Key('orb-button')));
    await tester.pump();
    expect(find.text('Asking about Invoice #1'), findsOneWidget);
    await tester.tap(find.byKey(const Key('orb-q-margin')));
    await _settle(tester);
    expect(find.textContaining('Margin 6%'), findsOneWidget, reason: 'with labour first');
    await tester.ensureVisible(find.byKey(const Key('orb-view-1')));
    await tester.tap(find.byKey(const Key('orb-view-1')));
    await tester.pump();
    expect(find.textContaining('Margin 54%'), findsOneWidget);
    expect(find.textContaining('counted twice', skipOffstage: false), findsOneWidget);
    expect(Theme.of(tester.element(find.byKey(const Key('orb-answer')))).scaffoldBackgroundColor, OfficeColors.daylight, reason: 'the invoices tab and what opens from it use the light look');
  });

  testWidgets('a typed sentence on the invoice page reaches the same answer as the tapped question', (tester) async {
    demoLight.value = false;
    await tester.pumpWidget(const EngineDemoApp());
    await _settle(tester);
    await tester.tap(find.text('Invoices'));
    await _settle(tester);
    await tester.tap(find.byKey(const Key('invoice-row-1')));
    await _settle(tester);
    await tester.tap(find.byKey(const Key('orb-button')));
    await tester.pump();
    await tester.enterText(find.byKey(const Key('orb-typed')), 'what is the margin on this one?');
    await tester.tap(find.byKey(const Key('orb-send')));
    await _settle(tester);
    expect(find.textContaining('Margin 6%'), findsOneWidget);
  });
}
