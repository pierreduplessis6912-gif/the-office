import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:the_office/core/office_theme.dart';
import 'package:the_office/features/gallery/gallery_drills.dart';

Widget host({bool reduced = false}) => MaterialApp(
      theme: officeTheme(),
      builder: (c, w) => MediaQuery(data: MediaQuery.of(c).copyWith(disableAnimations: reduced), child: w!),
      home: const Scaffold(body: SingleChildScrollView(child: DrillSamples())),
    );

// A closing route's clock starts on the frame after the pop, and it is taken out of the tree on the frame after it finishes.
Future<void> closed(WidgetTester t) async {
  await t.pump();
  await t.pump(const Duration(milliseconds: 900));
  await t.pump();
}

void main() {
  void phone(WidgetTester t) {
    t.view.physicalSize = const Size(1080, 2400);
    t.view.devicePixelRatio = 3;
    addTearDown(t.view.reset);
  }

  testWidgets('a button opens the invoice card, which unfolds and reads as a sheet', (t) async {
    phone(t);
    await t.pumpWidget(host());
    await t.tap(find.text('An invoice'));
    await t.pump();
    await t.pump(const Duration(milliseconds: 900));
    expect(find.textContaining('has not been paid'), findsOneWidget);
    expect(find.text('R 9 100,00'), findsOneWidget);
    expect(find.text('Send a gentle reminder  →'), findsOneWidget);
    expect(t.takeException(), isNull);
  });

  testWidgets('swiping down, or tapping outside, puts the card away', (t) async {
    phone(t);
    await t.pumpWidget(host());
    await t.tap(find.text('A customer'));
    await t.pump();
    await t.pump(const Duration(milliseconds: 900));
    expect(find.textContaining('usually pays'), findsOneWidget);
    await t.fling(find.textContaining('usually pays'), const Offset(0, 500), 1500);
    await closed(t);
    expect(find.textContaining('usually pays'), findsNothing);
    await t.tap(find.text('Where a figure comes from'));
    await t.pump();
    await t.pump(const Duration(milliseconds: 900));
    expect(find.textContaining('three invoices'), findsOneWidget);
    await t.tapAt(const Offset(20, 60));
    await closed(t);
    expect(find.textContaining('three invoices'), findsNothing);
  });

  testWidgets('with reduced motion the card is simply there', (t) async {
    phone(t);
    await t.pumpWidget(host(reduced: true));
    await t.tap(find.text('An invoice'));
    await t.pump();
    await t.pump(const Duration(milliseconds: 50));
    expect(find.textContaining('has not been paid'), findsOneWidget);
  });

  testWidgets('the orb answer says its sentence and its proof opens the invoice', (t) async {
    phone(t);
    await t.pumpWidget(host());
    await t.pump(const Duration(milliseconds: 500));
    expect(find.text('Has Mokoena paid invoice 17?'), findsOneWidget);
    expect(find.textContaining('Not yet.'), findsOneWidget);
    await t.tap(find.textContaining('From invoice 17'));
    await t.pump();
    await t.pump(const Duration(milliseconds: 900));
    expect(find.textContaining('has not been paid'), findsOneWidget);
  });
}
