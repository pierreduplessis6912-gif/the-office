// The jobs room: the open jobs as the engine lists them (GET /engine/jobs), grouped for reading: overdue, this week, later, and the ones with no date yet. It only READS; a job is made, moved, given to
// someone or cancelled through a held proposal the person approves. "Overdue" is the engine's own flag; the groups are only where a row is shown, nothing here changes a date.
import 'dart:async';

import 'package:flutter/material.dart';

import '../core/records_changed.dart';
import '../core/ui/where.dart';
import '../data/job_days.dart';
import '../data/place.dart';
import '../slice_model.dart' show randFromMinor;
import 'assistant_model.dart';
import 'engine_api.dart';
import 'job_page.dart';
import 'job_actions.dart';
import 'job_form.dart';

class JobsRoom extends StatefulWidget {
  final EngineApi api;
  final DateTime Function()? clock;
  const JobsRoom({super.key, required this.api, this.clock});

  @override
  State<JobsRoom> createState() => _JobsRoomState();
}

class _JobsRoomState extends State<JobsRoom> with ReloadOnChange<JobsRoom> {
  @override
  void reload() => _load();

  List<JobEntry> _rows = <JobEntry>[];
  bool _loading = true;
  bool _failed = false;
  bool _adding = false;
  bool _showDone = false;

  /// Every overdue job, not only the newest two: a long tail of them must not push today's work out of sight (Pierre, 2026-12-29: his job was number 57 of 76).
  bool _allLate = false;
  final TextEditingController _find = TextEditingController();
  /// What the engine found for the words in the box, over every job there is, finished and cancelled ones too. The list on the screen may be a part of them (Pierre, 2026-12-30: his job was not in it, and the box said that there was none).
  List<JobEntry>? _found;
  Timer? _soon;
  static const int _lateShown = 2;
  String? _said;

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void dispose() {
    _soon?.cancel();
    _find.dispose();
    super.dispose();
  }

  /// Every word that was typed is in the customer, the work, the place or the reference.
  bool _fits(JobEntry j) {
    final hay = '${j.customer} ${j.description} ${j.place?.address ?? j.site} ${j.reference} ${j.assignee}'.toLowerCase();
    return _find.text.toLowerCase().split(RegExp(r'\s+')).every(hay.contains);
  }

  void _typed(String words) {
    _soon?.cancel();
    setState(() => _found = null);
    if (words.trim().isNotEmpty) _soon = Timer(const Duration(milliseconds: 350), () => _look(words));
  }

  Future<void> _look(String words) async {
    List<JobEntry>? got;
    try {
      final r = await widget.api.read('/engine/jobs?status=any&text=${Uri.encodeQueryComponent(words.trim())}');
      got = parseJobList(r.status, r.body);
    } catch (_) {
      got = null;
    }
    if (mounted && _find.text == words) setState(() => _found = got ?? <JobEntry>[]);
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _failed = false;
    });
    List<JobEntry>? rows;
    try {
      final response = await widget.api.jobs(status: _showDone ? 'done' : null);
      rows = parseJobList(response.status, response.body);
    } catch (_) {
      rows = null;
    }
    if (!mounted) return;
    setState(() {
      _rows = rows ?? <JobEntry>[];
      _failed = rows == null;
      _loading = false;
    });
  }

  String _day(DateTime d) {
    String two(int n) => n.toString().padLeft(2, '0');
    return '${d.year.toString().padLeft(4, '0')}-${two(d.month)}-${two(d.day)}';
  }

  Widget _row(JobEntry j) {
    const grey = TextStyle(fontSize: 12, color: Color(0xFF6B625B));
    return InkWell(onTap: () => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => JobPage(api: widget.api, job: j))), child: Card(
      key: Key('job-row-${j.id}'),
      child: Padding(
        padding: const EdgeInsets.all(12),
        child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text('${j.customer} · ${j.description}', style: const TextStyle(fontWeight: FontWeight.w600)),
              if (j.place != null || j.site.isNotEmpty) MapAddress(j.place ?? Place(address: j.site), key: Key('job-address-${j.id}'), style: grey),
              if (j.assignee.isNotEmpty) Text('With ${j.assignee}', style: grey),
              if (j.reference.isNotEmpty) Text('Ref ${j.reference}', style: grey),
              for (final s in j.openSnagList) Text('Snag: ${s.note}', key: Key('job-snag-${s.id}'), style: const TextStyle(fontSize: 12, color: Color(0xFF8A4B08))),
              if (j.linked > 0) Text('Quoted ${randFromMinor(j.quotedMinor)} · Invoiced ${randFromMinor(j.invoicedMinor)} · Paid ${randFromMinor(j.paidMinor)} · Spent ${randFromMinor(j.spentMinor)} · Left over ${randFromMinor(j.leftOverMinor)}', key: Key('job-money-${j.id}'), style: grey),
            ]),
          ),
          Column(crossAxisAlignment: CrossAxisAlignment.end, children: [
            if (jobActionsFor(j).isNotEmpty)
              PopupMenuButton<JobAction>(
                key: Key('job-menu-${j.id}'),
                tooltip: 'Do something with this job',
                onSelected: (a) async {
                  final said = await runJobAction(context, widget.api, j, a);
                  if (said != null && mounted) setState(() => _said = said);
                },
                itemBuilder: (_) => [for (final a in jobActionsFor(j)) PopupMenuItem<JobAction>(key: Key('job-menu-${j.id}-${a.name}'), value: a, child: Text(jobActionLabel(a)))],
              ),
            Text(j.scheduledOn.isEmpty ? 'No date yet' : jobDaysWords(j.scheduledOn, j.endsOn, year: false), key: Key('job-days-${j.id}'), style: j.overdue ? const TextStyle(color: Color(0xFF8A4B08), fontWeight: FontWeight.w600) : null),
            if (j.overdue) const Text('Overdue', style: TextStyle(fontSize: 12, color: Color(0xFF8A4B08))),
          ]),
        ]),
      ),
    ));
  }

  List<Widget> _group(String key, String title, List<JobEntry> rows) {
    if (rows.isEmpty) return <Widget>[];
    return <Widget>[
      Padding(padding: const EdgeInsets.only(top: 12, bottom: 4), child: Text(title, key: Key('jobs-group-$key'), style: const TextStyle(fontWeight: FontWeight.w600, color: Color(0xFF6B625B)))),
      for (final j in rows) _row(j),
    ];
  }

  @override
  Widget build(BuildContext context) {
    if (_adding) return JobForm(key: const ValueKey<String>('job-form'), api: widget.api, onClose: () { setState(() => _adding = false); _load(); }, clock: widget.clock);
    final today = (widget.clock ?? DateTime.now)();
    final from = _day(today), to = _day(today.add(const Duration(days: 6)));
    final finding = _find.text.trim().isNotEmpty, here = finding ? _rows.where(_fits).toList() : _rows, has = here.map((j) => j.id).toSet(), rows = <JobEntry>[...here, if (finding) for (final j in _found ?? const <JobEntry>[]) if (has.add(j.id)) j];
    final ended = finding && !_showDone ? rows.where((j) => j.status != 'open').toList() : const <JobEntry>[], open = ended.isEmpty ? rows : rows.where((j) => j.status == 'open').toList();
    final overdue = (open.where((j) => j.overdue).toList()..sort((a, b) => b.scheduledOn.compareTo(a.scheduledOn)));   // the newest first
    final late = _allLate || finding || overdue.length <= _lateShown + 1 ? overdue : overdue.take(_lateShown).toList();
    final fix = open.where((j) => j.workDone).toList();   // done and invoiced, with something still to put right: never lost under the rest
    final week = open.where((j) => !j.workDone && !j.overdue && j.scheduledOn.isNotEmpty && j.scheduledOn.compareTo(to) <= 0).toList();
    final later = open.where((j) => !j.workDone && !j.overdue && j.scheduledOn.isNotEmpty && j.scheduledOn.compareTo(to) > 0).toList();
    final undated = open.where((j) => !j.workDone && j.scheduledOn.isEmpty).toList();
    Widget body;
    if (_loading) {
      body = const Padding(padding: EdgeInsets.all(12), child: Text('Reading…', style: TextStyle(color: Color(0xFF6B625B))));
    } else if (_failed) {
      body = const Padding(padding: EdgeInsets.all(12), child: Text('The jobs could not be read. Try again.', key: Key('jobs-error')));
    } else if (_rows.isEmpty) {
      body = Padding(padding: const EdgeInsets.all(12), child: Text(_showDone ? 'No done jobs.' : 'No open jobs.', key: const Key('jobs-empty')));
    } else if (rows.isEmpty) {
      body = Padding(padding: const EdgeInsets.all(12), child: Text(_found == null ? 'Looking through every job…' : 'No job fits that, finished and cancelled ones too.', key: const Key('jobs-none-fit')));
    } else if (_showDone) {
      body = Column(crossAxisAlignment: CrossAxisAlignment.start, children: [const SizedBox(height: 8), for (final j in rows) _row(j)]);
    } else {
      body = Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        ..._group('fix', 'Work done, still to fix', fix),
        ..._group('overdue', overdue.length > late.length ? 'Overdue, the newest ${late.length} of ${overdue.length}' : 'Overdue', late),
        if (overdue.length > late.length) TextButton(key: const Key('jobs-all-late'), style: TextButton.styleFrom(padding: EdgeInsets.zero), onPressed: () => setState(() => _allLate = true), child: Text('See all ${overdue.length} overdue jobs')),
        ..._group('week', 'This week', week),
        ..._group('later', 'Later', later),
        ..._group('undated', 'No date yet', undated),
        ..._group('ended', 'Done or cancelled', ended),
      ]);
    }
    return SafeArea(
      child: ListView(padding: const EdgeInsets.fromLTRB(20, 12, 20, 88), children: [
        Row(children: [
          ActionChip(key: const Key('jobs-add'), avatar: const Icon(Icons.add), label: const Text('New job'), onPressed: () => setState(() => _adding = true)),
          const Spacer(),
          IconButton(key: const Key('jobs-refresh'), tooltip: 'Check again', icon: const Icon(Icons.refresh), onPressed: _loading ? null : _load),
        ]),
        Wrap(spacing: 8, children: [
          ChoiceChip(key: const Key('jobs-show-open'), label: const Text('Open'), selected: !_showDone, onSelected: (_) { setState(() => _showDone = false); _load(); }),
          ChoiceChip(key: const Key('jobs-show-done'), label: const Text('Done'), selected: _showDone, onSelected: (_) { setState(() => _showDone = true); _load(); }),
        ]),
        if (_rows.length > 8 && !_loading) TextField(key: const Key('jobs-find'), controller: _find, onChanged: _typed, decoration: const InputDecoration(hintText: 'A customer, an address or the work', prefixIcon: Icon(Icons.search))),
        if (_said != null) Padding(padding: const EdgeInsets.only(top: 8), child: Text(_said!, key: const Key('jobs-said'))),
        body,
      ]),
    );
  }
}
