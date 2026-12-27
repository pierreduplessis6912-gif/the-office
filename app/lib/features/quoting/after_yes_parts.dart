// The parts of the page after a yes (after_yes_page.dart): a step's card, how much deposit, an invoice that was made, and what a job needs that the quote does not say.
import 'package:flutter/material.dart';

import '../../core/office_theme.dart';
import '../../core/plain_words.dart';
import '../../core/ui/day_field.dart';
import '../../data/after_yes.dart';
import '../../slice_model.dart' show randFromMinor;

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
        decoration: BoxDecoration(color: OfficeColors.paper, borderRadius: BorderRadius.circular(16), border: Border.all(color: now ? OfficeColors.orb : OfficeColors.line, width: now ? 1.5 : 1)),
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
  late final TextEditingController _typed = TextEditingController(text: '${widget.percent ?? ''}');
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
    _typed.dispose();
    _rand.dispose();
    super.dispose();
  }

  void _step(int by) {
    // to the next multiple of five, so that 83 goes to 85 or 80
    final now = widget.percent ?? _last, to = (by > 0 ? (now ~/ 5 + 1) * 5 : ((now - 1) ~/ 5) * 5).clamp(1, 99);
    _typed.text = '$to';
    _last = to;
    widget.onPercent(to);
  }

  void _said(String t) {
    final p = int.tryParse(t.trim());
    if (p == null || p < 1 || p > 99) return;
    _last = p;
    widget.onPercent(p);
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
        Row(children: [
          _round(const Key('yes-less'), Icons.remove, 'Less deposit', () => _step(-1)),
          const SizedBox(width: 10),
          SizedBox(
            width: MediaQuery.textScalerOf(context).scale(28) * 1.5,
            child: TextField(
              key: const Key('yes-percent'),
              controller: _typed,
              keyboardType: TextInputType.number,
              textAlign: TextAlign.right,
              style: officeFigure(size: 28),
              decoration: const InputDecoration(border: InputBorder.none, enabledBorder: InputBorder.none, contentPadding: EdgeInsets.symmetric(vertical: 6)),
              onTap: () => _typed.selection = TextSelection(baseOffset: 0, extentOffset: _typed.text.length),
              onChanged: _said,
            ),
          ),
          ExcludeSemantics(child: Text('%', style: officeFigure(size: 28))),
          const SizedBox(width: 16),
          _round(const Key('yes-more'), Icons.add, 'More deposit', () => _step(1)),
        ]),
      const SizedBox(height: 4),
      if (widget.why != null)
        Text(widget.why!, key: const Key('yes-why'), style: const TextStyle(fontSize: 14, color: OfficeColors.orb))
      else
        Text(d == null || rest == null ? 'Working it out…' : '${randFromMinor(d)} now, ${randFromMinor(rest)} when the work is done', key: const Key('yes-comes-to'), style: const TextStyle(fontSize: 15, height: 1.35)),
      Wrap(spacing: 4, children: [
        TextButton(
          key: const Key('yes-kind'),
          style: _left,
          onPressed: () {
            setState(() => _amount = !_amount);
            if (!_amount) {
              _typed.text = '$_last';
              widget.onPercent(_last);
            }
          },
          child: Text(_amount ? 'Use a percentage' : 'Say an amount'),
        ),
        TextButton(key: const Key('yes-none'), style: _left, onPressed: widget.onNone, child: const Text('No deposit')),
        TextButton(key: const Key('yes-all'), style: _left, onPressed: widget.onAll, child: const Text('Invoice all of it now')),
      ]),
    ]);
  }

  Widget _round(Key key, IconData icon, String label, VoidCallback onTap) => IconButton.outlined(key: key, tooltip: label, onPressed: onTap, icon: Icon(icon, color: OfficeColors.orb), constraints: const BoxConstraints.tightFor(width: 48, height: 48));
}

/// An invoice that was made: what it comes to, whether it was sent, seen and paid.
class InvoiceLine extends StatelessWidget {
  const InvoiceLine({super.key, required this.invoice, required this.onLook, required this.onSend});
  final YesInvoice invoice;
  final VoidCallback onLook, onSend;

  @override
  Widget build(BuildContext context) {
    final i = invoice, paid = i.outstandingMinor == 0, partly = !paid && i.outstandingMinor < i.grossMinor;
    return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      Text('Invoice${i.number == null ? '' : ' #${i.number}'}, ${randFromMinor(i.grossMinor)}', style: const TextStyle(fontSize: 16)),
      Text(paid ? 'Paid' : '${partly ? '${randFromMinor(i.outstandingMinor)} still to be paid' : 'Not paid yet'}, ${i.opened ? 'opened by the customer' : i.sent ? 'sent' : 'not sent yet'}', key: Key('yes-invoice-${i.part}'), style: _quiet.copyWith(color: paid ? _good : null)),
      Wrap(spacing: 4, children: [
        TextButton(key: Key('yes-look-${i.part}'), style: TextButton.styleFrom(padding: const EdgeInsets.only(right: 10)), onPressed: onLook, child: const Text('Look at it')),
        if (i.sent && !paid) TextButton(key: Key('yes-resend-${i.part}'), onPressed: onSend, child: const Text('Send it again')),
      ]),
    ]);
  }
}

class JobLine extends StatelessWidget {
  const JobLine({super.key, required this.job});
  final YesJob job;

  @override
  Widget build(BuildContext context) => Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text(plain(job.description), style: const TextStyle(fontSize: 16)),
        Text(<String>[job.on == null ? 'No day yet' : dayWords(job.on!), if (job.who != null) job.who!, if (job.done) 'done'].join(', '), key: const Key('yes-job'), style: _quiet),
      ]);
}

/// What the quote does not say about the work: when, and who. The rest is filled in and can be changed.
class JobPlan extends StatelessWidget {
  const JobPlan({super.key, required this.words, required this.site, required this.on, required this.people, required this.who, required this.onWho, required this.short});
  final TextEditingController words, site, on;
  final List<({int id, String name})> people;
  final int? who;
  final ValueChanged<int?> onWho;

  /// Not its turn yet: only a word about it.
  final bool short;

  @override
  Widget build(BuildContext context) => short
      ? const Text('When, and who does it.', style: _quiet)
      : Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          DayField(key: const Key('yes-day'), controller: on, label: 'Which day', optional: true),
          if (people.isNotEmpty) ...[
            const Padding(padding: EdgeInsets.only(top: 14, bottom: 4), child: Text('Who does it', style: _quiet)),
            Wrap(spacing: 8, children: [for (final p in people) ChoiceChip(key: Key('yes-who-${p.id}'), label: Text(p.name), selected: who == p.id, onSelected: (v) => onWho(v ? p.id : null))]),
          ],
          TextField(key: const Key('yes-site'), controller: site, decoration: const InputDecoration(labelText: 'Where')),
          TextField(key: const Key('yes-words'), controller: words, maxLength: 200, decoration: const InputDecoration(labelText: 'What', counterText: '')),
        ]);
}
