// Rooms: the front door to the rooms, opened from the bar. The rooms he works in are tiles, each with its sign, what is in it and how much there waits for him (drawn 2026-12-31); what is only now and then needed is a short row under them. A new room never lands on Today.
import 'package:flutter/material.dart';

import '../office_theme.dart';
import '../page_scope.dart';

class RoomEntry {
  const RoomEntry(this.label, this.onTap, {this.note, this.icon, this.waits = 0});
  final String label;
  final String? note;
  final VoidCallback onTap;

  /// A room with a sign is a tile; without one it stands in the row under them.
  final IconData? icon;

  /// How much in it waits for the person.
  final int waits;
}

class RoomsPage extends StatelessWidget {
  const RoomsPage({super.key, required this.rooms, this.embedded = false, this.onFind});

  /// Opens Find: one box for anything that was recorded, above the rooms.
  final VoidCallback? onFind;
  final List<RoomEntry> rooms;

  /// True when shown inside another page (the gallery): no page chrome.
  final bool embedded;

  @override
  Widget build(BuildContext context) {
    final tiles = rooms.where((r) => r.icon != null).toList(), rest = rooms.where((r) => r.icon == null).toList();
    // with very large letters one tile takes the whole width, so no word is cut
    final across = MediaQuery.textScalerOf(context).scale(16) > 24 ? 1 : 2;
    final body = <Widget>[
      if (!embedded) Padding(padding: const EdgeInsets.fromLTRB(2, 18, 2, 18), child: Semantics(header: true, child: Text('Rooms', style: officeFigure(size: 33)))),
      if (onFind != null) Padding(padding: const EdgeInsets.only(bottom: 18), child: _find()),
      for (var i = 0; i < tiles.length; i += across)
        Padding(
          padding: const EdgeInsets.only(bottom: 11),
          child: IntrinsicHeight(
            child: Row(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              for (var k = i; k < i + across; k++) ...[
                if (k > i) const SizedBox(width: 11),
                Expanded(child: k < tiles.length ? _Tile(tiles[k]) : const SizedBox()),
              ],
            ]),
          ),
        ),
      if (rest.isNotEmpty) ...[
        const SizedBox(height: 7),
        Wrap(spacing: 8, runSpacing: 8, children: [
          for (final r in rest)
            Semantics(
              button: true,
              label: r.waits > 0 ? '${r.label}, ${r.waits}' : r.label,
              excludeSemantics: true,
              child: Material(
                color: OfficeColors.chosen,
                borderRadius: BorderRadius.circular(24),
                child: InkWell(
                  onTap: r.onTap,
                  borderRadius: BorderRadius.circular(24),
                  child: Container(
                    constraints: const BoxConstraints(minHeight: 48),
                    padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 10),
                    child: Row(mainAxisSize: MainAxisSize.min, children: [
                      Flexible(child: Text(r.label, style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w600))),
                      if (r.waits > 0) ...[const SizedBox(width: 8), _Count(r.waits)],
                    ]),
                  ),
                ),
              ),
            ),
        ]),
      ],
    ];
    if (embedded) return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: body);
    return PageTag.room('everything', label: 'everything', child: Scaffold(backgroundColor: OfficeColors.daylight, body: SafeArea(child: ListView(padding: const EdgeInsets.fromLTRB(20, 12, 20, 96), children: body))));
  }

  Widget _find() => Semantics(
        button: true,
        label: 'Find anything: a name, a number or an amount',
        excludeSemantics: true,
        child: Material(
          color: OfficeColors.paper,
          shape: const StadiumBorder(side: BorderSide(color: OfficeColors.line)),
          child: InkWell(
            key: const Key('rooms-find'),
            onTap: onFind,
            customBorder: const StadiumBorder(),
            child: Container(
              constraints: const BoxConstraints(minHeight: 54),
              padding: const EdgeInsets.symmetric(horizontal: 18, vertical: 8),
              child: const Row(children: [Icon(Icons.search, color: OfficeColors.quiet), SizedBox(width: 11), Expanded(child: Text('A name, a number or an amount', style: TextStyle(fontSize: 16, color: OfficeColors.quiet)))]),
            ),
          ),
        ),
      );
}

class _Tile extends StatelessWidget {
  const _Tile(this.room);
  final RoomEntry room;

  @override
  Widget build(BuildContext context) => Semantics(
        button: true,
        label: <String>[room.label, if (room.waits > 0) '${room.waits} waiting', if (room.note != null) room.note!].join(', '),
        excludeSemantics: true,
        child: Material(
          color: OfficeColors.paper,
          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(22), side: const BorderSide(color: OfficeColors.line)),
          clipBehavior: Clip.antiAlias,
          child: InkWell(
            onTap: room.onTap,
            child: Container(
              constraints: const BoxConstraints(minHeight: 112),
              padding: const EdgeInsets.fromLTRB(15, 15, 15, 13),
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, mainAxisAlignment: MainAxisAlignment.spaceBetween, children: [
                Row(mainAxisAlignment: MainAxisAlignment.spaceBetween, children: [Icon(room.icon, size: 26, color: OfficeColors.ink), if (room.waits > 0) _Count(room.waits) else const SizedBox(height: 28)]),
                const SizedBox(height: 14),
                Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text(room.label, style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w600, height: 1.25)),
                  if (room.note != null) Text(room.note!, maxLines: 3, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 14, height: 1.3, color: OfficeColors.quiet)),
                ]),
              ]),
            ),
          ),
        ),
      );
}

class _Count extends StatelessWidget {
  const _Count(this.n);
  final int n;

  @override
  Widget build(BuildContext context) => Container(
        constraints: const BoxConstraints(minWidth: 28, minHeight: 28),
        padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
        decoration: BoxDecoration(color: OfficeColors.careLight, borderRadius: BorderRadius.circular(14)),
        child: Text('$n', textAlign: TextAlign.center, style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w600, color: OfficeColors.care)),
      );
}
