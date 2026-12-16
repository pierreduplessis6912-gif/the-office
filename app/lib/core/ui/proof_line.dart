// ProofLine: one plain sentence saying where an answer comes from, with a tap through to the records.
import 'package:flutter/material.dart';

import '../../accessibility.dart';
import '../office_theme.dart';

class ProofLine extends StatelessWidget {
  const ProofLine({super.key, required this.text, this.onOpen});
  final String text;
  final VoidCallback? onOpen;

  @override
  Widget build(BuildContext context) {
    final row = Row(children: [
      Expanded(child: Text(text, style: const TextStyle(fontSize: 13, color: OfficeColors.quiet, height: 1.35))),
      if (onOpen != null) const Padding(padding: EdgeInsets.only(left: 6), child: Icon(Icons.chevron_right, size: 18, color: OfficeColors.quiet)),
    ]);
    if (onOpen == null) return Padding(padding: const EdgeInsets.symmetric(vertical: 6), child: row);
    return A11yButton(
      label: '$text. Open the records',
      onTap: onOpen,
      child: InkWell(onTap: onOpen, child: ConstrainedBox(constraints: const BoxConstraints(minHeight: 48), child: Align(alignment: Alignment.centerLeft, child: row))),
    );
  }
}
