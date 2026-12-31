// The pictures of How is business (docs/decisions/insight.md): months side by side with the time before them, one thing against another, what moved a figure, and two suppliers over time. Plain boxes and one painter; every picture can be read aloud, and everything on it can be tapped.
import 'dart:math' as math;

import 'package:flutter/material.dart';

import '../../core/office_theme.dart';
import '../../data/insight.dart';

/// Better than before. The orb's own red is worse.
const Color insightGood = Color(0xFF2F6B4F);
const TextStyle _quiet = TextStyle(fontSize: 13, color: OfficeColors.quiet), _strong = TextStyle(fontSize: 15, fontWeight: FontWeight.w600, color: OfficeColors.ink);

/// Months, oldest first; the dark line is the same place in the time before. [chosen] are the months the question is about; the others stand back.
class MonthBars extends StatelessWidget {
  const MonthBars({super.key, required this.rows, required this.onMonth, this.chosen});
  final List<InsightRow> rows;
  final String? chosen;
  final void Function(String month) onMonth;

  @override
  Widget build(BuildContext context) {
    final top = <double>[for (final r in rows) ...[r.value ?? 0, r.before ?? 0]].fold(0.0, math.max), every = rows.length > 12 ? 3 : 1;
    const high = 168.0;
    double tall(double? v) => top <= 0 || v == null ? 0 : math.max(0, v) / top * high;
    return Row(crossAxisAlignment: CrossAxisAlignment.end, children: [
      for (final (i, r) in rows.indexed)
        Expanded(
          child: Semantics(
            button: true,
            label: '${monthName(r.name)} ${r.name.substring(0, 4)}: ${r.text}${r.beforeText == null ? '' : ', before it was ${r.beforeText}'}',
            excludeSemantics: true,
            child: GestureDetector(
              key: Key('insight-month-${r.name}'),
              behavior: HitTestBehavior.opaque,
              onTap: () => onMonth(r.name),
              child: Column(mainAxisSize: MainAxisSize.min, children: [
                SizedBox(
                  height: high + 4,
                  child: Stack(alignment: Alignment.bottomCenter, children: [
                    FractionallySizedBox(widthFactor: 0.76, child: Container(height: math.max(2, tall(r.value)), decoration: BoxDecoration(color: chosen == null || chosen == r.name ? OfficeColors.good : const Color(0x472F6B46), borderRadius: const BorderRadius.vertical(top: Radius.circular(3))))),
                    if (r.before != null) Positioned(left: 1, right: 1, bottom: tall(r.before), child: Container(height: 3, color: chosen == null || chosen == r.name ? const Color(0xCC2B2623) : const Color(0x4D2B2623))),
                  ]),
                ),
                const SizedBox(height: 4),
                SizedBox(height: 18, child: i % every == 0 ? FittedBox(fit: BoxFit.scaleDown, child: Text(monthName(r.name).substring(0, 1), style: TextStyle(fontSize: 12, fontWeight: chosen == r.name ? FontWeight.w700 : FontWeight.w400, color: OfficeColors.quiet))) : null),
              ]),
            ),
          ),
        ),
    ]);
  }
}

/// One against another: a bar each, with a dark mark for the time before.
class SplitBars extends StatelessWidget {
  const SplitBars({super.key, required this.rows, required this.unit, this.onRow});
  final List<InsightRow> rows;

  /// What is counted, one and more of it ("job", "jobs").
  final (String, String) unit;
  final void Function(InsightRow row)? onRow;

  @override
  Widget build(BuildContext context) {
    final top = <double>[for (final r in rows) ...[r.value ?? 0, r.before ?? 0]].fold(0.0, math.max);
    double part(double? v) => top <= 0 || v == null ? 0 : (math.max(0, v) / top).clamp(0.0, 1.0);
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      for (final (i, r) in rows.indexed)
        InkWell(
          key: Key('insight-row-$i'),
          onTap: onRow == null ? null : () => onRow!(r),
          child: Container(
            padding: const EdgeInsets.symmetric(vertical: 10),
            decoration: const BoxDecoration(border: Border(bottom: BorderSide(color: OfficeColors.line))),
            child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              Row(crossAxisAlignment: CrossAxisAlignment.start, children: [Expanded(child: Text(r.name, style: const TextStyle(fontSize: 15, color: OfficeColors.ink))), const SizedBox(width: 12), Text(r.text, style: _strong)]),
              const SizedBox(height: 6),
              LayoutBuilder(builder: (_, box) => SizedBox(
                    height: 16,
                    child: Stack(children: [
                      Positioned(left: 0, top: 2, bottom: 2, width: part(r.value) * box.maxWidth, child: const DecoratedBox(decoration: BoxDecoration(color: OfficeColors.good, borderRadius: BorderRadius.all(Radius.circular(3))))),
                      if (r.before != null) Positioned(left: (part(r.before) * box.maxWidth - 3).clamp(0.0, box.maxWidth), top: 0, bottom: 0, width: 3, child: const ColoredBox(color: OfficeColors.ink)),
                    ]),
                  )),
              const SizedBox(height: 4),
              Text(<String>['${r.count} ${r.count == 1 ? unit.$1 : unit.$2}', if (r.change != null) r.change!].join(' · '), style: _quiet),
            ]),
          ),
        ),
    ]);
  }
}

/// What moved it: each part to the left or the right of nothing. They add up to the whole difference.
class ReasonBars extends StatelessWidget {
  const ReasonBars({super.key, required this.reasons, this.onReason});
  final List<InsightReason> reasons;
  final void Function(InsightReason r)? onReason;

  @override
  Widget build(BuildContext context) {
    final top = reasons.fold<int>(1, (m, r) => math.max(m, r.minor.abs()));
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      for (final (i, r) in reasons.indexed)
        InkWell(
          key: Key('insight-reason-$i'),
          onTap: r.partyId == null || onReason == null ? null : () => onReason!(r),
          child: Container(
            padding: const EdgeInsets.symmetric(vertical: 10),
            decoration: const BoxDecoration(border: Border(bottom: BorderSide(color: OfficeColors.line))),
            child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Expanded(child: Text(r.text, style: const TextStyle(fontSize: 15, color: OfficeColors.ink))),
                const SizedBox(width: 12),
                Text('${r.minor > 0 ? '+' : ''}${wholeRand(r.minor)}', style: _strong.copyWith(color: r.minor < 0 ? OfficeColors.care : insightGood)),
              ]),
              const SizedBox(height: 6),
              LayoutBuilder(builder: (_, box) {
                final half = box.maxWidth / 2, w = r.minor.abs() / top * half;
                return SizedBox(
                  height: 12,
                  child: Stack(children: [
                    Positioned(left: half, top: 0, bottom: 0, width: 1, child: const ColoredBox(color: OfficeColors.edge)),
                    Positioned(left: r.minor < 0 ? half - w : half, top: 0, bottom: 0, width: w, child: DecoratedBox(decoration: BoxDecoration(color: r.minor < 0 ? OfficeColors.care : insightGood, borderRadius: const BorderRadius.all(Radius.circular(3))))),
                  ]),
                );
              }),
            ]),
          ),
        ),
    ]);
  }
}

/// What two suppliers left of each rand, over time: the first in the orb's red, the second dark.
class TwoLines extends StatelessWidget {
  const TwoLines({super.key, required this.over, required this.days, required this.names});
  final List<List<double>> over;
  final List<String> days, names;

  @override
  Widget build(BuildContext context) {
    String at(int i) => '${names[i]}: ${over[i].first.round()}c at first, ${over[i].last.round()}c now';
    return Semantics(
      image: true,
      label: '${at(0)}. ${at(1)}',
      excludeSemantics: true,
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        for (final i in const <int>[0, 1])
          Padding(
            padding: const EdgeInsets.only(bottom: 4),
            child: Row(children: [Container(width: 18, height: 4, color: i == 0 ? OfficeColors.good : OfficeColors.ink), const SizedBox(width: 8), Expanded(child: Text(names[i], style: const TextStyle(fontSize: 14, color: OfficeColors.ink))), Text('${over[i].last.round()}c now', style: _strong)]),
          ),
        const SizedBox(height: 8),
        SizedBox(height: 130, child: CustomPaint(painter: _Lines(over))),
        const SizedBox(height: 4),
        Row(mainAxisAlignment: MainAxisAlignment.spaceBetween, children: [Text('${monthName(days.first).substring(0, 3)} ${days.first.substring(0, 4)}', style: _quiet), Text('${monthName(days.last).substring(0, 3)} ${days.last.substring(0, 4)}', style: _quiet)]),
      ]),
    );
  }
}

class _Lines extends CustomPainter {
  _Lines(this.over);
  final List<List<double>> over;

  @override
  void paint(Canvas canvas, Size size) {
    final all = <double>[for (final l in over) ...l], lo = all.reduce(math.min), hi = all.reduce(math.max), span = hi - lo == 0 ? 1.0 : hi - lo;
    for (final (i, l) in over.indexed) {
      final path = Path(), step = l.length < 2 ? 0.0 : (size.width - 6) / (l.length - 1);
      for (final (k, v) in l.indexed) {
        final x = 3 + k * step, y = 4 + (hi - v) / span * (size.height - 8);
        if (k == 0) { path.moveTo(x, y); } else { path.lineTo(x, y); }
      }
      canvas.drawPath(path, Paint()..color = i == 0 ? OfficeColors.good : OfficeColors.ink..style = PaintingStyle.stroke..strokeWidth = 3.5..strokeJoin = StrokeJoin.round..strokeCap = StrokeCap.round);
    }
  }

  @override
  bool shouldRepaint(_Lines old) => !identical(old.over, over);
}
