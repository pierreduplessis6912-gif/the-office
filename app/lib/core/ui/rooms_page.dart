// Everything: the front door to the rooms. Home stays the orb and five embers; each room (Stock, the Calendar) and the full older list live behind this one page, so a new room never lands on Home.
import 'package:flutter/material.dart';

import '../office_theme.dart';
import 'crumb.dart';
import 'room_row.dart';

class RoomEntry {
  const RoomEntry(this.label, this.onTap, {this.note});
  final String label;
  final String? note;
  final VoidCallback onTap;
}

class RoomsPage extends StatelessWidget {
  const RoomsPage({super.key, required this.rooms, this.embedded = false});
  final List<RoomEntry> rooms;

  /// True when shown inside another page (the gallery): no crumb, no page chrome.
  final bool embedded;

  @override
  Widget build(BuildContext context) {
    final body = <Widget>[
      if (!embedded) ...[
        Crumb(path: const <String>['Home', 'Everything'], onBack: (_) => Navigator.of(context).maybePop()),
        const SizedBox(height: 18),
      ],
      for (final r in rooms) RoomRow(label: r.label, value: r.note, onTap: r.onTap),
    ];
    if (embedded) return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: body);
    return Scaffold(backgroundColor: OfficeColors.daylight, body: SafeArea(child: ListView(padding: const EdgeInsets.fromLTRB(20, 12, 20, 28), children: body)));
  }
}
