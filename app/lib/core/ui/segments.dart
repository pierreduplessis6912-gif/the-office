// Two to four lists beside each other, one of them shown: one bar with the chosen one raised (the drawings of 2026-12-31).
import 'package:flutter/material.dart';

import '../office_theme.dart';

class Segments extends StatelessWidget {
  const Segments({super.key, required this.names, required this.at, required this.onPick, this.keys = 'segment'});
  final List<String> names;
  final int at;
  final ValueChanged<int> onPick;

  /// What each one's key starts with.
  final String keys;

  static TextStyle _style(bool on) => TextStyle(fontSize: 15, height: 1.15, fontWeight: FontWeight.w600, color: on ? OfficeColors.ink : OfficeColors.quiet);

  @override
  Widget build(BuildContext context) => Container(
        padding: const EdgeInsets.all(4),
        decoration: BoxDecoration(color: OfficeColors.chosen, borderRadius: BorderRadius.circular(26)),
        child: Row(children: [
          for (final (i, n) in names.indexed)
            Expanded(
              child: Semantics(
                button: true,
                selected: i == at,
                label: n,
                excludeSemantics: true,
                child: GestureDetector(
                  key: Key('$keys-$i'),
                  behavior: HitTestBehavior.opaque,
                  onTap: () => onPick(i),
                  child: Container(
                    constraints: const BoxConstraints(minHeight: 48),
                    alignment: Alignment.center,
                    padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 6),
                    decoration: i == at ? BoxDecoration(color: OfficeColors.paper, borderRadius: BorderRadius.circular(22), boxShadow: const <BoxShadow>[BoxShadow(color: Color(0x1F3C2814), blurRadius: 4, offset: Offset(0, 1))]) : null,
                    child: n.contains(' ') ? Text(n, textAlign: TextAlign.center, style: _style(i == at)) : FittedBox(fit: BoxFit.scaleDown, child: Text(n, maxLines: 1, style: _style(i == at))),
                  ),
                ),
              ),
            ),
        ]),
      );
}
