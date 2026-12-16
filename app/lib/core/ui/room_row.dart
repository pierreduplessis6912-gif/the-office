// RoomRow: the one list-row style: a label, a value, a chevron. Long labels wrap; long values shrink to fit on one line.
import 'package:flutter/material.dart';

import '../../accessibility.dart';
import '../office_theme.dart';

class RoomRow extends StatelessWidget {
  const RoomRow({super.key, required this.label, this.value, this.onTap});
  final String label;
  final String? value;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    final row = Row(children: [
      Expanded(child: Text(label, style: const TextStyle(fontSize: 16, color: OfficeColors.ink))),
      if (value != null) Flexible(child: Padding(padding: const EdgeInsets.only(left: 12), child: Text(value!, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 15, color: OfficeColors.quiet)))),
      if (onTap != null) const Padding(padding: EdgeInsets.only(left: 4), child: Icon(Icons.chevron_right, color: OfficeColors.quiet)),
    ]);
    final box = Container(
      constraints: const BoxConstraints(minHeight: 56),
      padding: const EdgeInsets.symmetric(vertical: 10),
      decoration: const BoxDecoration(border: Border(bottom: BorderSide(color: OfficeColors.line))),
      child: row,
    );
    final said = value == null ? label : '$label, $value';
    if (onTap == null) return Semantics(label: said, excludeSemantics: true, child: box);
    return A11yButton(label: said, onTap: onTap, child: InkWell(onTap: onTap, child: box));
  }
}
