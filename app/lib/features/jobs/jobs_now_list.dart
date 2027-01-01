// The first page of Jobs (docs/decisions/jobs-now.md; drawn 2026-12-31): what needs an answer, what is late, and what is on today, each job a card with ONE question to tap. The whole list of jobs is the next one along.
import 'package:flutter/material.dart';

import '../../core/office_theme.dart';
import '../../core/plain_words.dart';
import '../../core/records_changed.dart';
import '../../core/ui/approval_here.dart';
import '../../core/ui/days_field.dart';
import '../../core/ui/room_page.dart' show RoomActions, openForm;
import '../../core/ui/segments.dart';
import '../../data/jobs_now.dart';
import '../../engine/engine_api.dart';
import '../../engine/job_actions.dart' show workIsDone;
import '../../engine/job_form.dart';
import '../../engine/job_page.dart' show openJob;

class JobsNowList extends StatefulWidget {
  const JobsNowList({super.key, required this.api});
  final EngineApi api;

  @override
  State<JobsNowList> createState() => _JobsNowListState();
}

const List<String> _numbers = <String>['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten'];

class _JobsNowListState extends State<JobsNowList> with ReloadOnChange<JobsNowList> {
  JobsNow? _now;
  bool _failed = false, _chose = false;
  int _at = 0;
  int? _busy;
  String? _said;

  @override
  void initState() {
    super.initState();
    _read();
  }

  @override
  void reload() => _read();

  Future<void> _read() async {
    JobsNow? n;
    try {
      final r = await (widget.api as JobsNowApi).jobsNow();
      n = parseJobsNow(r.status, r.body);
    } catch (_) {
      n = null;
    }
    if (!mounted) return;
    setState(() {
      _failed = n == null;
      _now = n ?? _now;
      // begins where there is something: a day with nothing to answer opens on today
      if (!_chose && n != null) _at = n.asks > 0 ? 0 : n.todays > 0 ? 2 : n.lates > 0 ? 1 : 0;
    });
  }

  Future<void> _do(JobNow j) async {
    if (_busy != null) return;
    setState(() {
      _busy = j.jobId;
      _said = null;
    });
    String? said;
    if (j.act == 'finished') {
      said = (await workIsDone(context, widget.api, j.jobId, said: 'Finished, from the Jobs page')).said;
    } else if (j.act == 'day') {
      final days = await askDays(context);
      if (days != null && mounted) said = (await sendAndDecide(context, widget.api, 'job.schedule', <String, Object?>{'jobId': j.jobId, ...days}, 'The days of the job')).said;
    } else if (!await openJob(context, widget.api, j.jobId)) {
      said = 'The job could not be read. Try again.';
    }
    if (!mounted) return;
    setState(() {
      _busy = null;
      _said = said;
    });
    await _read();
  }

  Future<void> _look(JobNow j) async {
    if (!await openJob(context, widget.api, j.jobId) && mounted) setState(() => _said = 'The job could not be read. Try again.');
    if (mounted) await _read();
  }

  String _title(JobsNow n) {
    String of(int k) => k < _numbers.length ? _numbers[k] : '$k';
    return switch (_at) {
      0 => n.asks == 0 ? 'Nothing to answer' : n.asks == 1 ? 'One job needs an answer' : '${of(n.asks)} jobs need an answer',
      1 => n.lates == 0 ? 'Nothing is late' : n.lates == 1 ? 'One job is late' : '${of(n.lates)} jobs are late',
      _ => n.todays == 0 ? 'No jobs today' : n.todays == 1 ? 'One job today' : '${of(n.todays)} jobs today',
    };
  }

  static String _button(String act) => switch (act) { 'finished' => 'Finished?', 'came' => 'It came', 'day' => 'New day', 'snag' => 'The snag', _ => 'Open' };

  @override
  Widget build(BuildContext context) {
    final n = _now;
    return RefreshIndicator(
      onRefresh: _read,
      child: ListView(padding: const EdgeInsets.fromLTRB(20, 10, 20, 24), children: [
        if (n == null)
          Text(_failed ? 'The jobs could not be read. Pull down to try again.' : 'Reading…', key: const Key('jobs-now-wait'), style: const TextStyle(color: OfficeColors.quiet))
        else ...[
          Text(_title(n), key: const Key('jobs-now-title'), style: officeFigure(size: 29)),
          const SizedBox(height: 14),
          RoomActions([('New job', () => openForm(context, (close) => JobForm(api: widget.api, onClose: () { close(); _read(); })))]),
          Segments(keys: 'jobs-now', names: <String>['To answer ${n.asks}', 'Late ${n.lates}', 'Today ${n.todays}'], at: _at, onPick: (i) => setState(() { _chose = true; _at = i; _said = null; })),
          const SizedBox(height: 14),
          if (_said != null) Padding(padding: const EdgeInsets.only(bottom: 10), child: Text(_said!, key: const Key('jobs-now-said'), style: const TextStyle(fontSize: 15, height: 1.35))),
          if (_failed) const Padding(padding: EdgeInsets.only(bottom: 10), child: Text('This is from before: it could not be read again just now.', style: TextStyle(fontSize: 14, color: OfficeColors.care))),
          for (final j in switch (_at) { 0 => n.ask, 1 => n.late, _ => n.today }) _card(j),
          if (n.open > 0) Padding(padding: const EdgeInsets.only(top: 8), child: Text('${n.open} open in all. The rest is under All jobs.', style: const TextStyle(fontSize: 14, color: OfficeColors.quiet))),
        ],
      ]),
    );
  }

  Widget _card(JobNow j) => Container(
        key: Key('job-now-${j.jobId}'),
        margin: const EdgeInsets.only(bottom: 10),
        decoration: BoxDecoration(color: OfficeColors.paper, borderRadius: BorderRadius.circular(22), border: Border.all(color: OfficeColors.line)),
        child: InkWell(
          borderRadius: BorderRadius.circular(22),
          onTap: () => _look(j),
          child: Padding(
            padding: const EdgeInsets.fromLTRB(18, 14, 14, 14),
            child: Row(children: [
              Expanded(
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text(j.customer, style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w600, height: 1.25)),
                  Text(<String>[plain(j.what), if (j.who != null) j.who!].join(', '), maxLines: 3, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 15, color: OfficeColors.quiet, height: 1.35)),
                  const SizedBox(height: 8),
                  Container(padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 3), decoration: BoxDecoration(color: j.care ? OfficeColors.careLight : const Color(0xFFE0ECE4), borderRadius: BorderRadius.circular(9)), child: Text(j.badge, style: TextStyle(fontSize: 14, fontWeight: FontWeight.w600, color: j.care ? OfficeColors.care : OfficeColors.good))),
                ]),
              ),
              const SizedBox(width: 12),
              FilledButton(
                key: Key('job-now-do-${j.jobId}'),
                style: FilledButton.styleFrom(backgroundColor: OfficeColors.chosen, foregroundColor: OfficeColors.ink, minimumSize: const Size(48, 48), padding: const EdgeInsets.symmetric(horizontal: 17)),
                onPressed: _busy != null ? null : () => _do(j),
                child: Text(_busy == j.jobId ? '…' : _button(j.act), style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w600)),
              ),
            ]),
          ),
        ),
      );
}
