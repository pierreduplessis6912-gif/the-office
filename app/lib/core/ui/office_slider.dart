// OfficeSlider: a slider with its value written beside it, a large touch target, and steps. The caller formats the value (the app does no arithmetic of its own; figures come from the engine).
import 'package:flutter/material.dart';

import '../office_theme.dart';

class OfficeSlider extends StatelessWidget {
  const OfficeSlider({super.key, required this.label, required this.value, required this.min, required this.max, required this.onChanged, this.step = 1, this.format});
  final String label;
  final double value;
  final double min;
  final double max;
  final double step;
  final String Function(double v)? format;
  final void Function(double v) onChanged;

  String _text(double v) => format != null ? format!(v) : v.toStringAsFixed(v == v.roundToDouble() ? 0 : 1);

  @override
  Widget build(BuildContext context) {
    final divisions = ((max - min) / step).round();
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      Row(children: [
        Expanded(child: Text(label, style: const TextStyle(fontSize: 14, color: OfficeColors.quiet))),
        Text(_text(value), style: officeFigure(size: 20)),
      ]),
      SliderTheme(
        data: SliderTheme.of(context).copyWith(trackHeight: 6, thumbShape: const RoundSliderThumbShape(enabledThumbRadius: 14), activeTrackColor: OfficeColors.orb, thumbColor: OfficeColors.orb, inactiveTrackColor: OfficeColors.line, overlayShape: const RoundSliderOverlayShape(overlayRadius: 26)),
        child: Semantics(
          label: label,
          value: _text(value),
          child: Slider(
            value: value.clamp(min, max).toDouble(),
            min: min,
            max: max,
            divisions: divisions < 1 ? 1 : divisions,
            onChanged: (v) => onChanged(min + ((v - min) / step).round() * step),
          ),
        ),
      ),
    ]);
  }
}
