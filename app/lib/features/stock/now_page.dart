// Stock, opening on what needs doing (docs/decisions/stock-line.md). Pierre, 2026-12-29: "the ordering of stock, the receiving of stock the issuing of stock, all of it feels disjointed"; and of this way: "ties everything together". The line on top, then each thing to do with one button, then every job and where its material stands. The red button always names the next thing.
import 'package:flutter/material.dart';

import '../../core/office_theme.dart';
import '../../core/plain_words.dart';
import '../../core/records_changed.dart';
import '../../core/ui/stock_track.dart';
import '../../data/job_days.dart';
import '../../data/stock_line.dart';
import '../../engine/engine_api.dart';
import '../../engine/job_page.dart' show openJob;
import '../../engine/record_page.dart' show RecordPage;
import 'order_page.dart';
import 'short_page.dart';
import 'stage_page.dart';
import 'stock_acts.dart';

String namesOf(List<String> who, {bool shelf = false}) {
  final all = <String>[...who.take(3), if (who.length > 3) '${who.length - 3} more', if (shelf) 'your shelf'];
  return all.length < 2 ? all.join() : '${all.sublist(0, all.length - 1).join(', ')} and ${all.last}';
}

/// Where one job's material stands, in words.
String standsWords(JobMaterial j) => j.done
    ? 'Finished. Did anything come back?'
    : switch (j.stands) {
        Stage.order => '${j.at(Stage.order).length} still to order',
        Stage.way => '${j.at(Stage.way).length} on the way',
        Stage.here => 'Everything is here',
        Stage.out => j.lines.any((l) => l.assumed) ? 'With the job' : 'Loaded',
      };

class StockNow extends StatefulWidget {
  const StockNow({super.key, required this.api});
  final EngineApi api;

  @override
  State<StockNow> createState() => _StockNowState();
}

class _StockNowState extends State<StockNow> with ReloadOnChange<StockNow> {
  StockLine? _l;
  bool _failed = false;
  static const TextStyle _quiet = TextStyle(fontSize: 14, color: OfficeColors.quiet);

  @override
  void initState() {
    super.initState();
    _read();
  }

  @override
  void reload() => _read();

  Future<void> _read() async {
    StockLine? l;
    try {
      final r = await widget.api.read('/engine/stock/line');
      l = parseStockLine(r.status, r.body);
    } catch (_) {}
    if (mounted) setState(() {
      _l = l ?? _l;
      _failed = l == null;
    });
  }

  ({String head, String under, String button, String next, VoidCallback go})? _task(StockTask t) {
    final l = _l!, api = widget.api, id = t.id, order = t.number == null ? 'the order' : 'order ${t.number}';
    return switch (t.kind) {
      'send' when id != null => (head: '${order[0].toUpperCase()}${order.substring(1)} is ready', under: 'Not sent to ${t.supplier} yet.', button: 'Send it', next: 'Send $order to ${t.supplier}', go: () async { await sendOrder(context, api, id); await _read(); }),
      'arrived' when id != null && l.mayReceive => (
          head: switch (t.due) { 'today' => '${t.supplier} delivers today', 'late' => '${t.supplier} is late', _ => 'Waiting for ${t.supplier}' },
          under: '${order[0].toUpperCase()}${order.substring(1)}, for ${namesOf(t.forWho, shelf: t.shelf)}.${t.due == 'late' && t.on != null ? ' It was due ${plain(t.on!)}.' : ''}',
          button: 'It came', next: 'The ${t.supplier} delivery came', go: () => itCame(context, api, id)),
      'short' => (head: '${t.customer}, ${t.on == null ? 'no day yet' : _day(t.on!)}', under: 'Not here: ${namesOf(<String>[for (final n in t.forWho) plain(n)])}.${t.local == 0 ? '' : t.local == t.things ? ' Get it locally.' : ' Get some of it locally.'}', button: 'See it', next: 'What is missing for the jobs', go: () => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => ShortPage(api: api)))),
      'hand' when id != null && l.mayMove => (head: '${namesOf(<String>[for (final n in t.forWho) plain(n)])} ${t.forWho.length == 1 ? 'is' : 'are'} here for ${t.customer}', under: 'Invoice #${t.number ?? id}. Not handed over yet.', button: 'Handed over', next: 'Handed over to ${t.customer}', go: () => handOver(context, api, id)),
      'order' when l.mayOrder => (head: '${t.things} ${t.things == 1 ? 'thing' : 'things'} to order', under: 'For ${namesOf(t.forWho, shelf: t.shelf)}.', button: 'Order', next: t.things == 1 ? 'Order what is needed' : 'Order all ${t.things}', go: _order),
      'back' when id != null && l.mayMove => (head: '${t.customer}\'s job is finished', under: 'Did any of the material come back?', button: 'Say what', next: 'What came back from ${t.customer}?', go: () => whatCameBack(context, api, id)),
      _ => null,
    };
  }

  String _day(String iso) {
    final now = DateTime.now(), d = DateTime.tryParse(iso), n = d == null ? null : DateTime(d.year, d.month, d.day).difference(DateTime(now.year, now.month, now.day)).inHours;
    return n == null || n < -12 || n > 36 ? jobDaysWords(iso, null, year: false) : n < 12 ? 'today' : 'tomorrow';
  }

  Future<void> _order() => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => OrderPage(api: widget.api, quoteIds: _l!.quoteIds, shelf: _l!.shelf, maybe: _l!.maybe, sales: _l!.sales)));

  Future<void> _open(JobMaterial j) async {
    if (j.jobId != null) {
      await openJob(context, widget.api, j.jobId!);
    } else if (j.quotationId ?? j.invoiceId case final int id) {
      await Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => RecordPage(api: widget.api, kind: 'document', id: id)));
    }
  }

  @override
  Widget build(BuildContext context) {
    final l = _l;
    if (l == null) return Padding(padding: const EdgeInsets.all(20), child: _failed ? Column(crossAxisAlignment: CrossAxisAlignment.start, children: [const Text('That could not be read.', key: Key('stock-now-failed')), TextButton(onPressed: _read, child: const Text('Try again'))]) : const Text('Reading…'));
    final tasks = l.tasks.map(_task).nonNulls.toList();
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      Expanded(
        child: RefreshIndicator(
          onRefresh: _read,
          child: ListView(padding: const EdgeInsets.fromLTRB(20, 12, 20, 24), children: [
            Text(tasks.isEmpty ? 'All in order' : tasks.length == 1 ? 'One thing to do' : '${tasks.length} things to do', key: const Key('stock-now-title'), style: officeFigure(size: 26)),
            StockTrack(at: <Stage, String>{for (final s in Stage.values) s: '${l.counts[s]}'}, onTap: (s) => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => StagePage(api: widget.api, stage: s, onOrder: l.mayOrder ? _order : null)))),
            if (tasks.isEmpty) Text(l.empty ? 'What accepted quotes need, what you order and what jobs take all show here.' : 'Nothing to order, receive or load just now.', style: _quiet),
            for (final (i, t) in tasks.indexed)
              Container(
                key: Key('stock-do-$i'),
                padding: const EdgeInsets.symmetric(vertical: 12),
                decoration: const BoxDecoration(border: Border(bottom: BorderSide(color: OfficeColors.line))),
                child: Row(children: [
                  Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [Text(t.head, style: const TextStyle(fontWeight: FontWeight.w600)), Text(t.under, style: _quiet)])),
                  const SizedBox(width: 12),
                  OutlinedButton(onPressed: t.go, child: Text(t.button)),
                ]),
              ),
            if (l.maybe.isNotEmpty && l.mayOrder && !l.tasks.any((t) => t.kind == 'order')) TextButton(key: const Key('stock-maybe'), style: TextButton.styleFrom(padding: const EdgeInsets.symmetric(vertical: 12), alignment: Alignment.centerLeft), onPressed: _order, child: Text('${namesOf([for (final m in l.maybe) m.customer])} said yes, but the deposit is not in. Order anyway')),
            if (l.jobs.isNotEmpty) Padding(padding: const EdgeInsets.only(top: 24, bottom: 2), child: Text('Jobs and their material', style: officeFigure(size: 20))),
            for (final j in l.jobs)
              InkWell(
                key: Key(j.snagId != null ? 'stock-snag-${j.snagId}' : 'stock-job-${j.jobId ?? (j.invoiceId == null ? 'q${j.quotationId}' : 'i${j.invoiceId}')}'),
                onTap: () => _open(j),
                child: Container(
                  padding: const EdgeInsets.symmetric(vertical: 12),
                  decoration: const BoxDecoration(border: Border(bottom: BorderSide(color: OfficeColors.line))),
                  child: Row(children: [
                    Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      Text(j.customer, style: const TextStyle(fontWeight: FontWeight.w600)),
                      Text('${plain(j.what)}${j.from == null ? '' : ', ${jobDaysWords(j.from!, j.to, year: false)}'}', style: _quiet),
                      Text(standsWords(j), style: _quiet),
                      StockSteps(j.lines),
                    ])),
                    const Icon(Icons.chevron_right, color: OfficeColors.quiet),
                  ]),
                ),
              ),
          ]),
        ),
      ),
      if (tasks.isNotEmpty) NextButton(words: tasks.first.next, onTap: tasks.first.go),
    ]);
  }
}
