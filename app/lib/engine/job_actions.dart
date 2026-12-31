// What a person can do to a job from the Jobs room: mark it done, note a snag, close a snag, change its days, cancel it, tie an invoice, quotation or expense to it. Every one only PROPOSES (the engine holds it for
// approval and checks every rule when it is approved); the app turns what was chosen or typed into the engine's payload and shows the engine's own reason on a refusal.
import 'package:flutter/material.dart';

import '../core/ui/days_field.dart';
import '../core/ui/approval_here.dart';
import '../core/ui/where.dart';
import '../data/where_choice.dart';
import '../features/stock/snag_page.dart' show openSnag;
import '../features/stock/work_done.dart';
import '../slice_model.dart' show randFromMinor;
import 'assistant_model.dart';
import 'engine_api.dart';

export '../features/stock/work_done.dart' show workIsDone;

enum JobAction { done, snag, closeSnag, move, where, cancel, tie }

/// What can be done to it now: when the work is done, only what is left to put right, and its money. A customer finds a loose strip long after that.
List<JobAction> jobActionsFor(JobEntry j) => j.status == 'cancelled' ? const <JobAction>[] : j.status == 'done' ? const <JobAction>[JobAction.snag, JobAction.tie] : j.workDone ? const <JobAction>[JobAction.closeSnag, JobAction.snag, JobAction.where, JobAction.tie] : JobAction.values;

String jobActionLabel(JobAction a) => switch (a) {
      JobAction.done => 'Mark done',
      JobAction.snag => 'Note a snag',
      JobAction.closeSnag => 'A snag is fixed',
      JobAction.move => 'Change the days',
      JobAction.where => 'Change where it is',
      JobAction.cancel => 'Cancel the job',
      JobAction.tie => 'Tie money to it',
    };

/// Sends one change, offers it for approval on the spot and returns the sentence to show.
Future<String?> sendJobProposal(BuildContext context, EngineApi api, String capability, Map<String, Object?> payload) async =>
    context.mounted ? (await sendAndDecide(context, api, capability, payload, 'Added from the Jobs screen')).said : null;

Future<String?> _ask(BuildContext context, String title, String label) {
  final c = TextEditingController();
  return showDialog<String>(
    context: context,
    builder: (ctx) => AlertDialog(
      title: Text(title),
      content: TextField(key: const Key('job-action-text'), controller: c, autofocus: true, decoration: InputDecoration(labelText: label)),
      actions: [
        TextButton(key: const Key('job-action-cancel'), onPressed: () => Navigator.of(ctx).pop(), child: const Text('Back')),
        FilledButton(key: const Key('job-action-ok'), onPressed: () => Navigator.of(ctx).pop(c.text.trim()), child: const Text('Continue')),
      ],
    ),
  );
}

/// Where the job is: words, the exact spot, or nothing, which is the customer's own address.
class _WhereDialog extends StatefulWidget {
  const _WhereDialog(this.api, this.job);
  final EngineApi api;
  final JobEntry job;

  @override
  State<_WhereDialog> createState() => _WhereDialogState();
}

class _WhereDialogState extends State<_WhereDialog> {
  late final Place? _at = widget.job.place;
  late final WhereChoice _where = _at != null && _at.theirs ? WhereChoice(theirs: _at) : WhereChoice(address: _at?.address ?? widget.job.site, pin: _at?.pin);

  @override
  void dispose() {
    _where.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => ListenableBuilder(
        listenable: _where,
        builder: (context, _) => AlertDialog(
          title: const Text('Where the job is'),
          content: SizedBox(width: 420, child: SingleChildScrollView(child: WhereField(fieldKey: const Key('job-where'), choice: _where, api: widget.api))),
          actions: [
            TextButton(key: const Key('job-action-cancel'), onPressed: () => Navigator.of(context).pop(), child: const Text('Back')),
            FilledButton(key: const Key('job-action-ok'), onPressed: _where.problem != null ? null : () => Navigator.of(context).pop(<String, Object?>{'siteAddress': _where.address.isEmpty ? null : _where.address, 'mapPin': _where.pin}), child: const Text('Continue')),
          ],
        ),
      );
}

Future<int?> _choose(BuildContext context, String title, List<MapEntry<int, String>> options) {
  return showDialog<int>(
    context: context,
    builder: (ctx) => SimpleDialog(
      title: Text(title),
      children: [
        if (options.isEmpty) const Padding(padding: EdgeInsets.all(16), child: Text('Nothing to choose from.', key: Key('job-action-none'))),
        for (final o in options) SimpleDialogOption(key: Key('job-action-pick-${o.key}'), onPressed: () => Navigator.of(ctx).pop(o.key), child: Text(o.value)),
      ],
    ),
  );
}

/// What is offered for tying: this customer's invoices and quotations, and any expense. Each is labelled so it can be told apart.
Future<List<MapEntry<int, String>>> tieOptions(EngineApi api, JobEntry job) async {
  final out = <MapEntry<int, String>>[];
  try {
    final r = await api.invoices();
    for (final i in parseInvoiceList(r.status, r.body)?.rows ?? <InvoiceEntry>[]) {
      if (i.customer == job.customer) out.add(MapEntry(i.id, 'Invoice${i.number == null ? '' : ' #${i.number}'} · ${randFromMinor(i.grossMinor)}'));
    }
  } catch (_) {}
  try {
    final r = await api.quotations();
    for (final q in parseQuoteList(r.status, r.body) ?? <AssistantQuote>[]) {
      if (q.customer == job.customer) out.add(MapEntry(q.id, 'Quotation${q.number == null ? '' : ' #${q.number}'} · ${randFromMinor(q.grossMinor)}'));
    }
  } catch (_) {}
  try {
    final r = await api.expenses();
    for (final e in parseExpenseList(r.status, r.body) ?? <AssistantExpense>[]) {
      out.add(MapEntry(e.id, 'Expense · ${e.supplier} · ${randFromMinor(e.grossMinor)}'));
    }
  } catch (_) {}
  return out;
}

/// Runs one action on a job and returns the sentence to show, or null when the person backed out.
Future<String?> runJobAction(BuildContext context, EngineApi api, JobEntry job, JobAction action) async {
  switch (action) {
    case JobAction.done:
      return (await workIsDone(context, api, job.id, said: 'Added from the Jobs screen')).said;
    case JobAction.snag:
      final said = await openSnag(context, api, job.id);
      return said == null || said.isEmpty ? null : said;
    case JobAction.closeSnag:
      if (job.openSnagList.isEmpty) return 'This job has no open snag.';
      final id = await _choose(context, 'Which one is fixed?', [for (final s in job.openSnagList) MapEntry(s.id, s.note)]);
      if (id == null) return null;
      return sendJobProposal(context, api, 'job.snag_close', <String, Object?>{'jobId': job.id, 'snagId': id});
    case JobAction.move:
      final days = await askDays(context, from: job.scheduledOn, to: job.endsOn.isEmpty ? null : job.endsOn, weekends: job.weekends);
      if (days == null || !context.mounted) return null;
      return sendJobProposal(context, api, 'job.schedule', <String, Object?>{'jobId': job.id, ...days});
    case JobAction.where:
      final at = await showDialog<Map<String, Object?>>(context: context, builder: (_) => _WhereDialog(api, job));
      if (at == null || !context.mounted) return null;
      return sendJobProposal(context, api, 'job.place', <String, Object?>{'jobId': job.id, ...at});
    case JobAction.cancel:
      final why = await _ask(context, 'Cancel the job', 'Why?');
      if (why == null) return null;
      if (why.isEmpty) return 'A job needs a reason to be cancelled.';
      return sendJobProposal(context, api, 'job.cancel', <String, Object?>{'jobId': job.id, 'reason': why});
    case JobAction.tie:
      final options = await tieOptions(api, job);
      if (!context.mounted) return null;
      final id = await _choose(context, 'Tie which one?', options);
      if (id == null) return null;
      return sendJobProposal(context, api, 'job.link', <String, Object?>{'jobId': job.id, 'documentId': id});
  }
}
