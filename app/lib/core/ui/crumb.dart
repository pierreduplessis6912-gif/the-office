// Crumb: the path back, in place of a back arrow. The last part is where you are; every earlier part is a tap that goes back to it.
import 'package:flutter/material.dart';

import '../../accessibility.dart';
import '../office_theme.dart';

class Crumb extends StatelessWidget {
  const Crumb({super.key, required this.path, required this.onBack});
  final List<String> path;

  /// Called with the index of the part tapped (0 is the first).
  final void Function(int index) onBack;

  @override
  Widget build(BuildContext context) {
    final parts = <Widget>[];
    for (var i = 0; i < path.length; i++) {
      final here = i == path.length - 1;
      if (i > 0) parts.add(const Padding(padding: EdgeInsets.symmetric(horizontal: 2), child: Text('›', style: TextStyle(color: OfficeColors.quiet))));
      final text = Text(path[i], style: TextStyle(fontSize: 14, fontWeight: here ? FontWeight.w600 : FontWeight.w400, color: here ? OfficeColors.ink : OfficeColors.quiet));
      parts.add(here
          ? Semantics(label: 'You are in ${path[i]}', excludeSemantics: true, child: text)
          : A11yButton(
              label: 'Back to ${path[i]}',
              onTap: () => onBack(i),
              child: InkWell(onTap: () => onBack(i), child: ConstrainedBox(constraints: const BoxConstraints(minHeight: 48, minWidth: 32), child: Center(child: text))),
            ));
    }
    return Wrap(crossAxisAlignment: WrapCrossAlignment.center, children: parts);
  }
}
