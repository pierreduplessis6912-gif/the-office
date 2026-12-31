// PivotTable: a plain table with a header that stays put while the rows scroll, two dropdowns (group by, show), and optional heat shading. The numbers arrive already worked out by the engine; this only lays them out.
import 'package:flutter/material.dart';

import '../office_theme.dart';

class PivotChoice {
  const PivotChoice({required this.label, required this.options, required this.value, required this.onChanged});
  final String label;
  final List<String> options;
  final String value;
  final void Function(String v) onChanged;
}

class PivotTable extends StatelessWidget {
  const PivotTable({super.key, required this.columns, required this.rows, this.choices = const [], this.heat, this.maxHeight = 360});

  /// Column titles. The first column is the row name.
  final List<String> columns;
  final List<List<String>> rows;
  final List<PivotChoice> choices;

  /// For a cell (row, column): 0 to 1 for the strength of the shading, or null for none.
  final double? Function(int row, int col)? heat;
  final double maxHeight;

  Widget _cell(String text, {required bool first, bool head = false, double? shade}) => Expanded(
        flex: first ? 2 : 1,
        child: Container(
          padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 10),
          color: shade == null ? null : OfficeColors.good.withAlpha((shade.clamp(0.0, 1.0) * 90).round()),
          child: Text(text, textAlign: first ? TextAlign.left : TextAlign.right, maxLines: 2, overflow: TextOverflow.ellipsis, style: TextStyle(fontSize: head ? 12 : 14, fontWeight: head ? FontWeight.w600 : FontWeight.w400, color: head ? OfficeColors.quiet : OfficeColors.ink)),
        ),
      );

  @override
  Widget build(BuildContext context) {
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, mainAxisSize: MainAxisSize.min, children: [
      if (choices.isNotEmpty)
        Padding(
          padding: const EdgeInsets.only(bottom: 8),
          child: Wrap(spacing: 16, children: [
            for (final c in choices)
              Row(mainAxisSize: MainAxisSize.min, children: [
                Text('${c.label} ', style: const TextStyle(fontSize: 13, color: OfficeColors.quiet)),
                DropdownButton<String>(value: c.value, underline: const SizedBox(), items: [for (final o in c.options) DropdownMenuItem(value: o, child: Text(o))], onChanged: (v) => v == null ? null : c.onChanged(v)),
              ]),
          ]),
        ),
      Semantics(
        header: true,
        label: 'Columns: ${columns.join(', ')}',
        excludeSemantics: true,
        child: Container(
          decoration: const BoxDecoration(border: Border(bottom: BorderSide(color: OfficeColors.ink))),
          child: Row(children: [for (var c = 0; c < columns.length; c++) _cell(columns[c], first: c == 0, head: true)]),
        ),
      ),
      if (rows.isEmpty)
        const Padding(padding: EdgeInsets.all(16), child: Text('Nothing to show for this choice yet.', style: TextStyle(color: OfficeColors.quiet)))
      else
        ConstrainedBox(
          constraints: BoxConstraints(maxHeight: maxHeight),
          child: ListView.builder(
            shrinkWrap: true,
            itemCount: rows.length,
            itemBuilder: (_, r) => Semantics(
              label: [for (var c = 0; c < rows[r].length && c < columns.length; c++) '${columns[c]} ${rows[r][c]}'].join(', '),
              excludeSemantics: true,
              child: Container(
                decoration: const BoxDecoration(border: Border(bottom: BorderSide(color: OfficeColors.line))),
                child: Row(children: [for (var c = 0; c < rows[r].length; c++) _cell(rows[r][c], first: c == 0, shade: heat?.call(r, c))]),
              ),
            ),
          ),
        ),
    ]);
  }
}
