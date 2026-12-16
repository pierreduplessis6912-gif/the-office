// DateRanker: a month grid where the person ranks up to three dates (first choice, second, third). Which days are unavailable (holidays, busy days, the working-day rule) comes from the engine, through [blocked]. Tapping a ranked date removes it.
import 'package:flutter/material.dart';

import '../office_theme.dart';

const List<String> _dayNames = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const List<String> _monthNames = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

class DateRanker extends StatelessWidget {
  const DateRanker({super.key, required this.month, required this.ranked, required this.onChanged, this.blocked, this.onMonth, this.maxPicks = 3});

  /// Any day in the month to show.
  final DateTime month;

  /// The ranked days, best first.
  final List<DateTime> ranked;
  final bool Function(DateTime day)? blocked;
  final int maxPicks;
  final void Function(List<DateTime> next) onChanged;

  /// Called with the month to show when the arrows are tapped. Without it the arrows are hidden.
  final void Function(DateTime month)? onMonth;

  int _rank(DateTime d) => ranked.indexWhere((r) => r.year == d.year && r.month == d.month && r.day == d.day);

  void _tap(DateTime d) {
    final i = _rank(d);
    if (i >= 0) {
      onChanged([...ranked]..removeAt(i));
    } else if (ranked.length < maxPicks) {
      onChanged([...ranked, d]);
    }
  }

  @override
  Widget build(BuildContext context) {
    final first = DateTime(month.year, month.month, 1);
    final days = DateTime(month.year, month.month + 1, 0).day;
    final lead = first.weekday - 1;
    final cells = <Widget>[for (final n in _dayNames) Center(child: Text(n, style: const TextStyle(fontSize: 12, color: OfficeColors.quiet)))];
    for (var i = 0; i < lead; i++) {
      cells.add(const SizedBox());
    }
    for (var d = 1; d <= days; d++) {
      final day = DateTime(month.year, month.month, d);
      final off = blocked?.call(day) ?? false;
      final r = _rank(day);
      final said = '${_monthNames[day.month - 1]} $d${off ? ', not available' : ''}${r >= 0 ? ', choice ${r + 1}' : ''}';
      cells.add(Semantics(
        button: !off,
        selected: r >= 0,
        enabled: !off,
        label: said,
        excludeSemantics: true,
        onTap: off ? null : () => _tap(day),
        child: GestureDetector(
          behavior: HitTestBehavior.opaque,
          onTap: off ? null : () => _tap(day),
          child: Center(
            child: Container(
              width: 40,
              height: 40,
              alignment: Alignment.center,
              decoration: BoxDecoration(shape: BoxShape.circle, color: r >= 0 ? OfficeColors.orb : null),
              child: Text(r >= 0 ? '${r + 1}' : '$d', style: TextStyle(fontSize: 15, fontWeight: r >= 0 ? FontWeight.w600 : FontWeight.w400, color: r >= 0 ? Colors.white : off ? OfficeColors.line : OfficeColors.ink, decoration: off ? TextDecoration.lineThrough : null)),
            ),
          ),
        ),
      ));
    }
    return Column(mainAxisSize: MainAxisSize.min, children: [
      Row(children: [
        if (onMonth != null) IconButton(tooltip: 'Earlier month', onPressed: () => onMonth!(DateTime(month.year, month.month - 1, 1)), icon: const Icon(Icons.chevron_left)),
        Expanded(child: Center(child: Text('${_monthNames[month.month - 1]} ${month.year}', style: officeFigure(size: 18)))),
        if (onMonth != null) IconButton(tooltip: 'Later month', onPressed: () => onMonth!(DateTime(month.year, month.month + 1, 1)), icon: const Icon(Icons.chevron_right)),
      ]),
      GridView.count(crossAxisCount: 7, shrinkWrap: true, physics: const NeverScrollableScrollPhysics(), childAspectRatio: 1.1, children: cells),
    ]);
  }
}
