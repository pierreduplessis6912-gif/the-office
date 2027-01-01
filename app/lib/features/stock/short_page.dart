// What the jobs of the next days still lack (docs/decisions/stock-line.md, "Assumed on the day"). Pierre, 2026-12-30: "assume on the day with reports whats outstanding or to be sourced local". Each job with what is to be got locally first, then what is still on its way; the list can be sent to whoever fetches it.
import 'package:flutter/material.dart';

import '../../core/office_theme.dart';
import '../../core/orb_answer.dart' show OrbLetter, SendBy;
import '../../core/page_scope.dart';
import '../../core/plain_words.dart';
import '../../core/records_changed.dart';
import '../../core/ui/crumb.dart';
import '../../core/ui/paper_button.dart';
import '../../core/ui/stock_track.dart';
import '../../data/job_days.dart';
import '../../data/stock_line.dart';
import '../../engine/engine_api.dart';
import '../../engine/job_page.dart' show openJob;
import '../../engine/print_button.dart' show sendLetter;
import 'snag_card.dart' show changeSnag;
import 'stock_acts.dart';

class ShortPage extends StatefulWidget {
  const ShortPage({super.key, required this.api});
  final EngineApi api;

  @override
  State<ShortPage> createState() => _ShortPageState();
}

class _ShortPageState extends State<ShortPage> with ReloadOnChange<ShortPage> {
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

  Future<void> _send(String words) async {
    final said = await sendLetter(widget.api, OrbLetter(to: '', message: words), words, SendBy.whatsapp);
    if (mounted && said.isNotEmpty) ScaffoldMessenger.maybeOf(context)?.showSnackBar(SnackBar(content: Text(said)));
  }

  String _why(ShortLine l) {
    if (!l.ordered) return l.chosen ? 'You chose to get it locally' : l.local ? 'Not ordered, and too late for the supplier' : 'Not ordered yet';
    final from = '${l.supplier ?? 'The supplier'}${l.number == null ? '' : ', order ${l.number}'}';
    return l.expectedOn == null ? 'On the way from $from. No day was given' : 'On the way from $from, due ${plain(l.expectedOn!)}';
  }

  Widget _line(StockLine l, ShortJob j, ShortLine x) => Padding(
        padding: const EdgeInsets.symmetric(vertical: 8),
        child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [Text(plain(x.of.name)), Text(amountInFull(x.of.milli, x.of.unit, x.of.pack), style: const TextStyle(fontWeight: FontWeight.w600)), Text(_why(x), style: _quiet)])),
          if (l.maySource) ...[const SizedBox(width: 12), OutlinedButton(key: Key(x.key == null ? 'got-${j.jobId}-${x.of.itemId}' : 'got-${j.snagId}-${x.key}'), onPressed: () => x.key == null || j.snagId == null ? gotLocally(context, widget.api, j.jobId, x.of) : changeSnag(context, widget.api, j.jobId, j.snagId!, <String, Object?>{'got': <String>[x.key!]}, said: 'Got it locally'), child: const Text('Got it'))],
        ]),
      );

  Widget _part(String title, List<Widget> lines) => Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [Padding(padding: const EdgeInsets.only(top: 10), child: Text(title, style: const TextStyle(fontWeight: FontWeight.w600))), ...lines]);

  @override
  Widget build(BuildContext context) {
    final l = _l, list = l == null ? '' : shoppingWords(l.short);
    return PageTag.room('stock_now', label: 'What is missing for the jobs', child: Scaffold(
      backgroundColor: OfficeColors.daylight,
      body: SafeArea(
        bottom: false,
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Expanded(
            child: ListView(padding: const EdgeInsets.fromLTRB(20, 12, 20, 24), children: [
              Crumb(path: const <String>['Back', 'Missing'], onBack: (_) => Navigator.of(context).maybePop()),
              Padding(padding: const EdgeInsets.only(top: 6, bottom: 4), child: Text('Missing for the next jobs', style: officeFigure(size: 26))),
              if (l == null) Text(_failed ? 'That could not be read. Go back and try again.' : 'Reading…') else if (l.short.isEmpty) const Text('Nothing is missing for the jobs of the next few days.', key: Key('short-none')),
              if (l != null) for (final j in l.short)
                Container(
                  key: Key(j.snagId == null ? 'short-${j.jobId}' : 'short-snag-${j.snagId}'),
                  padding: const EdgeInsets.symmetric(vertical: 14),
                  decoration: const BoxDecoration(border: Border(bottom: BorderSide(color: OfficeColors.line))),
                  child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                    InkWell(onTap: () => openJob(context, widget.api, j.jobId), child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [Text(j.customer, style: officeFigure(size: 20)), Text(j.from.isEmpty ? '${plain(j.what)}. No day yet' : '${plain(j.what)}. ${j.started ? 'Began' : 'Begins'} ${jobDaysWords(j.from, null, year: false)}', style: _quiet)])),
                    if (j.lines.any((x) => x.local)) _part('Get it locally', <Widget>[for (final x in j.lines) if (x.local) _line(l, j, x)]),
                    if (j.lines.any((x) => !x.local)) _part('Still to come', <Widget>[for (final x in j.lines) if (!x.local) _line(l, j, x)]),
                    if (j.lines.any((x) => x.local)) PaperButton(api: widget.api, place: 'job:${j.jobId}', words: 'Photograph the slip', onDone: _read),
                  ]),
                ),
            ]),
          ),
          if (list.isNotEmpty) NextButton(words: 'Send the shopping list', onTap: () => _send(list)),
        ]),
      ),
    ));
  }
}
