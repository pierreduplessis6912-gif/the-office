// LineChart and Sparkline: painters, no charting package. Both take figures already worked out; both need a spoken [summary] because a picture of a line says nothing to a screen reader.
import 'dart:math' as math;

import 'package:flutter/material.dart';

import '../office_theme.dart';

class Sparkline extends StatelessWidget {
  const Sparkline({super.key, required this.values, required this.summary, this.width = 80, this.height = 24, this.color = OfficeColors.good});
  final List<double> values;
  final String summary;
  final double width;
  final double height;
  final Color color;

  @override
  Widget build(BuildContext context) => Semantics(label: summary, image: true, excludeSemantics: true, child: CustomPaint(size: Size(width, height), painter: LinePainter(values, color: color, strokeWidth: 1.6)));
}

class LineChart extends StatelessWidget {
  const LineChart({super.key, required this.values, required this.summary, this.labels = const [], this.height = 160, this.color = OfficeColors.good});
  final List<double> values;
  final String summary;

  /// Optional words under the first and last points (for example two months).
  final List<String> labels;
  final double height;
  final Color color;

  @override
  Widget build(BuildContext context) {
    return Semantics(
      label: summary,
      image: true,
      excludeSemantics: true,
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        SizedBox(height: height, child: CustomPaint(painter: LinePainter(values, color: color, strokeWidth: 2.4, baseline: true))),
        if (labels.length >= 2)
          Padding(padding: const EdgeInsets.only(top: 4), child: Row(mainAxisAlignment: MainAxisAlignment.spaceBetween, children: [Text(labels.first, style: const TextStyle(fontSize: 12, color: OfficeColors.quiet)), Text(labels.last, style: const TextStyle(fontSize: 12, color: OfficeColors.quiet))])),
      ]),
    );
  }
}

class LinePainter extends CustomPainter {
  LinePainter(this.values, {required this.color, required this.strokeWidth, this.baseline = false});
  final List<double> values;
  final Color color;
  final double strokeWidth;
  final bool baseline;

  @override
  void paint(Canvas canvas, Size size) {
    if (baseline) canvas.drawLine(Offset(0, size.height), Offset(size.width, size.height), Paint()..color = OfficeColors.line);
    if (values.isEmpty) return;
    final lo = values.reduce(math.min);
    final hi = values.reduce(math.max);
    final span = hi - lo == 0 ? 1.0 : hi - lo;
    final pad = strokeWidth * 2;
    Offset at(int i) {
      final x = values.length == 1 ? size.width / 2 : size.width * i / (values.length - 1);
      final y = pad + (size.height - 2 * pad) * (1 - (values[i] - lo) / span);
      return Offset(x, y);
    }

    final path = Path()..moveTo(at(0).dx, at(0).dy);
    for (var i = 1; i < values.length; i++) {
      path.lineTo(at(i).dx, at(i).dy);
    }
    canvas.drawPath(path, Paint()..color = color..style = PaintingStyle.stroke..strokeWidth = strokeWidth..strokeJoin = StrokeJoin.round..strokeCap = StrokeCap.round);
    canvas.drawCircle(at(values.length - 1), strokeWidth * 1.6, Paint()..color = color);
  }

  @override
  bool shouldRepaint(LinePainter old) => old.values != values || old.color != color;
}
