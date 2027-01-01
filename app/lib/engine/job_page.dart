// One job as the engine knows it: the customer, the site, the money tied to it, its documents, its snags, and the STOCK: what it has taken (issued, at cost) and what is held for it. Stock is tied to the job's record when it was issued or held
// for the job by number (marked as such); older stock that only had the job's name typed on it is shown too and marked "by name". Everything is read from the jobs answer (GET /engine/jobs); nothing is worked out here. The buttons only PROPOSE:
// issue stock to the job, or hold stock for it.
import 'package:flutter/material.dart';

import '../core/plain_words.dart';
import '../core/orb_answer.dart';
import '../core/page_scope.dart';
import '../core/records_changed.dart';
import '../core/ui/job_photos.dart';
import '../core/ui/paper_button.dart';
import '../core/ui/person_heading.dart';
import '../core/ui/where.dart';
import '../data/after_yes.dart' show AfterYesApi;
import '../data/job_days.dart';
import '../data/job_photos.dart' show JobPhotoApi;
import '../data/papers.dart';
import '../data/place.dart';
import '../data/orb_asker.dart';
import '../data/sign_off.dart' show SignOffApi;
import '../features/finished/finished_card.dart';
import '../features/quoting/after_yes_page.dart';
import '../features/stock/job_story.dart';
import '../features/stock/snag_card.dart';
import '../features/stock/stock_acts.dart';
import '../slice_model.dart' show randFromMinor;
import 'assistant_model.dart';
import 'engine_api.dart';
import 'item_page.dart';
import 'job_actions.dart';
import 'record_page.dart';
import 'stock_forms.dart';

/// Opens a job by its number, whatever became of it. False when it could not be read.
Future<bool> openJob(BuildContext context, EngineApi api, int id, {bool fromQuote = false}) async {
  JobEntry? job;
  try {
    final r = await api.read('/engine/jobs?id=$id&status=any');
    job = parseJobList(r.status, r.body)?.where((j) => j.id == id).firstOrNull;
  } catch (_) {}
  if (job == null || !context.mounted) return job != null;
  await Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => JobPage(api: api, job: job!, fromQuote: fromQuote)));
  return true;
}

class JobPage extends StatefulWidget {
  final EngineApi api;
  final JobEntry job;

  /// Opened from the page after the yes: going back is the way there.
  final bool fromQuote;
  const JobPage({super.key, required this.api, required this.job, this.fromQuote = false});

  @override
  State<JobPage> createState() => _JobPageState();
}

class _JobPageState extends State<JobPage> with ReloadOnChange<JobPage> {
  late JobEntry _job = widget.job;

  /// Something was recorded while this page was open: the job is read again by its number.
  @override
  void reload() async {
    try {
      final r = await widget.api.read('/engine/jobs?id=${widget.job.id}&status=any');
      final now = parseJobList(r.status, r.body)?.where((j) => j.id == widget.job.id).firstOrNull;
      if (mounted && now != null) setState(() => _job = now);
    } catch (_) {}
  }

  @override
  Widget build(BuildContext context) => _JobView(api: widget.api, job: _job, fromQuote: widget.fromQuote, onChanged: reload);
}

class _JobView extends StatelessWidget {
  final EngineApi api;
  final JobEntry job;
  final bool fromQuote;
  final VoidCallback onChanged;
  const _JobView({required this.api, required this.job, required this.fromQuote, required this.onChanged});

  Future<void> _act(BuildContext context, JobAction a) async {
    final said = await runJobAction(context, api, job, a);
    if (said != null && context.mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(said)));
  }

  Widget _heading(String text) => Padding(
        padding: const EdgeInsets.only(top: 20, bottom: 6),
        child: Text(text, style: const TextStyle(fontSize: 12, letterSpacing: 1.2, color: Color(0xFF6B625B), fontWeight: FontWeight.w600)),
      );

  Widget _line(String label, String value) => _said(label, Text(value, style: const TextStyle(fontWeight: FontWeight.w500)));

  Widget _said(String label, Widget value) => Padding(
        padding: const EdgeInsets.symmetric(vertical: 3),
        child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
          SizedBox(width: 130, child: Text(label, style: const TextStyle(color: Color(0xFF6B625B)))),
          Expanded(child: value),
        ]),
      );

  String _kindWord(String kind) => kind.isEmpty ? 'Document' : '${kind[0].toUpperCase()}${kind.substring(1).replaceAll('_', ' ')}';

  String _q(int milli) => quantityFromMilli(milli);

  void _openItem(BuildContext context, JobStockLine l) => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => ItemPage(api: api, itemId: l.itemId, name: l.name)));

  @override
  Widget build(BuildContext context) {
    final j = job, quote = fromQuote || api is! AfterYesApi ? null : j.documents.where((d) => d.kind == 'quotation').firstOrNull;
    return PageTag(kind: 'job', id: j.id, label: 'Job: ${j.description}', questions: const <OrbQuestion>[OrbQuestion('margin', 'What is the margin on this job?', 'What is the margin on this job?')], ask: OrbAsker.forPage(api, 'job', j.id).ask, child: Scaffold(
      appBar: AppBar(actions: [
        if (j.status != 'cancelled')
          PopupMenuButton<JobAction>(
            key: const Key('job-page-menu'),
            tooltip: 'Do something with this job',
            onSelected: (a) => _act(context, a),
            itemBuilder: (_) => [for (final a in jobActionsFor(job)) PopupMenuItem<JobAction>(value: a, child: Text(jobActionLabel(a)))],
          ),
      ]),
      body: SafeArea(
        child: ListView(padding: const EdgeInsets.fromLTRB(20, 12, 20, 24), children: [
          Text(j.description, key: const Key('job-title'), style: const TextStyle(fontSize: 22, fontWeight: FontWeight.w600)),
          const SizedBox(height: 8),
          PersonHeading(api: api, id: j.partyId, name: j.customer, nameKey: const Key('job-customer'), size: 20, onBack: onChanged),
          _line('Status', j.workDone && j.status == 'open' ? 'Work done, still to fix' : choiceWords(j.status)),
          if (j.place != null || j.site.isNotEmpty) _said('Where', MapAddress(j.place ?? Place(address: j.site), key: const Key('job-address'), note: true)),
          _line('When', j.scheduledOn.isEmpty ? 'No day yet' : jobDaysWords(j.scheduledOn, j.endsOn)),
          if (j.assignee.isNotEmpty) _line('With', j.assignee),
          if (j.reference.isNotEmpty) _line('Reference', j.reference),
          if (j.status == 'open' || quote != null)
            Padding(
              padding: const EdgeInsets.only(top: 12),
              child: Wrap(spacing: 8, runSpacing: 8, children: [
                if (j.status == 'open') OutlinedButton.icon(key: const Key('job-days'), onPressed: () => _act(context, JobAction.move), icon: const Icon(Icons.calendar_today_outlined, size: 18), label: Text(j.scheduledOn.isEmpty ? 'Choose the days' : 'Change the days')),
                if (j.status == 'open' && j.place == null && j.site.isEmpty) OutlinedButton.icon(key: const Key('job-where-add'), onPressed: () => _act(context, JobAction.where), icon: const Icon(Icons.place_outlined, size: 18), label: const Text('Say where it is')),
                if (quote != null) OutlinedButton.icon(key: const Key('job-next'), onPressed: () => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => AfterYesPage(api: api, quotationId: quote.id))), icon: const Icon(Icons.checklist, size: 18), label: const Text('Material and money')),
              ]),
            ),
          if (api is SignOffApi && (j.workDone || j.status == 'done')) FinishedCard(api: api, jobId: j.id),
          if (j.openSnagList.isNotEmpty) ...[
            _heading('OPEN SNAGS'),
            for (final s in j.openSnagList) SnagCard(api: api, jobId: j.id, customer: j.customer, snag: s, onChanged: onChanged),
          ],
          if (j.fixedSnags.isNotEmpty) FixedSnags(snags: j.fixedSnags),
          if (api is JobPhotoApi) ...[_heading('PHOTOS'), JobPhotos(api: api, jobId: j.id, photos: j.photos, open: j.status != 'cancelled', onChanged: onChanged)],
          if (j.linked > 0) ...[
            _heading('MONEY'),
            _line('Quoted', randFromMinor(j.quotedMinor)),
            _line('Invoiced', randFromMinor(j.invoicedMinor)),
            _line('Paid', randFromMinor(j.paidMinor)),
            _line('Spent', randFromMinor(j.spentMinor)),
            _line('Left over', randFromMinor(j.leftOverMinor)),
            if (j.fixedSnags.fold(0, (t, s) => t + (s.costMinor ?? 0)) case final int cost when cost > 0) _line('Snags took', '${randFromMinor(cost)} of stock'),
          ],
          if (j.documents.isNotEmpty) ...[
            _heading('DOCUMENTS FOR THIS JOB'),
            for (final d in j.documents)
              ListTile(
                key: Key('job-doc-${d.id}'),
                dense: true,
                contentPadding: EdgeInsets.zero,
                title: Text('${_kindWord(d.kind)}${d.number == null ? '' : ' #${d.number}'}'),
                trailing: const Icon(Icons.chevron_right),
                onTap: () => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => RecordPage(api: api, kind: 'document', id: d.id))),
              ),
          ],
          if (j.orders.isNotEmpty) JobOrders(orders: j.orders, onOpen: (id) => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => RecordPage(api: api, kind: 'document', id: id)))),
          if (api is PapersApi) ...[_heading('PAPERS'), PaperShelf(api: api, jobId: j.id)],
          _heading('TIME WORKED'),
          OutlinedButton.icon(key: const Key('job-log-time'), onPressed: () => showLogTimeDialog(context, api, job: j), icon: const Icon(Icons.timer_outlined), label: const Text('Log time')),
          if (j.time.isEmpty) const Padding(padding: EdgeInsets.only(top: 8), child: Text('No time has been logged on this job.', key: Key('job-no-time'))),
          for (final t in j.time)
            Padding(
              padding: const EdgeInsets.symmetric(vertical: 4),
              child: Row(children: [
                Expanded(child: Text('${t.workedOn} · ${hoursText(t.minutes)}${t.note.isEmpty ? '' : ' · ${t.note}'}${t.costMinor == null ? '' : ' · ${randFromMinor(t.costMinor!)}'}')),
                IconButton(key: Key('job-time-void-${t.id}'), tooltip: 'Remove this entry', icon: const Icon(Icons.close, size: 18), onPressed: () => voidTimeEntry(context, api, job: j, timeId: t.id)),
              ]),
            ),
          if (j.time.isNotEmpty) Padding(padding: const EdgeInsets.only(top: 4), child: Text('Total ${hoursText(j.labourMinutes)}${j.labourCostMinor == null ? '' : ' · labour cost ${randFromMinor(j.labourCostMinor!)}'}', key: const Key('job-time-total'), style: const TextStyle(fontWeight: FontWeight.w600))),
          _heading('STOCK'),
          if (j.stockHeld.isNotEmpty || j.stockIssued.isNotEmpty) Padding(
            padding: const EdgeInsets.only(bottom: 8),
            child: Wrap(spacing: 8, runSpacing: 8, children: [
              if (j.stockHeld.isNotEmpty && j.status == 'open') FilledButton.icon(key: const Key('job-load'), onPressed: () => loadTheJob(context, api, j.id), icon: const Icon(Icons.local_shipping_outlined), label: const Text('Load what is here for it')),
              if (j.stockIssued.isNotEmpty) OutlinedButton.icon(key: const Key('job-came-back'), onPressed: () => whatCameBack(context, api, j.id), icon: const Icon(Icons.undo, size: 18), label: const Text('Something came back')),
            ]),
          ),
          Wrap(spacing: 8, runSpacing: 8, children: [
            OutlinedButton.icon(key: const Key('job-issue-stock'), onPressed: () => showJobStockDialog(context, api, job: j, issue: true), icon: const Icon(Icons.output_outlined), label: const Text('Take one product out')),
            OutlinedButton.icon(key: const Key('job-hold-stock'), onPressed: () => showJobStockDialog(context, api, job: j, issue: false), icon: const Icon(Icons.bookmark_border), label: const Text('Keep one product for it')),
          ]),
          if (j.stockIssued.isEmpty && j.stockHeld.isEmpty) const Padding(padding: EdgeInsets.only(top: 8), child: Text('No stock has been issued or held for this job.', key: Key('job-no-stock'))),
          if (j.stockHeld.isNotEmpty) ...[
            _heading('HELD FOR THIS JOB'),
            for (final h in j.stockHeld)
              InkWell(
                onTap: () => _openItem(context, h),
                child: Padding(padding: const EdgeInsets.symmetric(vertical: 6), child: Text('${h.name} · ${_q(h.remainingMilli)} ${h.unit} still held (of ${_q(h.quantityMilli)})${h.tied == 'name' ? ' · by name' : ''}')),
              ),
          ],
          if (j.stockIssued.isNotEmpty) ...[
            _heading('ISSUED TO THIS JOB'),
            for (final u in j.stockIssued)
              InkWell(
                onTap: () => _openItem(context, u),
                child: Padding(padding: const EdgeInsets.symmetric(vertical: 6), child: Text('${u.name} · ${_q(u.quantityMilli)} ${u.unit} · ${u.occurredOn}${u.valueMinor == null ? '' : ' · cost ${randFromMinor(u.valueMinor!)}'}${u.tied == 'name' ? ' · by name' : ''}')),
              ),
            if (j.stockCostMinor != null) Padding(padding: const EdgeInsets.only(top: 6), child: Text('Stock cost to this job: ${randFromMinor(j.stockCostMinor!)}', key: const Key('job-stock-cost'), style: const TextStyle(fontWeight: FontWeight.w600))),
          ],
        ]),
      ),
    ));
  }
}
