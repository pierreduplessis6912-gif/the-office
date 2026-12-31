// Rooms, the front door to the rooms (lib/core/ui/rooms_page.dart), opened from the bar. Pinned: each room is a row that opens its room.
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:the_office/core/office_theme.dart';
import 'package:the_office/core/ui/rooms_page.dart';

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
}
