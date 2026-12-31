// The months as a line that is read with a finger (drawn 2026-12-31; docs/decisions/touch.md): slide along it and the month, its figure and what it was before stand on top. One tap below goes into that month. Every figure is the engine's; the painter only places them.
import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../../core/office_theme.dart';
import '../../data/insight.dart';

class MonthGraph extends StatefulWidget {
  const MonthGraph({super.key, required this.rows, required this.onMonth, required this.title, this.chosen, this.lessIsBetter = false});
  final List<InsightRow> rows;

  /// What is measured, in words.
  final String title;
  final String? chosen;
  final bool lessIsBetter;
  final void Function(String month) onMonth;

  @override
  State<MonthGraph> createState() => _MonthGraphState();
}

class _MonthGraphState extends State<MonthGraph> {
  late int _at = _start;

  int get _start {
    final c = widget.rows.indexWhere((r) => r.name == widget.chosen);
    if (c >= 0) return c;
    final last = widget.rows.lastIndexWhere((r) => (r.value ?? 0) != 0);
    return last < 0 ? widget.rows.length - 1 : last;
  }

  @override
  void didUpdateWidget(MonthGraph old) {
    super.didUpdateWidget(old);
    if (!identical(old.rows, widget.rows) || old.chosen != widget.chosen) _at = _start;
  }

  void _to(int i) {
    final n = i.clamp(0, widget.rows.length - 1);
    if (n == _at) return;
    HapticFeedback.selectionClick();
    setState(() => _at = n);
  }

  @override
  Widget build(BuildContext context) {
    final rows = widget.rows, r = rows[_at], up = (r.value ?? 0) - (r.before ?? 0), good = widget.lessIsBetter ? up <= 0 : up >= 0, name = '${monthName(r.name)} ${r.name.substring(0, 4)}';
    String said(InsightRow x) => '${monthName(x.name)} ${x.name.substring(0, 4)}: ${x.text}${x.beforeText == null ? '' : ', before it was ${x.beforeText}'}';
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      Row(crossAxisAlignment: CrossAxisAlignment.end, children: [
        Expanded(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text('${widget.title}, $name', key: const Key('insight-at'), style: const TextStyle(fontSize: 15, color: OfficeColors.quiet)),
            FittedBox(fit: BoxFit.scaleDown, alignment: Alignment.centerLeft, child: Text(r.text, key: const Key('insight-figure'), style: officeFigure(size: 38))),
          ]),
        ),
        if (r.change != null && r.before != null)
          Flexible(child: Container(margin: const EdgeInsets.only(left: 8, bottom: 6), padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4), decoration: BoxDecoration(color: good ? const Color(0xFFE0ECE4) : OfficeColors.careLight, borderRadius: BorderRadius.circular(10)), child: Text(r.change!, style: TextStyle(fontSize: 14, fontWeight: FontWeight.w600, color: good ? OfficeColors.good : OfficeColors.care)))),
      ]),
      const SizedBox(height: 8),
      LayoutBuilder(builder: (context, room) {
        int at(double x) => rows.length < 2 ? 0 : ((x - 12) / (room.maxWidth - 24) * (rows.length - 1)).round();
        return Semantics(
          slider: true,
          label: widget.title,
          value: said(r),
          increasedValue: said(rows[math.min(_at + 1, rows.length - 1)]),
          decreasedValue: said(rows[math.max(_at - 1, 0)]),
          onIncrease: () => _to(_at + 1),
          onDecrease: () => _to(_at - 1),
          excludeSemantics: true,
          child: GestureDetector(
            key: const Key('insight-graph'),
            behavior: HitTestBehavior.opaque,
            onTapDown: (d) => _to(at(d.localPosition.dx)),
            onHorizontalDragStart: (d) => _to(at(d.localPosition.dx)),
            onHorizontalDragUpdate: (d) => _to(at(d.localPosition.dx)),
            child: SizedBox(height: 216, width: double.infinity, child: CustomPaint(painter: _GraphPainter(rows, _at))),
          ),
        );
      }),
      const SizedBox(height: 8),
      InkWell(
        key: Key('insight-month-${r.name}'),
        onTap: () => widget.onMonth(r.name),
        borderRadius: BorderRadius.circular(18),
        child: Container(
          constraints: const BoxConstraints(minHeight: 54),
          padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 10),
          decoration: BoxDecoration(color: OfficeColors.paper, borderRadius: BorderRadius.circular(18), border: Border.all(color: OfficeColors.line)),
          child: Row(children: [
            Expanded(child: Text(widget.chosen == r.name ? 'Back to all the months' : 'What happened in ${monthName(r.name)}?', style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w600))),
            const Icon(Icons.chevron_right, color: OfficeColors.quiet),
          ]),
        ),
      ),
    ]);
  }
}

class _GraphPainter extends CustomPainter {
  _GraphPainter(this.rows, this.at);
  final List<InsightRow> rows;
  final int at;

  @override
  void paint(Canvas canvas, Size size) {
    final all = <double>[0, for (final r in rows) ...[if (r.value != null) r.value!, if (r.before != null) r.before!]], hi = all.reduce(math.max), lo = all.reduce(math.min), span = hi - lo == 0 ? 1.0 : hi - lo, foot = size.height - 24;
    double x(int i) => rows.length < 2 ? size.width / 2 : 12 + i * (size.width - 24) / (rows.length - 1);
    double y(double v) => 8 + (hi - v) / span * (foot - 12);
    canvas.drawLine(Offset(0, y(0)), Offset(size.width, y(0)), Paint()..color = OfficeColors.line..strokeWidth = 1.5);
    Path curve(double? Function(InsightRow r) of) {
      final pts = <Offset>[for (final (i, r) in rows.indexed) if (of(r) != null) Offset(x(i), y(of(r)!))], p = Path();
      if (pts.isEmpty) return p;
      p.moveTo(pts.first.dx, pts.first.dy);
      // a soft line through every point; it never goes above the higher or below the lower of two neighbours, so it shows no month that was not
      for (var i = 1; i < pts.length; i++) { final a = pts[i - 1], b = pts[i], m = (a.dx + b.dx) / 2; p.cubicTo(m, a.dy, m, b.dy, b.dx, b.dy); }
      return p;
    }
    final now = curve((r) => r.value), had = rows.where((r) => r.value != null).length;
    if (had > 1) {
      final first = rows.indexWhere((r) => r.value != null), last = rows.lastIndexWhere((r) => r.value != null), under = Path.from(now)..lineTo(x(last), y(0))..lineTo(x(first), y(0))..close();
      canvas.drawPath(under, Paint()..color = const Color(0x142F6B46));
    }
    final line = Paint()..style = PaintingStyle.stroke..strokeCap = StrokeCap.round..strokeJoin = StrokeJoin.round;
    canvas.drawPath(curve((r) => r.before), line..color = OfficeColors.edge..strokeWidth = 2.5);
    canvas.drawPath(now, line..color = OfficeColors.good..strokeWidth = 3.5);
    final r = rows[at];
    canvas.drawLine(Offset(x(at), 4), Offset(x(at), foot), Paint()..color = OfficeColors.ink..strokeWidth = 1.2);
    if (r.before != null) canvas.drawCircle(Offset(x(at), y(r.before!)), 5, Paint()..color = OfficeColors.edge);
    if (r.value != null) {
      canvas.drawCircle(Offset(x(at), y(r.value!)), 10, Paint()..color = OfficeColors.paper);
      canvas.drawCircle(Offset(x(at), y(r.value!)), 7, Paint()..color = OfficeColors.good);
    }
    final every = rows.length > 13 ? 3 : 1;
    for (final (i, r) in rows.indexed) {
      if (i % every != 0 && i != at) continue;
      final t = TextPainter(text: TextSpan(text: monthName(r.name).substring(0, 1), style: TextStyle(fontFamily: 'DM Sans', fontSize: 13, fontWeight: i == at ? FontWeight.w700 : FontWeight.w400, color: i == at ? OfficeColors.ink : OfficeColors.quiet)), textDirection: TextDirection.ltr)..layout();
      t.paint(canvas, Offset(x(i) - t.width / 2, size.height - t.height));
    }
  }

  @override
  bool shouldRepaint(_GraphPainter old) => !identical(old.rows, rows) || old.at != at;
}
