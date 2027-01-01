// Everybody from quote to paid on one line (docs/decisions/quote-to-paid.md; Pierre, 2026-12-31, of the drawing: "I like that alot"). What is still to come stands on top; under it the stops, Marketing the last of them, with who is there. A stop opens under the finger, and a customer opens their own path (after_yes_page.dart), on the one thing to do next.
import 'package:flutter/material.dart';

import '../../core/office_theme.dart';
import '../../core/plain_words.dart';
import '../../core/records_changed.dart';
import '../../core/ui/room_page.dart' show RoomActions;
import '../../data/quote_draft.dart' show QuoteDraftApi;
import '../../data/quote_path.dart';
import '../../engine/engine_api.dart';
import '../../engine/job_page.dart' show openJob;
import '../../slice_model.dart' show randFromMinor;
import 'after_yes_page.dart';
import 'quote_maker_page.dart';

class QuotePathList extends StatefulWidget {
  const QuotePathList({super.key, required this.api, this.post});
  final Widget Function(int jobId)? post;
  final EngineApi api;

  @override
  State<QuotePathList> createState() => _QuotePathListState();
}

class _QuotePathListState extends State<QuotePathList> with ReloadOnChange<QuotePathList> {
  QuotePath? _path;
  bool _failed = false;

  /// The stop that is unfolded; at first the first one where somebody waits for the person.
  String? _open;
  bool _chose = false;

  @override
  void initState() {
    super.initState();
    _read();
  }

  @override
  void reload() => _read();

  Future<void> _read() async {
    QuotePath? p;
    try {
      final r = await (widget.api as QuotePathApi).quotePath();
      p = parseQuotePath(r.status, r.body);
    } catch (_) {
      p = null;
    }
    if (!mounted) return;
    setState(() {
      _failed = p == null;
      _path = p ?? _path;
      if (!_chose) _open = _path?.stops.where((s) => s.waits > 0).firstOrNull?.stop;
    });
  }

  Future<void> _go(Widget page) async {
    await Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => page));
    if (mounted) await _read();
  }

  /// A quote opens its own path; a finished job its post when it may be shown, otherwise the job.
  Future<void> _who(OnPath w) async {
    final job = w.jobId, post = widget.post;
    if (job == null) return _go(AfterYesPage(api: widget.api, quotationId: w.quotationId));
    if (w.act != null && post != null) return _go(post(job));
    await openJob(context, widget.api, job);
    if (mounted) await _read();
  }

  @override
  Widget build(BuildContext context) {
    final p = _path;
    return RefreshIndicator(
      onRefresh: _read,
      child: ListView(padding: const EdgeInsets.fromLTRB(20, 10, 20, 16), children: [
        if (p == null)
          Text(_failed ? 'That could not be read. Pull down to try again.' : 'Reading…', key: const Key('path-wait'), style: const TextStyle(color: OfficeColors.quiet))
        else ...[
          Text('${randFromMinor(p.toComeMinor)} still to come', key: const Key('path-to-come'), style: officeFigure(size: 29)),
          const SizedBox(height: 4),
          Text(p.ifAllYesMinor > 0 ? 'And ${randFromMinor(p.ifAllYesMinor)} more if they all say yes.' : 'No quote waits for an answer.', key: const Key('path-if-yes'), style: const TextStyle(fontSize: 16, color: OfficeColors.quiet, height: 1.35)),
          if (_failed) const Padding(padding: EdgeInsets.only(top: 6), child: Text('This is from before: it could not be read again just now.', style: TextStyle(fontSize: 14, color: OfficeColors.care))),
          const SizedBox(height: 14),
          if (widget.api is QuoteDraftApi) RoomActions([('New quote', () => _go(QuoteMakerPage(api: widget.api)))]),
          for (final (i, s) in p.stops.indexed) _Stop(stop: s, first: i == 0, last: i == p.stops.length - 1, open: _open == s.stop, onTap: () => setState(() { _chose = true; _open = _open == s.stop ? null : s.stop; }), onWho: _who),
        ],
      ]),
    );
  }
}

class _Stop extends StatelessWidget {
  const _Stop({required this.stop, required this.first, required this.last, required this.open, required this.onTap, required this.onWho});
  final PathStop stop;
  final bool first, last, open;
  final VoidCallback onTap;
  final ValueChanged<OnPath> onWho;

  /// Who is there, the one that waits for the person first.
  String get _under {
    if (stop.who.isEmpty) return stop.stop == 'marketing' ? 'Finished jobs come here by themselves' : 'Nobody';
    final w = stop.who.first;
    if (w.act != null) return '${w.customer}: ${plain(w.says).toLowerCase()}';
    return stop.count == 1 ? w.customer : '${w.customer} and ${stop.count - 1} more';
  }

  @override
  Widget build(BuildContext context) {
    final waits = stop.waits > 0, paid = stop.stop == 'paid';
    return Stack(children: [
      // the line that runs through all of them, behind the circles
      Positioned(left: 15, width: 2, top: first ? 32 : 0, bottom: last && !open ? null : 0, height: last && !open ? 32 : null, child: const ColoredBox(color: OfficeColors.edge)),
      Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Semantics(
          button: stop.count > 0,
          expanded: open,
          label: '${stop.name}, ${stop.count}${waits ? ', ${stop.waits} to do' : ''}${stop.stop == 'marketing' ? '' : ', ${randFromMinor(stop.amountMinor)}'}',
          excludeSemantics: true,
          child: InkWell(
            key: Key('path-stop-${stop.stop}'),
            onTap: stop.count == 0 ? null : onTap,
            borderRadius: BorderRadius.circular(16),
            child: ConstrainedBox(
              constraints: const BoxConstraints(minHeight: 64),
              child: Row(children: [
                Container(
                  constraints: const BoxConstraints(minWidth: 32, minHeight: 32),
                  padding: const EdgeInsets.symmetric(horizontal: 6),
                  alignment: Alignment.center,
                  decoration: BoxDecoration(color: waits ? OfficeColors.careLight : paid && stop.count > 0 ? const Color(0xFFE0ECE4) : OfficeColors.paper, borderRadius: BorderRadius.circular(16), border: Border.all(color: waits ? OfficeColors.careLight : paid && stop.count > 0 ? const Color(0xFFE0ECE4) : OfficeColors.edge, width: 2)),
                  child: Text('${stop.count}', style: TextStyle(fontSize: 15, fontWeight: FontWeight.w600, color: waits ? OfficeColors.care : paid && stop.count > 0 ? OfficeColors.good : OfficeColors.ink)),
                ).square,
                const SizedBox(width: 14),
                Expanded(
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, mainAxisSize: MainAxisSize.min, children: [
                    Text(stop.name, style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w600)),
                    if (!open) Text(_under, key: Key('path-under-${stop.stop}'), maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(fontSize: 14, color: waits ? OfficeColors.care : OfficeColors.quiet)),
                  ]),
                ),
                if (stop.count > 0 && stop.stop != 'marketing') Padding(padding: const EdgeInsets.only(left: 8), child: Text(randFromMinor(stop.amountMinor), style: const TextStyle(fontSize: 16, fontFeatures: <FontFeature>[FontFeature.tabularFigures()]))),
              ]),
            ),
          ),
        ),
        if (open)
          Padding(
            padding: const EdgeInsets.only(left: 46, bottom: 8),
            child: Column(children: [
              for (final w in stop.who) _Who(w: w, onTap: () => onWho(w)),
              if (stop.count > stop.who.length) Padding(padding: const EdgeInsets.symmetric(vertical: 10), child: Text('And ${stop.count - stop.who.length} more, ${stop.stop == 'marketing' ? 'under Rooms, Marketing' : 'in the list of quotes'}.', style: const TextStyle(fontSize: 14, color: OfficeColors.quiet))),
            ]),
          ),
      ]),
    ]);
  }
}

extension on Container {
  /// The circle keeps to its own size in a row.
  Widget get square => UnconstrainedBox(child: this);
}

class _Who extends StatelessWidget {
  const _Who({required this.w, required this.onTap});
  final OnPath w;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) => InkWell(
        key: Key(w.jobId == null ? 'path-who-${w.quotationId}' : 'path-job-${w.jobId}'),
        onTap: onTap,
        child: Container(
          constraints: const BoxConstraints(minHeight: 60),
          padding: const EdgeInsets.symmetric(vertical: 8),
          decoration: const BoxDecoration(border: Border(top: BorderSide(color: OfficeColors.line))),
          child: Row(children: [
            Expanded(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, mainAxisSize: MainAxisSize.min, children: [
                Text(w.customer, maxLines: 2, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w500)),
                Text(w.jobId == null ? '${plain(w.says)}, ${randFromMinor(w.amountMinor)}' : plain(w.says), style: TextStyle(fontSize: 14, color: w.act == null ? OfficeColors.quiet : OfficeColors.care)),
              ]),
            ),
            const SizedBox(width: 10),
            if (w.act != null)
              Container(padding: const EdgeInsets.symmetric(horizontal: 15, vertical: 10), decoration: BoxDecoration(color: OfficeColors.chosen, borderRadius: BorderRadius.circular(22)), child: Text(w.act!, style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w600)))
            else
              const Icon(Icons.chevron_right, color: OfficeColors.quiet),
          ]),
        ),
      );
}
