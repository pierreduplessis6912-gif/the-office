// Everything: the front door to the rooms. Home stays the orb and five embers; each room lives behind this one page, so a new room never lands on Home.
import 'package:flutter/material.dart';

import '../office_theme.dart';
import '../page_scope.dart';
import 'crumb.dart';
import 'room_row.dart';

class RoomEntry {
  const RoomEntry(this.label, this.onTap, {this.note});
  final String label;
  final String? note;
  final VoidCallback onTap;
}

class RoomsPage extends StatelessWidget {
  const RoomsPage({super.key, required this.rooms, this.embedded = false, this.onFind});

  /// Opens Find: one box for anything that was recorded, above the rooms.
  final VoidCallback? onFind;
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
      if (onFind != null)
        Padding(
          padding: const EdgeInsets.only(bottom: 10),
          child: Semantics(
            button: true,
            label: 'Find anything: a name, a number or an amount',
            excludeSemantics: true,
            child: InkWell(
              key: const Key('rooms-find'),
              onTap: onFind,
              borderRadius: BorderRadius.circular(14),
              child: Container(
                constraints: const BoxConstraints(minHeight: 52),
                padding: const EdgeInsets.symmetric(horizontal: 14),
                decoration: BoxDecoration(border: Border.all(color: OfficeColors.line), borderRadius: BorderRadius.circular(14)),
                child: const Row(children: [Icon(Icons.search, color: OfficeColors.quiet), SizedBox(width: 10), Expanded(child: Text('Find a name, a number or an amount', style: TextStyle(fontSize: 16, color: OfficeColors.quiet)))]),
              ),
            ),
          ),
        ),
      for (final r in rooms) RoomRow(label: r.label, value: r.note, onTap: r.onTap),
    ];
    if (embedded) return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: body);
    return PageTag.room('everything', label: 'everything', child: Scaffold(backgroundColor: OfficeColors.daylight, body: SafeArea(child: ListView(padding: const EdgeInsets.fromLTRB(20, 12, 20, 88), children: body))));
  }
}
