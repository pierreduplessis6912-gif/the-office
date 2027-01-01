// A snag: what is wrong, and what it needs (docs/decisions/snags.md). Pierre, 2026-12-31: "more often than not a snag needs an order of some kind, a trim , a box or whatever". Products are found on the list, or written in a few words; what is on the shelf is kept for it by the same yes, and the rest is ordered or got locally from the job's page.
import 'package:flutter/material.dart';

import '../../core/office_theme.dart';
import '../../core/page_scope.dart';
import '../../core/plain_words.dart';
import '../../core/ui/approval_here.dart';
import '../../core/ui/order_or_local.dart';
import '../../core/ui/crumb.dart';
import '../../core/ui/find_product.dart';
import '../../core/ui/stock_track.dart';
import '../../data/quote_draft.dart' show QuoteDraftApi;
import '../../data/snag.dart';
import '../../data/stock_line.dart' show amountWords;
import '../../engine/engine_api.dart';

class _Need {
  _Need({required this.name, required this.milli, this.itemId, this.unit = '', this.step = 1000, this.pack, this.local = false});
  final int? itemId;
  final String name, unit;

  /// One box when it is sold in boxes, else one of it.
  final int step;
  final ({String name, int holdsMilli})? pack;
  int milli;
  bool local;
  String get words => itemId == null ? '${milli ~/ 1000}' : amountWords(milli, unit, pack);
}

/// Opens the page; the answer is the sentence to show, or null when the person went back.
Future<String?> openSnag(BuildContext context, EngineApi api, int jobId, {JobSnag? snag}) => Navigator.of(context).push<String>(MaterialPageRoute<String>(builder: (_) => SnagPage(api: api, jobId: jobId, snag: snag)));

class SnagPage extends StatefulWidget {
  const SnagPage({super.key, required this.api, required this.jobId, this.snag});
  final EngineApi api;
  final int jobId;

  /// One that is there already: only what it needs is changed.
  final JobSnag? snag;

  @override
  State<SnagPage> createState() => _SnagPageState();
}

class _SnagPageState extends State<SnagPage> {
  final TextEditingController _note = TextEditingController(), _own = TextEditingController();
  late final List<_Need> _needs = <_Need>[for (final n in widget.snag?.needs ?? const <SnagNeed>[]) _Need(name: n.name, milli: n.milli, itemId: n.itemId, unit: n.unit, step: n.pack?.holdsMilli ?? 1000, pack: n.pack, local: n.stands == 'local')];
  bool _busy = false;
  String? _problem;
  static const TextStyle _quiet = TextStyle(fontSize: 14, color: OfficeColors.quiet);

  @override
  void dispose() {
    _note.dispose();
    _own.dispose();
    super.dispose();
  }

  Future<void> _find() async {
    final p = await findProduct(context, widget.api, 'What does it need?');
    if (p == null || !mounted) return;
    if (_needs.any((n) => n.itemId == p.itemId)) return setState(() => _problem = '${p.name} is on it already.');
    final box = p.holds.entries.where((e) => e.value > 0 && e.value != 1000).firstOrNull;
    setState(() {
      _problem = null;
      _needs.add(_Need(name: p.name, itemId: p.itemId, unit: p.unit, milli: box?.value ?? 1000, step: box?.value ?? 1000, pack: box == null ? null : (name: box.key, holdsMilli: box.value)));
    });
  }

  void _write() {
    final words = _own.text.trim();
    if (words.isEmpty) return;
    if (_needs.any((n) => n.name.toLowerCase() == words.toLowerCase())) return setState(() => _problem = '$words is on it already.');
    setState(() {
      _problem = null;
      _needs.add(_Need(name: words, milli: 1000, local: true));
      _own.clear();
    });
  }

  Future<void> _send() async {
    _write();   // words still in the box count too
    final note = _note.text.trim(), snag = widget.snag;
    if (snag == null && note.isEmpty) return setState(() => _problem = 'Say what is wrong.');
    setState(() {
      _busy = true;
      _problem = null;
    });
    final needs = <Object?>[for (final n in _needs) <String, Object?>{if (n.itemId != null) 'itemId': n.itemId else 'words': n.name, 'quantityMilli': n.milli, if (n.local && n.itemId != null) 'local': true}];
    final sent = snag == null
        ? await sendAndDecide(context, widget.api, 'job.snag_raise', <String, Object?>{'jobId': widget.jobId, 'note': note, if (needs.isNotEmpty) 'needs': needs}, 'A snag, from the job', keepsInput: true)
        : await sendAndDecide(context, widget.api, 'job.snag_change', <String, Object?>{'jobId': widget.jobId, 'snagId': snag.id, 'needs': needs}, 'What the snag needs', keepsInput: true);
    if (!mounted) return;
    if (sent.settled || sent.waiting) return Navigator.of(context).pop(sent.said ?? '');
    setState(() {
      _busy = false;
      _problem = sent.problem;
    });
  }

  Widget _row(int i, _Need n) => Container(
        key: Key('need-$i'),
        padding: const EdgeInsets.symmetric(vertical: 11),
        decoration: const BoxDecoration(border: Border(bottom: BorderSide(color: OfficeColors.line))),
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Text(plain(n.name), style: const TextStyle(fontWeight: FontWeight.w600)),
          AmountStep(id: 'need-$i', said: n.itemId == null ? 'In your own words' : '', words: n.words, onLess: _busy ? null : () => setState(() => n.milli > n.step ? n.milli -= n.step : _needs.removeAt(i)), onMore: _busy ? null : () => setState(() => n.milli += n.step)),
          if (n.itemId == null)
            const Text('Not on your list, so it goes on the shopping list', style: _quiet)
          else
            OrderOrLocal(id: '$i', local: n.local, busy: _busy, orders: 'What is not on your shelf goes on an order, once this is noted.', onPick: (v) => setState(() => n.local = v)),
        ]),
      );

  @override
  Widget build(BuildContext context) {
    final snag = widget.snag;
    return PageTag(kind: 'job', id: widget.jobId, label: snag == null ? 'a new snag' : 'what the snag needs', child: Scaffold(
      backgroundColor: OfficeColors.daylight,
      body: SafeArea(
        bottom: false,
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Padding(padding: const EdgeInsets.fromLTRB(20, 12, 20, 0), child: Crumb(path: const <String>['Job', 'Snag'], onBack: (_) => Navigator.of(context).maybePop())),
          Expanded(
            child: ListView(padding: const EdgeInsets.fromLTRB(20, 6, 20, 16), children: [
              Text(snag == null ? 'What is wrong?' : plain(snag.note), style: officeFigure(size: 26)),
              if (snag == null) TextField(key: const Key('snag-note'), controller: _note, autofocus: true, maxLength: 200, minLines: 1, maxLines: 3, textCapitalization: TextCapitalization.sentences, decoration: const InputDecoration(hintText: 'The strip at the door is loose', counterText: '')),
              Padding(padding: const EdgeInsets.only(top: 24, bottom: 2), child: Text('What does it need?', style: officeFigure(size: 20))),
              if (_needs.isEmpty) const Text('Nothing, only a visit? Then leave this empty.', key: Key('snag-no-needs'), style: _quiet),
              for (final (i, n) in _needs.indexed) _row(i, n),
              const SizedBox(height: 14),
              if (widget.api is QuoteDraftApi) OutlinedButton.icon(key: const Key('snag-find'), onPressed: _busy ? null : _find, icon: const Icon(Icons.search, size: 18), label: const Text('Find it on your list')),
              TextField(key: const Key('snag-own'), controller: _own, maxLength: 80, textInputAction: TextInputAction.done, onSubmitted: (_) => _write(), decoration: InputDecoration(labelText: 'Or write it down', counterText: '', suffixIcon: IconButton(tooltip: 'Add it', icon: const Icon(Icons.add), onPressed: _write))),
              if (_problem != null) Padding(padding: const EdgeInsets.only(top: 12), child: Text(_problem!, key: const Key('snag-problem'), style: const TextStyle(color: OfficeColors.care))),
            ]),
          ),
          NextButton(words: _busy ? 'One moment…' : snag == null ? 'Note the snag' : 'Change what it needs', onTap: _busy ? null : _send),
        ]),
      ),
    ));
  }
}
