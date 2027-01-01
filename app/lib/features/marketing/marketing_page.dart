// Marketing (docs/decisions/marketing-page.md; Pierre, 2027-01-01: "all jobs go there when done"): every finished job, the last one first, whether anything was shown of it or not. What may be shown, what still waits, and what is out there with what it brought in. A tap on a job opens the job, so this is also the short way back to one that was just done.
import 'package:flutter/material.dart';

import '../../core/office_theme.dart';
import '../../core/plain_words.dart';
import '../../core/records_changed.dart';
import '../../core/ui/kept_file.dart';
import '../../core/ui/rating_link.dart';
import '../../core/ui/room_page.dart';
import '../../core/ui/segments.dart';
import '../../data/approvable.dart' show HeldEdits;
import '../../data/marketing.dart';
import '../../engine/engine_api.dart';
import '../../engine/job_page.dart' show openJob;
import '../../slice_model.dart' show randFromMinor;

class MarketingPage extends StatelessWidget {
  const MarketingPage({super.key, required this.api, required this.post});
  final EngineApi api;

  /// The post of a job (another feature, joined in live_home.dart).
  final Widget Function(int jobId) post;

  @override
  Widget build(BuildContext context) => RoomPage(name: 'Marketing', tabs: [RoomTab('marketing', 'Marketing', (_) => MarketingList(api: api, post: post))]);
}

class MarketingList extends StatefulWidget {
  const MarketingList({super.key, required this.api, required this.post});
  final EngineApi api;
  final Widget Function(int jobId) post;

  @override
  State<MarketingList> createState() => _MarketingListState();
}

class _MarketingListState extends State<MarketingList> with ReloadOnChange<MarketingList> {
  Marketing? _all;
  bool _failed = false, _chose = false;
  int _at = 0;
  String? _said, _why;

  @override
  void initState() {
    super.initState();
    _read();
  }

  @override
  void reload() => _read();

  Future<void> _read() async {
    final (all: m, why: why) = await readMarketing(widget.api);
    if (!mounted) return;
    setState(() {
      _failed = m == null;
      _why = why;
      _all = m ?? _all;
      if (!_chose && m != null) _at = m.readies > 0 ? 0 : m.waitings > 0 ? 1 : m.showns > 0 ? 2 : 0;   // begins where there is something
    });
  }

  Future<void> _open(FinishedJob j, {bool post = false}) async {
    setState(() => _said = null);
    if (post) {
      await Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => widget.post(j.jobId)));
    } else if (!await openJob(context, widget.api, j.jobId) && mounted) {
      setState(() => _said = 'The job could not be read. Try again.');
    }
    if (mounted) await _read();
  }

  String _title(Marketing m) => switch (_at) {
        0 => m.readies == 0 ? 'Nothing ready to show' : m.readies == 1 ? 'One job ready to show' : '${m.readies} jobs ready to show',
        1 => m.waitings == 0 ? 'Nothing else is waiting' : m.waitings == 1 ? 'One job not shown yet' : '${m.waitings} jobs not shown yet',
        _ => m.showns == 0 ? 'Nothing shown yet' : m.showns == 1 ? 'One job shown' : '${m.showns} jobs shown',
      };

  static String _came(Brought b) => <String>[
        '${b.looked} looked',
        '${b.asked} asked',
        if (b.quotes > 0) b.quotes == 1 ? '1 quote' : '${b.quotes} quotes',
        if ((b.paidMinor ?? 0) > 0) '${randFromMinor(b.paidMinor!)} in',
      ].join(', ');

  @override
  Widget build(BuildContext context) {
    final m = _all;
    return RefreshIndicator(
      onRefresh: _read,
      child: ListView(padding: const EdgeInsets.fromLTRB(20, 10, 20, 88), children: [
        if (m == null)
          Text(_failed ? '${_why ?? 'That could not be read.'} Pull down to try again.' : 'Reading…', key: const Key('marketing-wait'), style: const TextStyle(color: OfficeColors.quiet))
        else ...[
          Text(_title(m), key: const Key('marketing-title'), style: officeFigure(size: 29)),
          const SizedBox(height: 4),
          Text(m.total.nothing ? 'Every finished job comes here by itself.' : 'Your posts: ${_came(m.total)}.', key: const Key('marketing-total'), style: const TextStyle(fontSize: 16, color: OfficeColors.quiet, height: 1.35)),
          if (!m.rated) Padding(padding: const EdgeInsets.only(top: 12), child: RatingSetUp(api: widget.api, onDone: _read)),
          const SizedBox(height: 14),
          Segments(keys: 'marketing', names: <String>['Ready ${m.readies}', 'Not yet ${m.waitings}', 'Shown ${m.showns}'], at: _at, onPick: (i) => setState(() { _chose = true; _at = i; _said = null; })),
          const SizedBox(height: 14),
          if (_said != null) Padding(padding: const EdgeInsets.only(bottom: 10), child: Text(_said!, key: const Key('marketing-said'), style: const TextStyle(fontSize: 15, height: 1.35))),
          if (_failed) const Padding(padding: EdgeInsets.only(bottom: 10), child: Text('This is from before: it could not be read again just now.', style: TextStyle(fontSize: 14, color: OfficeColors.care))),
          for (final j in _now(m)) _card(j),
          if (_count(m) > _now(m).length) Padding(padding: const EdgeInsets.only(top: 8), child: Text('And ${_count(m) - _now(m).length} older ones, under Jobs, All jobs, Done.', style: const TextStyle(fontSize: 14, color: OfficeColors.quiet))),
        ],
      ]),
    );
  }

  List<FinishedJob> _now(Marketing m) => switch (_at) { 0 => m.ready, 1 => m.waiting, _ => m.shown };
  int _count(Marketing m) => switch (_at) { 0 => m.readies, 1 => m.waitings, _ => m.showns };

  Widget _card(FinishedJob j) {
    final api = widget.api, photo = j.photoId, good = _at != 1;
    return Container(
      key: Key('marketing-job-${j.jobId}'),
      margin: const EdgeInsets.only(bottom: 10),
      decoration: BoxDecoration(color: OfficeColors.paper, borderRadius: BorderRadius.circular(22), border: Border.all(color: OfficeColors.line)),
      child: InkWell(
        borderRadius: BorderRadius.circular(22),
        onTap: () => _open(j),
        child: Padding(
          padding: const EdgeInsets.all(14),
          child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
              if (photo != null && api is HeldEdits) ...[
                SizedBox(width: 72, height: 72, child: ClipRRect(borderRadius: BorderRadius.circular(14), child: KeptFile(key: ValueKey<int>(photo), load: () => (api as HeldEdits).evidencePhoto(photo)))),
                const SizedBox(width: 13),
              ],
              Expanded(
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text(j.customer, style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w600, height: 1.25)),
                  Text(<String>[plain(j.what), if (j.on != null) dayWords(j.on!)].join(', '), maxLines: 3, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 15, color: OfficeColors.quiet, height: 1.35)),
                  if (!j.brought.nothing) Padding(padding: const EdgeInsets.only(top: 3), child: Text(_came(j.brought), key: Key('marketing-came-${j.jobId}'), style: const TextStyle(fontSize: 15, height: 1.35))),
                ]),
              ),
            ]),
            const SizedBox(height: 10),
            Wrap(alignment: WrapAlignment.spaceBetween, crossAxisAlignment: WrapCrossAlignment.center, spacing: 10, runSpacing: 8, children: [
              Container(padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 3), decoration: BoxDecoration(color: good ? const Color(0xFFE0ECE4) : j.care ? OfficeColors.careLight : OfficeColors.chosen, borderRadius: BorderRadius.circular(9)), child: Text(j.badge, style: TextStyle(fontSize: 14, fontWeight: FontWeight.w600, color: good ? OfficeColors.good : j.care ? OfficeColors.care : OfficeColors.ink))),
              FilledButton(
                key: Key('marketing-do-${j.jobId}'),
                style: FilledButton.styleFrom(backgroundColor: OfficeColors.chosen, foregroundColor: OfficeColors.ink, minimumSize: const Size(48, 48), padding: const EdgeInsets.symmetric(horizontal: 17)),
                onPressed: () => _open(j, post: j.post),
                child: Text(j.words, style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w600)),
              ),
            ]),
          ]),
        ),
      ),
    );
  }
}
