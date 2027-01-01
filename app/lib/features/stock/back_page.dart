// What came back from a job (docs/decisions/stock-line.md): everything that went out on it, each starting at none. All of it is one request; what is said goes on the shelf at what it cost, and off the job.
import 'package:flutter/material.dart';

import '../../core/office_theme.dart';
import '../../core/page_scope.dart';
import '../../core/plain_words.dart';
import '../../core/ui/approval_here.dart';
import '../../core/ui/crumb.dart';
import '../../core/ui/stock_track.dart';
import '../../data/stock_line.dart';
import '../../engine/engine_api.dart';

class BackPage extends StatefulWidget {
  const BackPage({super.key, required this.api, required this.jobId});
  final EngineApi api;
  final int jobId;

  @override
  State<BackPage> createState() => _BackPageState();
}

class _BackPageState extends State<BackPage> {
  List<LineOf>? _out;
  String _who = '', _what = '';
  String? _problem;
  bool _busy = false;
  final Map<int, int> _back = <int, int>{};

  @override
  void initState() {
    super.initState();
    _read();
  }

  Future<void> _read() async {
    StockLine? l;
    try {
      final r = await widget.api.read('/engine/stock/line');
      l = parseStockLine(r.status, r.body);
    } catch (_) {}
    if (!mounted) return;
    final j = l?.jobs.where((j) => j.jobId == widget.jobId).firstOrNull;
    setState(() {
      _problem = l == null ? 'That could not be read. Try again.' : null;
      _out = l == null ? null : j?.at(Stage.out).toList() ?? <LineOf>[];
      _who = j?.customer ?? '';
      _what = j?.what ?? '';
    });
  }

  /// Full boxes only: what was opened is not counted as stock.
  int _most(LineOf l) => l.pack == null ? l.milli : l.milli - l.milli % l.pack!.holdsMilli;

  void _step(LineOf l, int by) {
    final one = l.pack?.holdsMilli ?? 1000, now = _back[l.itemId] ?? 0;
    setState(() => _back[l.itemId] = (now + by * one).clamp(0, _most(l)));
  }

  Future<void> _send() async {
    setState(() => _busy = true);
    final lines = <Object?>[for (final l in _out!) if ((_back[l.itemId] ?? 0) > 0) <String, Object?>{'itemId': l.itemId, 'quantityMilli': _back[l.itemId]}];
    final sent = await sendForm(context, widget.api, 'job.returned', <String, Object?>{'jobId': widget.jobId, 'lines': lines}, 'What came back from the job');
    if (!mounted) return;
    setState(() {
      _busy = false;
      _problem = sent.problem;
    });
    if (sent.settled || sent.waiting) await Navigator.of(context).maybePop();
  }

  @override
  Widget build(BuildContext context) {
    final out = _out, any = _back.values.any((v) => v > 0);
    return PageTag(kind: 'job', id: widget.jobId, label: 'What came back', child: Scaffold(
      backgroundColor: OfficeColors.daylight,
      body: SafeArea(
        bottom: false,
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Padding(padding: const EdgeInsets.fromLTRB(20, 12, 20, 0), child: Crumb(path: const <String>['Back', 'What came back'], onBack: (_) => Navigator.of(context).maybePop())),
          Expanded(
            child: ListView(padding: const EdgeInsets.fromLTRB(20, 10, 20, 16), children: [
              if (_who.isNotEmpty) Text('From $_who', style: officeFigure(size: 26)),
              if (_what.isNotEmpty) Text(plain(_what), style: const TextStyle(color: OfficeColors.quiet)),
              if (out == null && _problem == null) const Padding(padding: EdgeInsets.only(top: 12), child: Text('Reading…')),
              if (out != null && out.isEmpty) const Padding(padding: EdgeInsets.only(top: 12), child: Text('No stock is out on this job.', key: Key('back-none'))),
              for (final l in out ?? const <LineOf>[])
                Container(
                  padding: const EdgeInsets.symmetric(vertical: 12),
                  decoration: const BoxDecoration(border: Border(bottom: BorderSide(color: OfficeColors.line))),
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Text(plain(l.name), style: const TextStyle(fontWeight: FontWeight.w600)),
                    AmountStep(id: '${l.itemId}', said: '${l.words} went out', words: (_back[l.itemId] ?? 0) == 0 ? 'None' : amountWords(_back[l.itemId]!, l.unit, l.pack), onLess: (_back[l.itemId] ?? 0) == 0 ? null : () => _step(l, -1), onMore: (_back[l.itemId] ?? 0) >= _most(l) ? null : () => _step(l, 1)),
                  ]),
                ),
              if (out != null && out.isNotEmpty) const Padding(padding: EdgeInsets.only(top: 12), child: Text('Full boxes only: what was opened is not counted. It goes back on your shelf and off what the job cost.', style: TextStyle(fontSize: 14, color: OfficeColors.quiet))),
              if (_problem != null) Padding(padding: const EdgeInsets.only(top: 12), child: Text(_problem!, key: const Key('back-problem'), style: const TextStyle(color: OfficeColors.care))),
            ]),
          ),
          if (out != null && out.isNotEmpty) NextButton(words: _busy ? 'One moment…' : any ? 'Check and approve' : 'Nothing came back', onTap: _busy ? null : _send),
        ]),
      ),
    ));
  }
}
