// RoomRow: the one list-row style: a label, a value, a chevron. Long labels wrap; long values shrink to fit on one line.
import 'package:flutter/material.dart';

import '../../accessibility.dart';
import '../office_theme.dart';

class RoomRow extends StatelessWidget {
  const RoomRow({super.key, required this.label, this.value, this.note, this.onTap});

  /// A few words about it, under the label; a [value] is a figure and stands on the right.
  final String? note;
  final String label;
  final String? value;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    final row = LayoutBuilder(builder: (context, room) => Row(children: [
      Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text(label, style: const TextStyle(fontSize: 16, color: OfficeColors.ink)),
        if (note != null) Padding(padding: const EdgeInsets.only(top: 2), child: Text(note!, style: const TextStyle(fontSize: 13, color: OfficeColors.quiet))),
      ])),
      if (value != null) ConstrainedBox(constraints: BoxConstraints(maxWidth: room.maxWidth * 0.55), child: Padding(padding: const EdgeInsets.only(left: 12), child: Text(value!, textAlign: TextAlign.right, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 15, color: OfficeColors.quiet)))),
      if (onTap != null) const Padding(padding: EdgeInsets.only(left: 4), child: Icon(Icons.chevron_right, color: OfficeColors.quiet)),
    ]));
    final box = Container(
      constraints: const BoxConstraints(minHeight: 56),
      padding: const EdgeInsets.symmetric(vertical: 10),
      decoration: const BoxDecoration(border: Border(bottom: BorderSide(color: OfficeColors.line))),
      child: row,
    );
    final said = <String>[label, if (value != null) value!, if (note != null) note!].join(', ');
    if (onTap == null) return Semantics(label: said, excludeSemantics: true, child: box);
    return A11yButton(label: said, onTap: onTap, child: InkWell(onTap: onTap, child: box));
  }
}
