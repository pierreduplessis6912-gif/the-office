// Everything that stands at one stop of the line (docs/decisions/stock-line.md): what is to be ordered, each order on the way, what is here for whom, and what is out on which job.
import 'package:flutter/material.dart';

import '../../core/office_theme.dart';
import '../../core/page_scope.dart';
import '../../core/plain_words.dart';
import '../../core/records_changed.dart';
import '../../core/ui/crumb.dart';
import '../../core/ui/stock_track.dart';
import '../../data/stock_line.dart';
import '../../engine/engine_api.dart';
import '../../engine/item_page.dart';
import '../../engine/job_page.dart' show openJob;
import '../../engine/record_page.dart' show RecordPage;
import 'stock_acts.dart';

class StagePage extends StatefulWidget {
  const StagePage({super.key, required this.api, required this.stage, this.onOrder});
  final EngineApi api;
  final Stage stage;
  final VoidCallback? onOrder;

  @override
  State<StagePage> createState() => _StagePageState();
}

class _StagePageState extends State<StagePage> with ReloadOnChange<StagePage> {
  late Stage _at = widget.stage;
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

  void _page(Widget w) => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => w));

  Widget _line(LineOf l, {String? under}) => InkWell(
        onTap: l.itemId == 0 ? null : () => _page(ItemPage(api: widget.api, itemId: l.itemId, name: l.name)),
        child: Padding(
          padding: const EdgeInsets.symmetric(vertical: 8),
          child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [Text(plain(l.name)), if (under != null) Text(under, style: _quiet)])),
            const SizedBox(width: 12),
            Text(l.words),
          ]),
        ),
      );

  Widget _group(String title, String? under, List<Widget> lines, {VoidCallback? onTap, Widget? act}) => Container(
        padding: const EdgeInsets.only(top: 12, bottom: 6),
        decoration: const BoxDecoration(border: Border(bottom: BorderSide(color: OfficeColors.line))),
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Row(children: [
            Expanded(child: InkWell(onTap: onTap, child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [Text(title, style: const TextStyle(fontWeight: FontWeight.w600)), if (under != null) Text(under, style: _quiet)]))),
            if (act != null) act,
          ]),
          ...lines,
        ]),
      );

  List<Widget> _way(StockLine l) => <Widget>[
        for (final o in l.way)
          _group(
            '${o.supplier}${o.number == null ? '' : ', order ${o.number}'}',
            '${o.expectedOn == null ? 'Ordered ${plain(o.orderedOn)}' : o.due == 'late' ? 'Late, it was due ${plain(o.expectedOn!)}' : 'Due ${plain(o.expectedOn!)}'}${o.sent ? '' : '. Not sent from here'}',
            <Widget>[for (final x in o.lines) _line(x, under: x.forWho == null ? 'For your shelf' : 'For ${x.forWho}')],
            onTap: () => _page(RecordPage(api: widget.api, kind: 'document', id: o.id)),
            act: l.mayReceive ? OutlinedButton(key: Key('way-came-${o.id}'), onPressed: () => itCame(context, widget.api, o.id), child: const Text('It came')) : null,
          ),
      ];

  List<Widget> _jobs(StockLine l) => <Widget>[
        for (final j in l.jobs)
          if (j.at(_at).isNotEmpty)
            _group(j.customer, plain(j.what), <Widget>[for (final x in j.at(_at)) _line(x, under: x.assumed ? 'Taken to be there since the job began' : null)],
                onTap: j.jobId != null ? () => openJob(context, widget.api, j.jobId!) : j.invoiceId == null ? null : () => _page(RecordPage(api: widget.api, kind: 'document', id: j.invoiceId!)),
                act: j.invoiceId != null && l.mayMove && _at != Stage.way
                    ? OutlinedButton(key: Key('stage-hand-${j.invoiceId}'), onPressed: () => handOver(context, widget.api, j.invoiceId!, all: _at == Stage.order), child: Text(_at == Stage.order ? 'They have it all' : 'Handed over'))
                    : j.jobId == null || !l.mayMove
                    ? null
                    : _at == Stage.here
                        ? OutlinedButton(key: Key('stage-load-${j.jobId}'), onPressed: () => loadTheJob(context, widget.api, j.jobId!), child: Text(j.stands == Stage.here ? 'Load it' : 'Load what is here'))
                        : _at == Stage.out
                            ? OutlinedButton(key: Key('stage-back-${j.jobId}'), onPressed: () => whatCameBack(context, widget.api, j.jobId!), child: const Text('Came back'))
                            : null),
      ];

  @override
  Widget build(BuildContext context) {
    final l = _l, rows = l == null ? const <Widget>[] : _at == Stage.way ? _way(l) : _jobs(l);
    return PageTag.room('stock_now', label: 'Stock: ${stageWords[_at]}', child: Scaffold(
      backgroundColor: OfficeColors.daylight,
      body: SafeArea(
        child: ListView(padding: const EdgeInsets.fromLTRB(20, 12, 20, 88), children: [
          Crumb(path: <String>['Stock', stageWords[_at]!], onBack: (_) => Navigator.of(context).maybePop()),
          if (l == null) Padding(padding: const EdgeInsets.only(top: 12), child: Text(_failed ? 'That could not be read. Go back and try again.' : 'Reading…')) else ...[
            StockTrack(at: <Stage, String>{for (final s in Stage.values) s: '${l.counts[s]}'}, chosen: _at, onTap: (s) => setState(() => _at = s)),
            if (_at == Stage.order && l.shelf.isNotEmpty) Text('${l.shelf.length} of it for your shelf.', style: _quiet),
            if (_at == Stage.order && widget.onOrder != null && l.counts[Stage.order]! > 0) Padding(padding: const EdgeInsets.symmetric(vertical: 8), child: FilledButton(key: const Key('stage-order'), onPressed: widget.onOrder, child: const Text('Order it'))),
            if (rows.isEmpty && l.counts[_at] == 0) Padding(padding: const EdgeInsets.only(top: 8), child: Text(switch (_at) { Stage.order => 'Nothing needs ordering.', Stage.way => 'Nothing is on the way.', Stage.here => 'Nothing is kept for a job just now.', Stage.out => 'No material is out on a job.' }, key: const Key('stage-empty'))),
            ...rows,
          ],
        ]),
      ),
    ));
  }
}
