// One customer's path from quote to paid (docs/decisions/quote-to-paid.md and after-the-yes.md): the yes, the deposit, the material, the work and the last payment, one under the other; the one it is at stands open with a question and one button (path_steps.dart). Nothing is typed again: it all comes from the quote they accepted. Each step is approved on the spot, and any of them can be left out.
import 'dart:async';

import 'package:flutter/material.dart';

import '../../core/office_theme.dart';
import '../../core/orb_answer.dart' show OrbLetter, SendBy;
import '../../core/page_scope.dart';
import '../../core/plain_words.dart';
import '../../core/records_changed.dart';
import '../../core/ui/approval_here.dart';
import '../../core/ui/crumb.dart';
import '../../core/ui/days_field.dart';
import '../../core/ui/person_heading.dart';
import '../../data/after_yes.dart';
import '../../data/job_days.dart';
import '../../data/material.dart' show MadeOrder, Need;
import '../../data/stock_line.dart' show ShortJob, ShortLine, shoppingWords;
import '../../data/where_choice.dart';
import '../../engine/engine_api.dart';
import '../../engine/job_actions.dart' show workIsDone;
import '../../engine/job_page.dart' show openJob;
import '../../engine/print_button.dart' show openShareSheet, sendLetter;
import '../../engine/record_page.dart' show RecordPage;
import '../../slice_model.dart' show randFromMinor;
import 'after_yes_parts.dart';
import 'maker_words.dart' show whoShort;
import 'path_steps.dart';
import 'path_words.dart';
import 'quote_maker_page.dart';
import 'material_card.dart';
import 'material_choice.dart';

class AfterYesPage extends StatefulWidget {
  const AfterYesPage({super.key, required this.api, required this.quotationId});
  final EngineApi api;
  final int quotationId;

  @override
  State<AfterYesPage> createState() => _AfterYesPageState();
}

class _AfterYesPageState extends State<AfterYesPage> with ReloadOnChange<AfterYesPage> {
  AfterYes? _y;
  String? _problem;
  bool _busy = false, _noDeposit = false;
  int? _percent, _amountMinor;
  int _asked = 0;
  Timer? _soon;
  final TextEditingController _words = TextEditingController();
  final WhereChoice _site = WhereChoice();
  final JobDaysChoice _days = JobDaysChoice();
  int? _who;
  late final MaterialChoice _material = MaterialChoice(widget.api, widget.quotationId)..addListener(() => mounted ? setState(() {}) : null);

  @override
  void initState() {
    super.initState();
    unawaited(_read());
  }

  @override
  void dispose() {
    _soon?.cancel();
    _material.dispose();
    _days.dispose();
    _site.dispose();
    _words.dispose();
    super.dispose();
  }

  @override
  void reload() => unawaited(_read());

  Future<void> _read() async {
    unawaited(_material.read());
    final api = widget.api, mine = ++_asked;
    if (api is! AfterYesApi) return;
    AfterYes? y;
    String? why;
    try {
      final r = await (api as AfterYesApi).quoteNext(widget.quotationId, percent: _percent, amountMinor: _amountMinor);
      y = parseAfterYes(r.status, r.body);
      final b = r.body;
      if (y == null) why = b is Map && b['message'] is String ? b['message'] as String : 'That could not be read. Try again.';
    } catch (_) {
      why = 'The Office did not answer. Try again.';
    }
    if (!mounted || mine != _asked) return;
    setState(() {
      if (y != null) {
        if (_y == null) {
          _site.start(y.site, y.pin);
          _words.text = y.jobWords;
          _noDeposit = y.noDeposit || (y.job != null && !y.started);   // planned with nothing asked for: that was decided
        }
        _y = y;
      }
      _problem = why;
    });
  }

  /// Another deposit: shown at once, worked out when the finger rests.
  void _deposit({int? percent, int? amountMinor}) {
    setState(() {
      _percent = percent;
      _amountMinor = amountMinor;
    });
    _soon?.cancel();
    _soon = Timer(const Duration(milliseconds: 250), () => unawaited(_read()));
  }

  YesInvoice? get _unsent => _y!.invoices.where((i) => !i.sent && i.outstandingMinor > 0).firstOrNull;

  /// The next thing, and what the button says about it.
  ({YesStep step, String words}) get _next {
    final y = _y!, unsent = _unsent, who = whoShort(y.customer), a = y.asked;
    if (!y.accepted) return (step: YesStep.yes, words: a == null || a.saidYes || a.options > 1 || !a.mayAccept ? 'Open the quote' : 'They said yes');
    if (y.mayInvoice && unsent != null) return (step: YesStep.send, words: 'Send it to $who');
    if (y.mayPay && y.invoices.any((i) => i.said != null && i.outstandingMinor > 0)) return (step: YesStep.said, words: 'Is the money in?');
    if (y.mayInvoice && !y.started && !_noDeposit) return (step: YesStep.deposit, words: 'Ask for the deposit');
    final job = y.job, open = job != null && !job.done && y.mayJob, today = todayIso();
    if (open && job.on != null && (job.to ?? job.on!).compareTo(today) <= 0) return (step: YesStep.wait, words: 'The work is done');   // its last day is here
    if (_material.unsent != null) return (step: YesStep.order, words: 'Send order #${_material.unsent!.number ?? _material.unsent!.id}');
    if (_paid && _material.waiting && !(y.job?.done ?? false)) return (step: YesStep.material, words: _material.missing ?? _material.words);
    if (y.mayJob && y.job == null) return (step: YesStep.job, words: 'Plan the job');
    final owed = y.invoices.where((i) => i.outstandingMinor > 0).firstOrNull;
    if (y.mayPay && owed != null && y.job != null && (!y.job!.done || y.leftMinor <= 0)) return (step: YesStep.paid, words: owed.part == 'deposit' ? 'They paid the deposit' : 'They paid it');
    if (y.mayInvoice && y.leftMinor > 0 && (y.job == null || y.job!.done)) return (step: YesStep.balance, words: y.started ? 'Invoice the balance' : 'Invoice all of it');
    if (open) return job.on == null ? (step: YesStep.days, words: 'Choose the days') : job.on!.compareTo(today) > 0 ? (step: YesStep.open, words: 'Open the job') : (step: YesStep.wait, words: 'The work is done');
    return (step: YesStep.done, words: 'Back to your quotes');
  }

  /// The money that was asked for before the work is in, or none was asked for: then the material can be ordered.
  bool get _paid {
    final asked = _y!.invoices.where((i) => i.part != 'balance').firstOrNull;
    return asked == null ? _noDeposit || !_y!.mayInvoice : asked.outstandingMinor == 0;
  }

  Future<void> _order() async {
    final had = _material.now!.made.map((o) => o.id).toSet();
    if (!await _send('quotation.order', _material.order, 'The material, from the quote')) return;
    _material.ordered();
    await _material.read();
    _material.toSend.addAll(<int>[for (final o in _material.now?.made ?? const <MadeOrder>[]) if (!had.contains(o.id)) o.id]);
    if (mounted) setState(() {});
  }

  Future<void> _local(Need n, bool on) async {
    final why = await _material.local(n, on);
    if (mounted) setState(() => _problem = why);
  }

  Future<void> _got(Need n) async {
    if (await _send('job.sourced', <String, Object?>{'jobId': _y!.job!.id, 'lines': <Object?>[<String, Object?>{'itemId': n.itemId, 'quantityMilli': n.lack!.milli}]}, 'Got it locally')) await _material.read();
  }

  Future<void> _list() async {
    final y = _y!, words = shoppingWords(<ShortJob>[ShortJob(jobId: y.job?.id ?? 0, customer: y.customer, what: y.what, from: '', started: false, lines: <ShortLine>[for (final n in _material.shopping) ShortLine(of: n.lack!, ordered: false, local: true)])]);
    final said = await sendLetter(widget.api, OrbLetter(to: '', message: words), words, SendBy.whatsapp);
    if (mounted) ScaffoldMessenger.maybeOf(context)?.showSnackBar(SnackBar(content: Text(said)));
  }

  /// Looked at once is enough: some suppliers are phoned.
  Future<void> _sendOrder(MadeOrder o) async {
    await openShareSheet(context, widget.api, 'document/${o.id}', documentId: o.id, quiet: true);
    _material.toSend.remove(o.id);
    await _material.read();
  }

  Future<void> _go() async {
    final y = _y!;
    switch (_next.step) {
      case YesStep.yes:
        _next.words == 'Open the quote' ? await _openQuote() : await _send('quotation.accept', <String, Object?>{'quotationId': y.id}, 'The customer agreed');
      case YesStep.deposit:
        await _send('quotation.invoice', <String, Object?>{'quotationId': y.id, 'part': 'deposit', if (_amountMinor != null) 'amountMinor': _amountMinor else 'percent': y.percent}, 'The deposit, from the quote');
      case YesStep.send:
        await _share(_unsent!.id);
      case YesStep.material:
        final ask = _material.question.currentContext;
        if (_material.missing == null) {
          await _order();
        } else if (ask != null) {
          await Scrollable.ensureVisible(ask, alignment: 0.3, duration: const Duration(milliseconds: 250));
        }
      case YesStep.order:
        await _sendOrder(_material.unsent!);
      case YesStep.job:
        final words = _words.text.trim(), site = _site.address;
        if (_site.problem != null) return setState(() => _problem = _site.problem);
        await _send('job.create', <String, Object?>{'partyId': y.customerId, 'description': words.isEmpty ? y.jobWords : words, 'quotationId': y.id, if (site.isNotEmpty) 'siteAddress': site, if (_site.pin != null) 'mapPin': _site.pin, ..._days.made, if (_who != null) 'assigneeId': _who}, 'The job, from the quote');
      case YesStep.balance:
        await _invoice(y.started ? 'balance' : 'full');
      case YesStep.said:
        await _paidIn(y.invoices.firstWhere((i) => i.said != null && i.outstandingMinor > 0));
      case YesStep.paid:
        await _paidIn(y.invoices.firstWhere((i) => i.outstandingMinor > 0));
      case YesStep.days:
        await _changeDays();
      case YesStep.open:
        await _openJob();
      case YesStep.wait:
        await _workDone();
      case YesStep.done:
        await Navigator.of(context).maybePop();
    }
  }

  Future<void> _changeDays() async {
    final j = _y!.job!, days = await askDays(context, from: j.on, to: j.to, weekends: j.weekends);
    if (days != null && mounted) await _send('job.schedule', <String, Object?>{'jobId': j.id, ...days}, 'The days of the job');
  }

  /// The quote itself: to change it, to choose between its two options, or to approve the yes they gave on their page.
  Future<void> _openQuote() async {
    await Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => QuoteMakerPage(api: widget.api, quotationId: _y!.id, title: _y!.customer)));
    if (mounted) await _read();
  }

  Future<void> _openJob() async {
    final read = await openJob(context, widget.api, _y!.job!.id, fromQuote: true);
    if (!mounted) return;
    if (!read) return setState(() => _problem = 'The job could not be read. Try again.');
    await _read();
  }

  /// Asks first what became of material that never came, and after it what came back.
  Future<void> _workDone() async {
    setState(() {
      _busy = true;
      _problem = null;
    });
    final sent = await workIsDone(context, widget.api, _y!.job!.id);
    if (!mounted) return;
    await _read();
    if (mounted) setState(() {
      _busy = false;
      if (!sent.approved) _problem = sent.said;
    });
  }

  Future<void> _confirm(int actionId) async {
    setState(() => _busy = true);
    final done = await decideHere(context, widget.api, actionId);
    if (!mounted) return;
    await _read();
    if (!mounted) return;
    setState(() {
      _busy = false;
      _problem = done.approved || done.settled ? null : done.said;
    });
  }

  /// The money came in: all that is owed on it, today, by EFT. The card shows it and each of these can be changed there.
  Future<void> _paidIn(YesInvoice i) async {
    if (i.said != null) return _confirm(i.said!.actionId);   // they said so themselves: that very payment waits, with their proof
    final d = DateTime.now();
    await _send('payment.record', <String, Object?>{
      'partyId': _y!.customerId,
      'amountMinor': i.outstandingMinor,
      'currency': _y!.currency,
      'occurredOn': '${d.year}-${'${d.month}'.padLeft(2, '0')}-${'${d.day}'.padLeft(2, '0')}',
      'method': 'eft',
      'allocations': <Object?>[<String, Object?>{'documentId': i.id, 'amountMinor': i.outstandingMinor}],
    }, 'They paid it');
  }

  Future<void> _invoice(String part) => _send('quotation.invoice', <String, Object?>{'quotationId': _y!.id, 'part': part}, part == 'balance' ? 'The balance, from the quote' : 'All of it, from the quote');

  Future<bool> _send(String capability, Map<String, Object?> payload, String said) async {
    FocusManager.instance.primaryFocus?.unfocus();
    setState(() {
      _busy = true;
      _problem = null;
    });
    final sent = await sendAndDecide(context, widget.api, capability, payload, said, keepsInput: true);
    if (!mounted) return false;
    if (sent.approved || sent.settled) await _read();
    if (!mounted) return false;
    setState(() {
      _busy = false;
      if (!sent.approved && sent.said != null) _problem = sent.said;
    });
    return sent.approved;
  }

  Future<void> _share(int id) async {
    await openShareSheet(context, widget.api, 'document/$id', documentId: id, quiet: true);
    if (mounted) await _read();
  }

  void _look(int id) => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => RecordPage(api: widget.api, kind: 'document', id: id)));

  @override
  Widget build(BuildContext context) {
    final y = _y;
    return PageTag(
      kind: 'quotation',
      id: widget.quotationId,
      label: y == null ? 'What comes next' : 'Quote: ${y.customer}',
      child: Scaffold(
        backgroundColor: OfficeColors.daylight,
        body: SafeArea(
          bottom: false,
          child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            Padding(padding: const EdgeInsets.fromLTRB(20, 8, 12, 0), child: Crumb(path: <String>['Quotes', if (y != null) '#${y.number}' else 'What comes next'], onBack: (_) => Navigator.of(context).maybePop())),
            Expanded(child: y == null ? _waiting() : _steps(y)),
          ]),
        ),
      ),
    );
  }

  Widget _waiting() => Padding(
        padding: const EdgeInsets.all(20),
        child: _problem == null
            ? const Text('Reading…', style: TextStyle(color: OfficeColors.quiet))
            : Column(crossAxisAlignment: CrossAxisAlignment.start, children: [Text(_problem!, key: const Key('yes-problem')), TextButton(key: const Key('yes-again'), onPressed: _read, child: const Text('Try again'))]),
      );

  Widget _steps(AfterYes y) {
    final step = _next.step, before = y.invoices.where((i) => i.part != 'balance').firstOrNull, after = y.invoices.where((i) => i.part == 'balance').firstOrNull;
    final owed = y.invoices.fold(0, (t, i) => t + i.outstandingMinor), money = step == YesStep.send || step == YesStep.paid || step == YesStep.said, job = y.job, full = before?.part == 'full', at = after ?? before;
    final ask = askOf(y, step, at), why = whyOf(y, step);
    PathStep one(String id, String name, {required bool done, required bool now, String note = '', Widget? child}) => PathStep(id: id, name: name, done: done && !now, now: now, note: note, ask: now ? ask : null, why: now ? why : null, child: child);
    return ListView(padding: const EdgeInsets.fromLTRB(20, 2, 20, 24), children: [
      PersonHeading(api: widget.api, id: y.customerId, name: y.customer, nameKey: const Key('yes-title'), onBack: _read),
      Text('${plain(y.what)}. ${randFromMinor(y.grossMinor)}.', style: const TextStyle(fontSize: 16, color: OfficeColors.quiet)),
      const SizedBox(height: 14),
      MoneyBar(inMinor: (y.grossMinor - y.leftMinor - owed).clamp(0, y.grossMinor), allMinor: y.grossMinor),
      const SizedBox(height: 14),
      PathSteps(go: _button(), steps: [
        one('quote', 'Quote #${y.number}', done: true, now: false, note: y.asked == null || y.asked!.sent ? 'Sent' : 'Made', child: Align(alignment: Alignment.centerLeft, child: TextButton(key: const Key('yes-quote'), onPressed: _busy ? null : _openQuote, child: const Text('Open the quote')))),
        one('yes', 'Said yes', done: y.accepted, now: step == YesStep.yes, note: y.saidYesOn == null ? '' : dayWords(y.saidYesOn!), child: y.accepted ? Text('They chose ${plain(y.what)}, for ${randFromMinor(y.grossMinor)}.', key: const Key('yes-chose')) : Wrap(spacing: 4, children: [
          TextButton(key: const Key('yes-nudge'), onPressed: _busy ? null : () => _share(y.id), child: Text(y.asked?.sent ?? false ? 'Send it again' : 'Send the quote')),
          if (_next.words != 'Open the quote') TextButton(key: const Key('yes-change'), onPressed: _busy ? null : _openQuote, child: const Text('Change the quote')),
        ])),
        one('deposit', full ? 'The invoice' : 'Deposit',
            done: before == null ? _noDeposit && y.accepted : before.outstandingMinor == 0,
            now: step == YesStep.deposit || (money && after == null),
            note: before == null ? (_noDeposit && y.accepted ? 'None asked' : '') : before.outstandingMinor == 0 ? '${randFromMinor(before.grossMinor)} in' : 'Not in yet',
            child: !y.accepted ? null : before != null
                ? InvoiceLine(invoice: before, onLook: () => _look(before.id), onSend: () => _share(before.id), onPaid: y.mayPay && !_busy ? () => _paidIn(before) : null)
                : !y.mayInvoice
                    ? const Text('Somebody who may make invoices asks for it.', style: TextStyle(color: OfficeColors.quiet))
                    : _noDeposit
                        ? Align(alignment: Alignment.centerLeft, child: TextButton(key: const Key('yes-deposit-after-all'), onPressed: () => setState(() => _noDeposit = false), child: const Text('Ask for one after all')))
                        : DepositChoice(
                            percent: _amountMinor != null ? null : _percent ?? y.percent,
                            // while another part is being worked out, the old figures are not shown beside the new percentage
                            depositMinor: _soon?.isActive == true ? null : y.depositMinor,
                            restMinor: _soon?.isActive == true ? null : y.restMinor,
                            why: y.depositNot,
                            onPercent: (p) => _deposit(percent: p),
                            onAmount: (a) => _deposit(amountMinor: a),
                            onNone: () => setState(() => _noDeposit = true),
                            onAll: _busy ? null : () => _invoice('full'),
                          )),
        if (_material.shown && y.accepted)
          one('material', 'Material',
              done: _material.now != null && _material.now!.ready && _material.now!.rows.every((r) => r.comingMilli == 0),
              now: step == YesStep.material || step == YesStep.order,
              note: _material.now == null ? '' : _material.now!.made.isNotEmpty ? 'Ordered' : _paid ? '' : 'After the deposit',
              child: MaterialSteps(choice: _material, now: step == YesStep.material, paid: _paid, busy: _busy, onOrder: _order, onLook: (o) => _look(o.id), onSend: _sendOrder, onLocal: _local, onGot: job == null || job.done ? null : _got, onList: _list)),
        one('job', 'The work',
            done: job?.done ?? false,
            now: step == YesStep.job || step == YesStep.days || step == YesStep.open || step == YesStep.wait,
            note: job == null ? '' : job.done ? 'Done' : <String>[job.on == null ? 'No day yet' : jobDaysWords(job.on!, job.to), if (job.who != null) job.who!].join(', '),
            child: !y.accepted ? null : job != null
                ? JobLine(job: job, onOpen: _busy || step == YesStep.open ? null : _openJob, onDays: y.mayJob && !job.done && !_busy && step != YesStep.days ? _changeDays : null, onDone: y.mayJob && !job.done && !_busy && step != YesStep.wait ? _workDone : null)
                : !y.mayJob
                    ? const Text('Somebody who plans the work makes the job.', style: TextStyle(color: OfficeColors.quiet))
                    : step == YesStep.job ? JobPlan(api: widget.api, words: _words, site: _site, days: _days, people: y.people, who: _who, onWho: (w) => setState(() => _who = w)) : null),
        one('last', 'Last payment',
            done: y.accepted && y.leftMinor == 0 && owed == 0,
            now: step == YesStep.balance || (money && after != null),
            note: y.leftMinor == 0 && after == null ? '' : after == null ? (y.started ? randFromMinor(y.leftMinor) : '') : after.outstandingMinor == 0 ? '${randFromMinor(after.grossMinor)} in' : 'Not in yet',
            child: after != null
                ? InvoiceLine(invoice: after, onLook: () => _look(after.id), onSend: () => _share(after.id), onPaid: y.mayPay && !_busy ? () => _paidIn(after) : null)
                : y.accepted && y.leftMinor > 0 && y.started && y.mayInvoice && step != YesStep.balance ? Align(alignment: Alignment.centerLeft, child: TextButton(key: const Key('yes-balance-now'), onPressed: _busy ? null : () => _invoice('balance'), child: const Text('Invoice it now'))) : null),
        // always there, and it holds nothing up (Pierre, 2027-01-01)
        one('marketing', 'Marketing', done: y.marketing?.shown ?? false, now: false, note: y.marketing == null ? 'After the work' : y.marketing!.shown ? 'Shown' : y.marketing!.says, child: y.marketing == null ? null : Wrap(crossAxisAlignment: WrapCrossAlignment.center, spacing: 8, children: [if (y.marketing!.shown) Text(y.marketing!.says, key: const Key('yes-shown-where')), TextButton(key: const Key('yes-marketing'), onPressed: _busy ? null : _openJob, child: Text(y.marketing!.ready ? 'Make a post' : 'Photos, sign-off and posts'))])),
      ]),
      if (step == YesStep.done) Padding(padding: const EdgeInsets.only(top: 10), child: _button()),
    ]);
  }

  Widget _button() => Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        if (_problem != null) Padding(padding: const EdgeInsets.only(bottom: 8), child: Text(_problem!, key: const Key('yes-problem'), style: const TextStyle(fontSize: 14, color: OfficeColors.care))),
        FilledButton(
          key: const Key('yes-go'),
          style: FilledButton.styleFrom(minimumSize: const Size.fromHeight(52), padding: const EdgeInsets.symmetric(horizontal: 14), shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(26))),
          onPressed: _busy || (_soon?.isActive ?? false) || (_next.step == YesStep.deposit && _y!.depositMinor == null) || (_next.step == YesStep.material && _material.working) ? null : _go,
          child: FittedBox(fit: BoxFit.scaleDown, child: Text(_busy ? 'One moment…' : _next.words, key: const Key('yes-next'), maxLines: 1, style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w600))),
        ),
      ]);
}
