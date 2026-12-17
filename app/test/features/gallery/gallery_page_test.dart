import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:the_office/core/office_theme.dart';
import 'package:the_office/features/gallery/gallery_page.dart';

void main() {
  testWidgets('the gallery shows every part, without overflow, and taps reach the note', (t) async {
    t.view.physicalSize = const Size(1080, 2400);
    t.view.devicePixelRatio = 3;
    addTearDown(t.view.reset);
    await t.pumpWidget(MaterialApp(theme: officeTheme(), home: const GalleryPage()));
    for (final title in ['Drill-downs and an orb answer', 'Reminders', 'Calendar', 'Orb', 'Embers', 'Figure and proof line', 'Crumb', 'Room rows', 'Chips', 'Sliders', 'Cost bar', 'Date ranker', 'Pivot table', 'Charts', 'Connection web']) {
      await t.scrollUntilVisible(find.text(title), 400, scrollable: find.byType(Scrollable).first);
      expect(find.text(title), findsWidgets);
    }
    expect(t.takeException(), isNull);
    await t.scrollUntilVisible(find.text('Floor job'), 300, scrollable: find.byType(Scrollable).first);
    await t.ensureVisible(find.text('Floor job'));
    await t.pump();
    await t.tap(find.text('Floor job'));
    await t.pump();
    await t.scrollUntilVisible(find.byKey(const Key('gallery-note')), -600, scrollable: find.byType(Scrollable).first, maxScrolls: 200);
    await t.ensureVisible(find.byKey(const Key('gallery-note')));
    await t.pump();
    expect(find.text('Web: j'), findsOneWidget);
  });

  testWidgets('the reduced-motion switch stops the orbs', (t) async {
    await t.pumpWidget(MaterialApp(theme: officeTheme(), home: const GalleryPage()));
    await t.pump(const Duration(milliseconds: 300));
    expect(t.hasRunningAnimations, isTrue);
    await t.tap(find.byType(Switch));
    await t.pump();
    await t.pump(const Duration(seconds: 1));
    expect(t.hasRunningAnimations, isFalse);
  });
}
