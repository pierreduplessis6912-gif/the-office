// THE WORK IS DONE, wherever that is said (docs/decisions/stock-line.md, "Done asks what became of the material"). Pierre, 2026-12-30: "work can get done without delivery received, this is a gap, because the whole loading of stock and returning of stock for a job gets bypassed".
// The engine takes it at once when all of the material is accounted for. When it is not, each thing is asked here: it came, it was got elsewhere, or the job did without. When the work is done, what came back is asked straight away.
import 'package:flutter/material.dart';

import '../../core/office_theme.dart';
import '../../core/page_scope.dart';
import '../../core/plain_words.dart';
import '../../core/records_changed.dart';
import '../../core/ui/approval_here.dart';
import '../../core/ui/crumb.dart';
import '../../core/ui/stock_track.dart';
import '../../data/stock_line.dart';
import '../../engine/engine_api.dart';
import 'stock_acts.dart';

typedef Unsaid = ({List<ShortLine> lines, bool mayReceive, bool maySource, bool out});

Future<Unsaid?> _unsaid(EngineApi api, int jobId) async {
  try {
    final r = await api.read('/engine/stock/line?job=$jobId');
    return parseUnsaid(r.status, r.body);
  } catch (_) {
    return null;
  }
}

/// Marks a job done. The answer is what came of it, as for any other change.
Future<Sent> workIsDone(BuildContext context, EngineApi api, int jobId, {String said = 'The work is done'}) async {
  var sent = await sendAndDecide(context, api, 'job.complete', <String, Object?>{'jobId': jobId}, said, keepsInput: true);
  if (sent.refused == 'material_open' && context.mounted) {
    final open = await _unsaid(api, jobId);
    if (open == null || open.lines.isEmpty || !context.mounted) return sent;
    sent = await Navigator.of(context).push<Sent>(MaterialPageRoute<Sent>(builder: (_) => WorkDonePage(api: api, jobId: jobId, open: open, said: said))) ?? const Sent();
  }
  if (sent.approved && context.mounted && (await _unsaid(api, jobId))?.out == true && context.mounted) await whatCameBack(context, api, jobId);
  return sent;
}

class WorkDonePage extends StatefulWidget {
  const WorkDonePage({super.key, required this.api, required this.jobId, required this.open, required this.said});
  final EngineApi api;
  final int jobId;
  final Unsaid open;
  final String said;

  @override
  State<WorkDonePage> createState() => _WorkDonePageState();
}

class _WorkDonePageState extends State<WorkDonePage> with ReloadOnChange<WorkDonePage> {
  late Unsaid _open = widget.open;
  final Set<int> _without = <int>{};
  bool _busy = false;
  String? _problem;
  static const TextStyle _quiet = TextStyle(fontSize: 14, color: OfficeColors.quiet);

  @override
  void reload() => _read();

  Future<void> _read() async {
    final now = await _unsaid(widget.api, widget.jobId);
    if (mounted && now != null) setState(() => _open = now);
  }

  Future<void> _then(Future<void> Function() act) async {
    await act();
    await _read();
  }

  Iterable<ShortLine> get _left => _open.lines.where((l) => !_without.contains(l.of.itemId));

  Future<void> _done() async {
    setState(() {
      _busy = true;
      _problem = null;
    });
    final still = _open.lines.map((l) => l.of.itemId).toSet(), without = _without.where(still.contains).toList();
    final sent = await sendAndDecide(context, widget.api, 'job.complete', <String, Object?>{'jobId': widget.jobId, if (without.isNotEmpty) 'without': without}, widget.said, keepsInput: true);
    if (!mounted) return;
    if (sent.settled || sent.waiting) return Navigator.of(context).pop(sent);
    if (sent.refused == 'material_open') await _read();
    if (mounted) setState(() {
      _busy = false;
      _problem = sent.problem;
    });
  }

  /// One order, or what was never ordered, with what it holds for this job.
  Widget _part(int? orderId, List<ShortLine> lines) {
    final l = lines.first, waits = lines.any((x) => !_without.contains(x.of.itemId));
    return Container(
      padding: const EdgeInsets.symmetric(vertical: 14),
      decoration: const BoxDecoration(border: Border(bottom: BorderSide(color: OfficeColors.line))),
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Text(orderId == null ? 'Never ordered' : '${l.supplier ?? 'The supplier'}, order ${l.number ?? orderId}', style: officeFigure(size: 20)),
        if (orderId != null) Text(l.expectedOn == null ? 'Nobody has said that it came' : 'Due ${plain(l.expectedOn!)}. Nobody has said that it came', style: _quiet),
        if (orderId != null && waits && _open.mayReceive) Padding(padding: const EdgeInsets.only(top: 10), child: Align(alignment: Alignment.centerLeft, child: OutlinedButton(key: Key('done-came-$orderId'), onPressed: _busy ? null : () => _then(() => itCame(context, widget.api, orderId)), child: const Text('It came')))),
        for (final x in lines) _line(x),
      ]),
    );
  }

  Widget _line(ShortLine x) {
    final id = x.of.itemId, off = _without.contains(id);
    return Padding(
      padding: const EdgeInsets.only(top: 12),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text(plain(x.of.name)),
        Text(amountInFull(x.of.milli, x.of.unit, x.of.pack), style: const TextStyle(fontWeight: FontWeight.w600)),
        if (off) const Text('The job did without it', style: _quiet),
        Wrap(spacing: 4, children: [
          if (!off && _open.maySource) TextButton(key: Key('done-else-$id'), style: TextButton.styleFrom(padding: const EdgeInsets.only(right: 14)), onPressed: _busy ? null : () => _then(() => gotLocally(context, widget.api, widget.jobId, x.of)), child: const Text('Got it elsewhere')),
          TextButton(key: Key('done-without-$id'), style: TextButton.styleFrom(padding: const EdgeInsets.only(right: 14)), onPressed: _busy ? null : () => setState(() => off ? _without.remove(id) : _without.add(id)), child: Text(off ? 'Change that' : 'Not used')),
        ]),
      ]),
    );
  }

  @override
  Widget build(BuildContext context) {
    final by = <int?, List<ShortLine>>{};
    for (final l in _open.lines) {
      (by[l.ordered ? l.of.orderId : null] ??= <ShortLine>[]).add(l);
    }
    final n = _left.map((l) => l.of.itemId).toSet().length;
    return PageTag(kind: 'job', id: widget.jobId, label: 'The work is done', child: Scaffold(
      backgroundColor: OfficeColors.daylight,
      body: SafeArea(
        bottom: false,
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Padding(padding: const EdgeInsets.fromLTRB(20, 12, 20, 0), child: Crumb(path: const <String>['Back', 'The work is done'], onBack: (_) => Navigator.of(context).maybePop())),
          Expanded(
            child: ListView(padding: const EdgeInsets.fromLTRB(20, 10, 20, 88), children: [
              Text('Did this get to the job?', style: officeFigure(size: 26)),
              const Padding(padding: EdgeInsets.only(top: 4), child: Text('The books still say that it never came. Say what happened, so that your stock and what the job cost are right.', style: _quiet)),
              if (_open.lines.isEmpty) const Padding(padding: EdgeInsets.only(top: 16), child: Text('All of the material is accounted for.', key: Key('done-all'))),
              for (final e in by.entries) _part(e.key, e.value),
              if (_problem != null) Padding(padding: const EdgeInsets.only(top: 12), child: Text(_problem!, key: const Key('done-problem'), style: const TextStyle(color: OfficeColors.care))),
            ]),
          ),
          NextButton(words: _busy ? 'One moment…' : n > 0 ? 'Still to say: $n ${n == 1 ? 'thing' : 'things'}' : 'The work is done', onTap: _busy || n > 0 ? null : _done),
        ]),
      ),
    ));
  }
}
