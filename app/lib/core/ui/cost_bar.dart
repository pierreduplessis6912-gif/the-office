// CostBar: one bar cut into labelled segments (plank, fitting, travel, stay, margin). A painter; the legend under it carries the words and the amounts, so the colours are never the only information.
import 'package:flutter/material.dart';

import '../office_theme.dart';

class CostSegment {
  const CostSegment(this.label, this.amount, this.shown, this.color);
  final String label;

  /// The size of the segment, in any one unit (the bar uses only the proportions).
  final double amount;

  /// The text the person reads for it, already formatted (for example "R 4 200").
  final String shown;
  final Color color;
}

class CostBar extends StatelessWidget {
  const CostBar({super.key, required this.segments, this.height = 18});
  final List<CostSegment> segments;
  final double height;

  @override
  Widget build(BuildContext context) {
    final said = segments.map((s) => '${s.label} ${s.shown}').join(', ');
    return Semantics(
      label: segments.isEmpty ? 'No costs yet' : 'Cost split: $said',
      excludeSemantics: true,
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        ClipRRect(borderRadius: BorderRadius.circular(height / 2), child: SizedBox(height: height, child: CustomPaint(painter: CostBarPainter(segments)))),
        const SizedBox(height: 8),
        Wrap(spacing: 14, runSpacing: 4, children: [
          for (final s in segments)
            Row(mainAxisSize: MainAxisSize.min, children: [
              Container(width: 10, height: 10, decoration: BoxDecoration(color: s.color, shape: BoxShape.circle)),
              const SizedBox(width: 5),
              Text('${s.label} ${s.shown}', style: const TextStyle(fontSize: 12, color: OfficeColors.quiet)),
            ]),
        ]),
      ]),
    );
  }
}

class CostBarPainter extends CustomPainter {
  CostBarPainter(this.segments);
  final List<CostSegment> segments;

  @override
  void paint(Canvas canvas, Size size) {
    canvas.drawRect(Offset.zero & size, Paint()..color = OfficeColors.line);
    final total = segments.fold<double>(0, (a, s) => a + (s.amount > 0 ? s.amount : 0));
    if (total <= 0) return;
    var x = 0.0;
    for (final s in segments) {
      if (s.amount <= 0) continue;
      final w = size.width * s.amount / total;
      canvas.drawRect(Rect.fromLTWH(x, 0, w, size.height), Paint()..color = s.color);
      x += w;
    }
  }

  @override
  bool shouldRepaint(CostBarPainter old) => old.segments != segments;
}
