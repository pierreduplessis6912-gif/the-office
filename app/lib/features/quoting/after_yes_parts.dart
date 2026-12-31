// The parts of the page after a yes (after_yes_page.dart): a step's card, how much deposit, an invoice that was made, and what a job needs that the quote does not say.
import 'package:flutter/material.dart';

import '../../core/office_theme.dart';
import '../../core/plain_words.dart';
import '../../core/ui/days_field.dart';
import '../../core/ui/where.dart';
import '../../data/after_yes.dart';
import '../../data/job_days.dart';
import '../../data/where_choice.dart';
import '../../engine/engine_api.dart';
import '../../slice_model.dart' show randFromMinor;
import 'percent_step.dart';

const Color _good = Color(0xFF2F6B46);
const TextStyle _quiet = TextStyle(fontSize: 14, color: OfficeColors.quiet, height: 1.35);

class YesCard extends StatelessWidget {
  const YesCard({super.key, required this.title, required this.now, required this.done, required this.child});
  final String title;

  /// The step the red button is about.
  final bool now, done;
  final Widget child;

  @override
  Widget build(BuildContext context) => Container(
        margin: const EdgeInsets.only(bottom: 12),
        padding: const EdgeInsets.fromLTRB(16, 12, 16, 14),
        decoration: BoxDecoration(color: OfficeColors.paper, borderRadius: BorderRadius.circular(16), border: Border.all(color: now ? OfficeColors.act : OfficeColors.line, width: now ? 1.5 : 1)),
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Row(children: [
            Expanded(child: Text(title, style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w600))),
            if (done) const Icon(Icons.check_circle, size: 20, color: _good, semanticLabel: 'Done'),
          ]),
          const SizedBox(height: 6),
          child,
        ]),
      );
}

/// Taps under a line start where the line starts.
final ButtonStyle _left = TextButton.styleFrom(padding: const EdgeInsets.only(right: 14));

/// How much to ask for before the work: a percentage, moved by five or typed, or an amount in rand.
class DepositChoice extends StatefulWidget {
  const DepositChoice({super.key, required this.percent, required this.depositMinor, required this.restMinor, required this.why, required this.onPercent, required this.onAmount, required this.onNone, required this.onAll});

  /// Null while an amount is asked for instead.
  final int? percent, depositMinor, restMinor;
  final String? why;
  final ValueChanged<int> onPercent, onAmount;
  final VoidCallback onNone;
  final VoidCallback? onAll;

  @override
  State<DepositChoice> createState() => _DepositChoiceState();
}

class _DepositChoiceState extends State<DepositChoice> {
  final TextEditingController _rand = TextEditingController();
  bool _amount = false;
  int _last = 80;

  @override
  void initState() {
    super.initState();
    _last = widget.percent ?? _last;
  }

  @override
  void dispose() {
    _rand.dispose();
    super.dispose();
  }

  void _money(String t) {
    final r = double.tryParse(t.replaceAll(RegExp(r'[R\s,]'), ''));
    if (r != null && r > 0) widget.onAmount((r * 100).round());
  }

  @override
  Widget build(BuildContext context) {
    final d = widget.depositMinor, rest = widget.restMinor;
    return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      if (_amount)
        TextField(key: const Key('yes-amount'), controller: _rand, autofocus: true, keyboardType: const TextInputType.numberWithOptions(decimal: true), style: officeFigure(size: 24), decoration: const InputDecoration(labelText: 'Deposit, rand with VAT', prefixText: 'R '), onChanged: _money)
      else
        PercentStep(percent: widget.percent ?? _last, onPercent: (p) {
          _last = p;
          widget.onPercent(p);
        }),
      const SizedBox(height: 4),
      if (widget.why != null)
        Text(widget.why!, key: const Key('yes-why'), style: const TextStyle(fontSize: 14, color: OfficeColors.care))
      else
        Text(d == null || rest == null ? 'Working it out…' : '${randFromMinor(d)} now, ${randFromMinor(rest)} when the work is done', key: const Key('yes-comes-to'), style: const TextStyle(fontSize: 15, height: 1.35)),
      Wrap(spacing: 4, children: [
        TextButton(
          key: const Key('yes-kind'),
          style: _left,
          onPressed: () {
            setState(() => _amount = !_amount);
            if (!_amount) widget.onPercent(_last);
          },
          child: Text(_amount ? 'Use a percentage' : 'Say an amount'),
        ),
        TextButton(key: const Key('yes-none'), style: _left, onPressed: widget.onNone, child: const Text('No deposit')),
        TextButton(key: const Key('yes-all'), style: _left, onPressed: widget.onAll, child: const Text('Invoice all of it now')),
      ]),
    ]);
  }
}

/// An invoice that was made: what it comes to, whether it was sent, seen and paid.
class InvoiceLine extends StatelessWidget {
  const InvoiceLine({super.key, required this.invoice, required this.onLook, required this.onSend, this.onPaid});
  final YesInvoice invoice;
  final VoidCallback onLook, onSend;

  /// Somebody who may record a payment says that it came in.
  final VoidCallback? onPaid;

  @override
  Widget build(BuildContext context) {
    final i = invoice, paid = i.outstandingMinor == 0, partly = !paid && i.outstandingMinor < i.grossMinor;
    return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      Text('Invoice${i.number == null ? '' : ' #${i.number}'}, ${randFromMinor(i.grossMinor)}', style: const TextStyle(fontSize: 16)),
      if (!paid && i.said != null) Text(i.said!.proof ? 'They say they paid, and sent a proof' : 'They say they paid', key: Key('yes-said-${i.part}'), style: _quiet.copyWith(color: OfficeColors.care)),
      Text(paid ? 'Paid' : '${partly ? '${randFromMinor(i.outstandingMinor)} still to be paid' : 'Not paid yet'}, ${i.opened ? 'opened by the customer' : i.sent ? 'sent' : 'not sent yet'}', key: Key('yes-invoice-${i.part}'), style: _quiet.copyWith(color: paid ? _good : null)),
      Wrap(spacing: 4, children: [
        TextButton(key: Key('yes-look-${i.part}'), style: TextButton.styleFrom(padding: const EdgeInsets.only(right: 10)), onPressed: onLook, child: const Text('Look at it')),
        if (!paid && onPaid != null) TextButton(key: Key('yes-paid-${i.part}'), style: TextButton.styleFrom(padding: const EdgeInsets.only(right: 10)), onPressed: onPaid, child: Text(i.said != null ? 'Is it in your bank?' : 'They paid it')),
        if (i.sent && !paid) TextButton(key: Key('yes-resend-${i.part}'), onPressed: onSend, child: const Text('Send it again')),
      ]),
    ]);
  }
}

/// The job that was made of it: its days, and the way to it.
class JobLine extends StatelessWidget {
  const JobLine({super.key, required this.job, this.onOpen, this.onDays, this.onDone});
  final YesJob job;
  final VoidCallback? onOpen, onDays;

  /// When the red button is about something else, the work can still be done.
  final VoidCallback? onDone;

  @override
  Widget build(BuildContext context) => Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text(plain(job.description), style: const TextStyle(fontSize: 16)),
        Text(<String>[job.on == null ? 'No day yet' : jobDaysWords(job.on!, job.to), if (job.who != null) job.who!, if (job.done) 'done'].join(', '), key: const Key('yes-job'), style: _quiet),
        if (!job.done) Text(job.on == null ? 'In Jobs. Choose its days and it is on the calendar too.' : 'In Jobs and on the calendar.', key: const Key('yes-job-where'), style: _quiet),
        Wrap(spacing: 4, children: [
          if (onOpen != null) TextButton(key: const Key('yes-job-open'), style: _left, onPressed: onOpen, child: const Text('Open the job')),
          if (onDays != null) TextButton(key: const Key('yes-job-days'), style: _left, onPressed: onDays, child: Text(job.on == null ? 'Choose the days' : 'Change the days')),
        ]),
        if (onDone != null) TextButton(key: const Key('yes-work-done'), style: _left, onPressed: onDone, child: const Text('The work is done')),
      ]);
}

/// What the quote does not say about the work: when, and who. The rest is filled in and can be changed.
class JobPlan extends StatelessWidget {
  const JobPlan({super.key, required this.api, required this.words, required this.site, required this.days, required this.people, required this.who, required this.onWho, required this.short});
  final EngineApi api;
  final TextEditingController words;
  final WhereChoice site;
  final JobDaysChoice days;
  final List<({int id, String name})> people;
  final int? who;
  final ValueChanged<int?> onWho;

  /// Not its turn yet: only a word about it.
  final bool short;

  @override
  Widget build(BuildContext context) => short
      ? const Text('When, and who does it.', style: _quiet)
      : Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          DaysField(choice: days, dayKey: const Key('yes-day')),
          if (people.isNotEmpty) ...[
            const Padding(padding: EdgeInsets.only(top: 14, bottom: 4), child: Text('Who does it', style: _quiet)),
            Wrap(spacing: 8, children: [for (final p in people) ChoiceChip(key: Key('yes-who-${p.id}'), label: Text(p.name), selected: who == p.id, onSelected: (v) => onWho(v ? p.id : null))]),
          ],
          WhereField(fieldKey: const Key('yes-site'), choice: site, api: api),
          TextField(key: const Key('yes-words'), controller: words, maxLength: 200, decoration: const InputDecoration(labelText: 'What', counterText: '')),
        ]);
}
