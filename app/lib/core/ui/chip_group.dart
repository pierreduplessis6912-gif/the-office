// ChipGroup: pick one or pick several from a short list (entry method, safety gear, accommodation). The selection is held by the caller.
import 'package:flutter/material.dart';

import '../office_theme.dart';

class ChipGroup<T> extends StatelessWidget {
  const ChipGroup({super.key, required this.options, required this.selected, required this.onChanged, this.multi = false});

  /// Value to the words shown for it, in display order.
  final Map<T, String> options;
  final Set<T> selected;
  final bool multi;
  final void Function(Set<T> next) onChanged;

  void _tap(T v) {
    if (multi) {
      onChanged(selected.contains(v) ? ({...selected}..remove(v)) : {...selected, v});
    } else {
      onChanged({v});
    }
  }

  @override
  Widget build(BuildContext context) {
    return Wrap(spacing: 8, runSpacing: 8, children: [
      for (final e in options.entries)
        Semantics(
          button: true,
          selected: selected.contains(e.key),
          label: e.value,
          excludeSemantics: true,
          onTap: () => _tap(e.key),
          child: ConstrainedBox(
            constraints: const BoxConstraints(minHeight: 48),
            child: ChoiceChip(
              label: Text(e.value),
              selected: selected.contains(e.key),
              showCheckmark: multi,
              onSelected: (_) => _tap(e.key),
              selectedColor: OfficeColors.orb.withAlpha(36),
              backgroundColor: OfficeColors.paper,
              side: BorderSide(color: selected.contains(e.key) ? OfficeColors.orb : OfficeColors.line),
              materialTapTargetSize: MaterialTapTargetSize.padded,
            ),
          ),
        ),
    ]);
  }
}
