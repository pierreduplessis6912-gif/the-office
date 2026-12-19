// Everything as the front door to the rooms (lib/core/ui/rooms_page.dart), and Home kept to the orb, the five embers, a keyboard icon and Everything. Pinned: each room is a row that opens its room; Home carries no room links; the calendar is reached from To do.
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:the_office/core/office_theme.dart';
import 'package:the_office/core/ui/rooms_page.dart';
import 'package:the_office/features/orb_loop/embers.dart';
import 'package:the_office/features/orb_loop/home_view.dart';

void main() {
  testWidgets('each room is a row that opens its room', (t) async {
    var opened = '';
    await t.pumpWidget(MaterialApp(theme: officeTheme(), home: RoomsPage(rooms: [RoomEntry('Stock', () => opened = 'stock', note: 'Levels'), RoomEntry('Calendar', () => opened = 'calendar')])));
    await t.pump();
    expect(find.text('Levels'), findsOneWidget);
    await t.tap(find.text('Calendar'));
    expect(opened, 'calendar');
    await t.tap(find.text('Stock'));
    expect(opened, 'stock');
  });

  testWidgets('Home carries no room links, only a keyboard icon and Everything', (t) async {
    var everything = 0;
    await t.pumpWidget(MaterialApp(theme: officeTheme(), home: Scaffold(body: HomeView(embers: const <EmberCount>[], canSpeak: true, onOrb: () {}, onEmber: (_) {}, onEverything: () => everything++, onType: (_) {}))));
    await t.pump();
    for (final word in const ['Calendar', 'Stock', 'Count', 'Type instead']) {
      expect(find.text(word), findsNothing);
    }
    expect(find.byTooltip('Type instead'), findsOneWidget);
    await t.tap(find.text('Everything  →'));
    expect(everything, 1);
  });
}
