// Figure: a serif number at size with a caption. When there is proof behind it, tapping the figure opens it.
import 'package:flutter/material.dart';

import '../../accessibility.dart';
import '../office_theme.dart';

class Figure extends StatelessWidget {
  const Figure({super.key, required this.value, required this.caption, this.onProof, this.size = 30});
  final String value;
  final String caption;
  final VoidCallback? onProof;
  final double size;

  @override
  Widget build(BuildContext context) {
    final body = Column(crossAxisAlignment: CrossAxisAlignment.start, mainAxisSize: MainAxisSize.min, children: [
      Text(value, style: officeFigure(size: size)),
      const SizedBox(height: 2),
      Text(caption, style: const TextStyle(fontSize: 13, color: OfficeColors.quiet)),
    ]);
    if (onProof == null) return Semantics(label: '$caption, $value', excludeSemantics: true, child: body);
    return A11yButton(
      label: '$caption, $value. Show where this comes from',
      onTap: onProof,
      child: InkWell(onTap: onProof, borderRadius: BorderRadius.circular(8), child: Padding(padding: const EdgeInsets.symmetric(vertical: 4), child: body)),
    );
  }
}
