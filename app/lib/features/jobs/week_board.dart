// The board of the week: a line for each person, a column for each day, a block for each job, which slides under the finger (docs/decisions/jobs-week.md). It only shows and reports; week_page.dart decides what is asked for.
import 'package:flutter/gestures.dart';
import 'package:flutter/material.dart';

import '../../core/office_theme.dart';
import '../../core/ui/weather_days.dart';
import '../../data/jobs_week.dart';
import '../../data/weather.dart' show shortDay;

const double _lane = 46, _head = 28;

class WeekBoard extends StatefulWidget {
  const WeekBoard({super.key, required this.week, required this.picked, required this.on, required this.who, required this.clash, required this.onPick, required this.onMove});
  final JobsWeek week;

  /// The job that is being moved, and where it lies now.
  final WeekJob? picked;
  final String? on;
  final WeekPerson? who;
  final bool clash;
  final ValueChanged<WeekJob> onPick;
  final void Function(WeekJob job, String on, WeekPerson who) onMove;

  @override
  State<WeekBoard> createState() => _WeekBoardState();
}

class _WeekBoardState extends State<WeekBoard> {
  /// Where in the block the finger holds it, and where the finger is.
  Offset? _held, _at, _start, _from;
  final GlobalKey _board = GlobalKey();

  /// The weekend has columns only when somebody works on it.
  List<WeekDay> get _days {
    final w = widget.week, need = w.jobs.any((j) => j.days.any((d) => isWeekend(d) && d.compareTo(w.from) >= 0 && d.compareTo(addDays(w.from, 6)) <= 0)) || (widget.picked?.weekends ?? false) || (widget.on != null && isWeekend(widget.on!));
    return need ? w.days : w.days.take(5).toList();
  }

  /// Everybody's jobs in lanes, so that two on one day lie under each other.
  List<({WeekPerson who, List<({WeekJob job, int first, int last, int lane})> blocks, int lanes})> _rows(List<WeekDay> days) => <({WeekPerson who, List<({WeekJob job, int first, int last, int lane})> blocks, int lanes})>[
        for (final p in widget.week.people)
          () {
            final ends = <int>[], blocks = <({WeekJob job, int first, int last, int lane})>[];
            for (final j in widget.week.jobs.where((j) => j.assigneeId == p.id && j.id != widget.picked?.id)) {
              final at = <int>[for (final (i, d) in days.indexed) if (j.days.contains(d.on)) i];
              if (at.isEmpty) continue;
              var lane = ends.indexWhere((e) => e < at.first);
              if (lane < 0) { lane = ends.length; ends.add(-1); }
              ends[lane] = at.last;
              blocks.add((job: j, first: at.first, last: at.last, lane: lane));
            }
            // the one being moved has a lane to lie in, so nothing jumps while it slides over
            return (who: p, blocks: blocks, lanes: ends.length + (widget.picked != null && widget.who?.id == p.id ? 1 : 0));
          }(),
      ];

  @override
  Widget build(BuildContext context) {
    final days = _days, rows = _rows(days);
    return MediaQuery.withClampedTextScaling(
      maxScaleFactor: 1.25,   // the columns are a fifth of the phone; the sentence above says the same in full size
      child: LayoutBuilder(builder: (context, room) {
        final wide = room.maxWidth / days.length, tops = <double>[], highs = <double>[];
        var y = 0.0;
        for (final r in rows) {
          tops.add(y);
          final h = _head + (r.lanes < 1 ? 1 : r.lanes) * _lane + 6;
          highs.add(h);
          y += h;
        }
        final job = widget.picked, lie = job == null || widget.on == null ? const <String>[] : daysFrom(widget.on!, job.takes, job.weekends), at = <int>[for (final (i, d) in days.indexed) if (lie.contains(d.on)) i], line = rows.indexWhere((r) => r.who.id == widget.who?.id);
        return Column(children: [
          Row(children: [
            for (final d in days)
              SizedBox(
                width: wide,
                child: Semantics(
                  label: '${shortDay(d.on)} ${int.parse(d.on.substring(8))}${(d.workMm ?? 0) >= 2 ? ', rain' : ''}',
                  excludeSemantics: true,
                  child: Column(children: [
                    Text(shortDay(d.on), style: const TextStyle(fontSize: 14, color: OfficeColors.quiet)),
                    Text('${int.parse(d.on.substring(8))}', style: TextStyle(fontSize: 17, fontWeight: FontWeight.w600, decoration: d.on == widget.week.today ? TextDecoration.underline : null)),
                    SizedBox(height: 24, child: d.sky == null ? null : Icon(skyIcon(d.sky!), size: 19, color: skyColor(d.sky!))),
                  ]),
                ),
              ),
          ]),
          SizedBox(
            key: _board,
            height: y,
            child: Stack(clipBehavior: Clip.none, children: [
              for (final (i, r) in rows.indexed) ...[
                Positioned(left: 0, right: 0, top: tops[i], height: 1, child: const ColoredBox(color: OfficeColors.line)),
                Positioned(left: 2, right: 0, top: tops[i] + 6, child: Text(r.who.name, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w600, color: OfficeColors.quiet))),
                for (final (k, d) in days.indexed)
                  if (r.who.off.contains(d.on)) Positioned(left: k * wide + 2, width: wide - 4, top: tops[i] + _head, height: _lane - 6, child: Container(alignment: Alignment.center, decoration: BoxDecoration(color: OfficeColors.chosen, borderRadius: BorderRadius.circular(12)), child: const Text('Off', style: TextStyle(fontSize: 14, color: OfficeColors.quiet)))),
                for (final b in r.blocks) _place(b.job, wide * b.first, wide * (b.last - b.first + 1), tops[i] + _head + b.lane * _lane, wide, days, rows, tops, highs, chosen: false),
              ],
              if (job != null && at.isNotEmpty && line >= 0)
                _held != null && _at != null
                    ? _place(job, (_at!.dx - _held!.dx).clamp(0, room.maxWidth - wide), wide * at.length, (_at!.dy - _held!.dy).clamp(0, y - _lane), wide, days, rows, tops, highs, chosen: true)
                    : _place(job, wide * at.first, wide * (at.last - at.first + 1), tops[line] + _head + (rows[line].lanes - 1) * _lane, wide, days, rows, tops, highs, chosen: true),
            ]),
          ),
        ]);
      }),
    );
  }

  Widget _place(WeekJob j, double left, double wide, double top, double col, List<WeekDay> days, List<({WeekPerson who, List<({WeekJob job, int first, int last, int lane})> blocks, int lanes})> rows, List<double> tops, List<double> highs, {required bool chosen}) => Positioned(
        key: ValueKey<String>('week-job-${j.id}'),
        left: left + 2,
        width: wide - 4,
        top: top,
        height: _lane - 6,
        child: Semantics(
          button: true,
          selected: chosen,
          label: '${j.customer}, ${j.what}',
          excludeSemantics: true,
          onTap: () => widget.onPick(j),
          child: RawGestureDetector(
            behavior: HitTestBehavior.opaque,
            gestures: <Type, GestureRecognizerFactory>{
              TapGestureRecognizer: GestureRecognizerFactoryWithHandlers<TapGestureRecognizer>(TapGestureRecognizer.new, (r) => r.onTap = () => widget.onPick(j)),
              // a block follows the finger at once, before the page would scroll
              PanGestureRecognizer: GestureRecognizerFactoryWithHandlers<PanGestureRecognizer>(PanGestureRecognizer.new, (r) => r
                ..gestureSettings = const DeviceGestureSettings(touchSlop: 3)
                ..dragStartBehavior = DragStartBehavior.down
                ..onStart = (d) {
                  final box = _board.currentContext!.findRenderObject()! as RenderBox, p = box.globalToLocal(d.globalPosition);
                  widget.onPick(j);
                  setState(() {
                    _held = Offset((p.dx - left).clamp(0, wide), (p.dy - top).clamp(0, _lane));
                    _at = _start = p;
                    _from = d.globalPosition;
                  });
                }
                ..onUpdate = (d) {
                  // by how far the finger went, not by where the board is now: words above it may take another line meanwhile
                  if (_held == null || _from == null) return;
                  final p = _start! + (d.globalPosition - _from!);
                  setState(() => _at = p);
                  final k = ((p.dx - _held!.dx) / col).round().clamp(0, days.length - 1);
                  var line = 0;
                  for (final (i, t) in tops.indexed) { if (p.dy >= t) line = i; }
                  widget.onMove(j, days[k].on, rows[line].who);
                }
                ..onEnd = ((_) => setState(() => _held = _at = null))
                ..onCancel = (() { if (mounted) setState(() => _held = _at = null); })),
            },
            child: AnimatedContainer(
              duration: const Duration(milliseconds: 120),
              padding: EdgeInsets.symmetric(horizontal: col < 60 ? 5 : 9),
              alignment: Alignment.centerLeft,
              decoration: BoxDecoration(color: chosen ? (widget.clash ? OfficeColors.careLight : OfficeColors.ink) : const Color(0xFFE3D8C8), borderRadius: BorderRadius.circular(13), border: chosen && widget.clash ? Border.all(color: OfficeColors.care, width: 1.5) : null),
              child: Text(j.customer, maxLines: 2, overflow: TextOverflow.ellipsis, style: TextStyle(fontSize: col < 60 ? 12 : 14, height: 1.1, fontWeight: FontWeight.w600, color: chosen && !widget.clash ? OfficeColors.paper : OfficeColors.ink)),
            ),
          ),
        ),
      );
}
