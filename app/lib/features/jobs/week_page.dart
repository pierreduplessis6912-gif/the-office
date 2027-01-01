// The week, who is where (docs/decisions/jobs-week.md; drawn 2026-12-31): slide a job to another day or another person, and the page says at once what is in the way: somebody is off, or at another customer, or it rains on work outside. Nothing is planned before "Plan it", which is held and approved like any change.
import 'package:flutter/material.dart';

import '../../core/office_theme.dart';
import '../../core/plain_words.dart';
import '../../core/records_changed.dart';
import '../../core/ui/approval_here.dart';
import '../../data/jobs_week.dart';
import '../../data/weather.dart' show longDay;
import '../../engine/engine_api.dart';
import '../../engine/job_page.dart' show openJob;
import 'week_board.dart';

class WeekList extends StatefulWidget {
  const WeekList({super.key, required this.api});
  final EngineApi api;

  @override
  State<WeekList> createState() => _WeekListState();
}

class _WeekListState extends State<WeekList> with ReloadOnChange<WeekList> {
  JobsWeek? _w;
  String? _from, _on, _said;
  bool _failed = false, _busy = false;
  WeekJob? _job;
  WeekPerson? _who;

  @override
  void initState() {
    super.initState();
    _read();
  }

  @override
  void reload() => _read();

  Future<void> _read() async {
    final asked = _from, w = await readJobsWeek(widget.api, asked);
    if (!mounted || asked != _from) return;
    setState(() {
      _failed = w == null;
      if (w != null) _w = w;
      if (_job != null && w != null && ![...w.jobs, ...w.noDay].any((j) => j.id == _job!.id)) _clear();
    });
  }

  void _clear() => _job = _on = _who = null;

  void _go(int weeks) {
    setState(() {
      _from = addDays(_w!.from, 7 * weeks);
      _said = null;
      _clear();
    });
    _read();
  }

  void _pick(WeekJob j) {
    if (_busy || _job?.id == j.id) return;
    final w = _w!;
    setState(() {
      _said = null;
      _job = j;
      _who = w.people.firstWhere((p) => p.id == j.assigneeId, orElse: () => w.people.last);
      _on = j.days.isNotEmpty ? j.days.first : null;
    });
    if (j.days.isEmpty) _best();
  }

  bool get _moved => _job != null && (_on != (_job!.days.isEmpty ? null : _job!.days.first) || _who?.id != _job!.assigneeId);

  /// The first spot of this week where nothing is in the way: with whoever has it first, then with anybody.
  void _best() {
    final w = _w!, j = _job!, mine = w.people.where((p) => p.id != null).toList()..sort((a, b) => (a.id == j.assigneeId ? 0 : 1) - (b.id == j.assigneeId ? 0 : 1));
    for (final p in <WeekPerson>[...mine, w.people.last]) {
      for (final d in w.days) {
        if (isWeekend(d.on) && !j.weekends || inTheWay(w, j, p, d.on) != null) continue;
        return setState(() { _who = p; _on = d.on; _said = null; });
      }
    }
    final next = w.days.where((d) => d.on.compareTo(w.today) >= 0 && !isWeekend(d.on)).firstOrNull;
    setState(() {
      _on ??= next?.on ?? w.days.first.on;
      _said = 'Nothing is open in this week. Look at the next one.';
    });
  }

  void _step(int by) {
    final w = _w!, days = w.days.where((d) => _job!.weekends || !isWeekend(d.on)).map((d) => d.on).toList(), at = days.indexOf(_on ?? '');
    setState(() => _on = days[(at < 0 ? 0 : at + by).clamp(0, days.length - 1)]);
  }

  void _next() {
    final l = _w!.people, at = l.indexWhere((p) => p.id == _who?.id);
    setState(() => _who = l[(at + 1) % l.length]);
  }

  Future<void> _plan() async {
    final j = _job!;
    setState(() { _busy = true; _said = null; });
    final sent = await sendAndDecide(context, widget.api, 'job.schedule', <String, Object?>{'jobId': j.id, 'scheduledOn': _on, if (_who?.id != j.assigneeId) 'assigneeId': _who?.id}, 'Moved on the week');
    if (!mounted) return;
    setState(() {
      _busy = false;
      _said = sent.said;
      if (sent.approved || sent.settled) _clear();
    });
    await _read();
  }

  String _days(WeekJob j, String on) {
    final l = daysFrom(on, j.takes, j.weekends);
    return l.length == 1 ? longDay(l.first) : l.length == 2 ? '${longDay(l.first)} and ${longDay(l.last)}' : '${longDay(l.first)} to ${l.length > 7 ? dayWords(l.last) : longDay(l.last)}';
  }

  @override
  Widget build(BuildContext context) {
    final w = _w, j = _job, on = _on, who = _who;
    if (w == null) return Padding(padding: const EdgeInsets.all(20), child: Text(_failed ? 'The week could not be read. Try again.' : 'Reading…', key: const Key('week-wait'), style: const TextStyle(color: OfficeColors.quiet)));
    final way = j == null || on == null || who == null ? null : inTheWay(w, j, who, on), planned = j != null && on != null && who != null;
    final head = !planned ? 'Who is where, from ${dayWords(w.from).replaceFirst(RegExp(r' \d{4}$'), '')}' : way?.says ?? '${_days(j, on)}${who.id == null ? ', nobody on it yet' : ' with ${who.name}'}.';
    final wet = planned && j.outside && w.days.any((d) => d.workMm != null && daysFrom(on, j.takes, j.weekends).contains(d.on));
    final under = !planned ? 'Tap a job, or slide it to another day or another person.' : way != null ? 'Slide it to an open spot.' : <String>['${j.customer}: ${plain(j.what)}.', if (who.id != null) wet ? 'Dry, and ${who.name} is free.' : '${who.name} is free.'].join(' ');
    final line = MediaQuery.textScalerOf(context);
    return ListView(padding: const EdgeInsets.fromLTRB(20, 8, 20, 16), children: [
      Row(children: [
        IconButton(key: const Key('week-before'), tooltip: 'The week before', icon: const Icon(Icons.chevron_left), onPressed: _busy ? null : () => _go(-1)),
        Expanded(child: Text(w.today.compareTo(w.from) >= 0 && w.today.compareTo(addDays(w.from, 6)) <= 0 ? 'This week' : dayWords(w.from), textAlign: TextAlign.center, style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w600))),
        IconButton(key: const Key('week-after'), tooltip: 'The week after', icon: const Icon(Icons.chevron_right), onPressed: _busy ? null : () => _go(1)),
      ]),
      // always room for two lines of each: the board must not move under the finger when the words change
      ConstrainedBox(constraints: BoxConstraints(minHeight: line.scale(61)), child: Align(alignment: Alignment.bottomLeft, child: Semantics(liveRegion: true, child: Text(head, key: const Key('week-says'), style: officeFigure(size: 25).copyWith(height: 1.2))))),
      const SizedBox(height: 6),
      ConstrainedBox(constraints: BoxConstraints(minHeight: line.scale(42)), child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
        if (planned) Padding(padding: const EdgeInsets.only(top: 6, right: 9), child: Container(width: 10, height: 10, decoration: BoxDecoration(shape: BoxShape.circle, color: way == null ? OfficeColors.good : OfficeColors.ember))),
        Expanded(child: Text(under, key: const Key('week-why'), style: const TextStyle(fontSize: 15, color: OfficeColors.quiet, height: 1.35))),
      ])),
      if (_failed) const Padding(padding: EdgeInsets.only(top: 8), child: Text('This is from before: it could not be read again just now.', style: TextStyle(fontSize: 14, color: OfficeColors.care))),
      const SizedBox(height: 14),
      WeekBoard(week: w, picked: j, on: on, who: who, clash: way != null, onPick: _pick, onMove: (job, day, p) => setState(() { _job = job; _on = day; _who = p; })),
      if (_said != null) Padding(padding: const EdgeInsets.only(top: 8), child: Text(_said!, key: const Key('week-said'), style: const TextStyle(fontSize: 15, height: 1.35))),
      if (planned) ...[
        const SizedBox(height: 8),
        Wrap(spacing: 6, crossAxisAlignment: WrapCrossAlignment.center, children: [
          IconButton(key: const Key('week-earlier'), tooltip: 'A day earlier', icon: const Icon(Icons.arrow_back), onPressed: _busy ? null : () => _step(-1)),
          IconButton(key: const Key('week-later'), tooltip: 'A day later', icon: const Icon(Icons.arrow_forward), onPressed: _busy ? null : () => _step(1)),
          TextButton(key: const Key('week-person'), onPressed: _busy ? null : _next, child: const Text('Somebody else')),
          TextButton(key: const Key('week-best'), onPressed: _busy ? null : _best, child: const Text('Best day')),
        ]),
        const SizedBox(height: 6),
        FilledButton(key: const Key('week-plan'), style: FilledButton.styleFrom(minimumSize: const Size.fromHeight(52)), onPressed: _busy || !_moved || (way?.past ?? false) ? null : _plan, child: Text(_busy ? 'One moment…' : way == null ? 'Plan it' : 'Plan it anyway')),
        Row(children: [
          Expanded(child: TextButton(key: const Key('week-leave'), onPressed: _busy ? null : () => setState(_clear), child: Text(_moved ? 'Put it back' : 'Leave it'))),
          Expanded(child: TextButton(key: const Key('week-open'), onPressed: _busy ? null : () => openJob(context, widget.api, j.id), child: const Text('Open the job'))),
        ]),
      ],
      if (w.noDay.any((n) => n.id != j?.id)) ...[
        const SizedBox(height: 18),
        const Text('No day yet', style: TextStyle(fontSize: 15, fontWeight: FontWeight.w600, color: OfficeColors.quiet)),
        const SizedBox(height: 8),
        Wrap(spacing: 8, runSpacing: 4, children: [for (final n in w.noDay) if (n.id != j?.id) ActionChip(key: Key('week-noday-${n.id}'), label: Text('${n.customer}: ${n.what}', overflow: TextOverflow.ellipsis), onPressed: _busy ? null : () => _pick(n))]),
        if (w.more > 0) Text('And ${w.more} more, under All jobs.', style: const TextStyle(fontSize: 14, color: OfficeColors.quiet)),
      ],
    ]);
  }
}
