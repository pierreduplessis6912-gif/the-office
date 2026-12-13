// The demo app's invoice page with the small orb: the recorded margin answer (lib/data/demo_margin_fixture.dart) is offered as a question and drawn with both views and the double-count warning. Proves the pieces fit end to end on the real invoice page, with the real parser.
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:the_office/data/demo_margin_fixture.dart';
import 'package:the_office/engine/engine_api.dart';
import 'package:the_office/engine/engine_fixtures.dart';
import 'package:the_office/engine/record_page.dart';
import 'package:the_office/features/orb/orb_overlay.dart';

void main() {
  testWidgets('on the invoice page the orb offers the margin question and shows the recorded answer', (tester) async {
    final api = FixtureEngineApi(engineResponsesFrom(<String, String>{...engineFixtureJson, ...demoMarginFixtures}));
    await tester.pumpWidget(MaterialApp(builder: (context, child) => OrbOverlay(child: child ?? const SizedBox.shrink()), home: RecordPage(api: api, kind: 'document', id: 1)));
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('orb-button')));
    await tester.pump();
    expect(find.text('Asking about Invoice #1'), findsOneWidget);
    await tester.tap(find.byKey(const Key('orb-q-margin')));
    await tester.pumpAndSettle();
    expect(find.textContaining('Margin 6%'), findsOneWidget, reason: 'with labour first');
    await tester.ensureVisible(find.byKey(const Key('orb-view-1')));
    await tester.tap(find.byKey(const Key('orb-view-1')));
    await tester.pump();
    expect(find.textContaining('Margin 54%'), findsOneWidget);
    expect(find.textContaining('counted twice', skipOffstage: false), findsOneWidget);
  });
}
