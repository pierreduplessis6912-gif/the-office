// The page after a customer's yes (docs/decisions/after-the-yes.md): the deposit, the job and the balance, one under the other, and the red button that always says the next of them. Nothing is typed again: it all comes from the quote they accepted. Each step is approved on the spot, and any of them can be left out.
import 'dart:async';

import 'package:flutter/material.dart';

import '../../core/office_theme.dart';
import '../../core/orb_answer.dart' show OrbLetter;
import '../../core/page_scope.dart';
import '../../core/plain_words.dart';
import '../../core/records_changed.dart';
import '../../core/ui/approval_here.dart';
import '../../core/ui/crumb.dart';
import '../../core/ui/days_field.dart';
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
import 'material_card.dart';
import 'material_choice.dart';

enum _Step { deposit, send, material, order, job, days, open, said, paid, balance, wait, done }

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
  ({_Step step, String words}) get _next {
    final y = _y!, unsent = _unsent, who = whoShort(y.customer);
    if (y.mayInvoice && unsent != null) return (step: _Step.send, words: 'Send it to $who');
    if (y.mayPay && y.invoices.any((i) => i.said != null && i.outstandingMinor > 0)) return (step: _Step.said, words: 'Is the money in?');
    if (y.mayInvoice && !y.started && !_noDeposit) return (step: _Step.deposit, words: 'Ask for the deposit');
    final job = y.job, open = job != null && !job.done && y.mayJob, today = todayIso();
    if (open && job.on != null && (job.to ?? job.on!).compareTo(today) <= 0) return (step: _Step.wait, words: 'The work is done');   // its last day is here
    if (_material.unsent != null) return (step: _Step.order, words: 'Send order #${_material.unsent!.number ?? _material.unsent!.id}');
    if (_paid && _material.waiting && !(y.job?.done ?? false)) return (step: _Step.material, words: _material.missing ?? _material.words);
    if (y.mayJob && y.job == null) return (step: _Step.job, words: 'Plan the job');
    final owed = y.invoices.where((i) => i.outstandingMinor > 0).firstOrNull;
    if (y.mayPay && owed != null && y.job != null && (!y.job!.done || y.leftMinor <= 0)) return (step: _Step.paid, words: owed.part == 'deposit' ? 'They paid the deposit' : 'They paid it');
    if (y.mayInvoice && y.leftMinor > 0 && (y.job == null || y.job!.done)) return (step: _Step.balance, words: y.started ? 'Invoice the balance' : 'Invoice all of it');
    if (open) return job.on == null ? (step: _Step.days, words: 'Choose the days') : job.on!.compareTo(today) > 0 ? (step: _Step.open, words: 'Open the job') : (step: _Step.wait, words: 'The work is done');
    return (step: _Step.done, words: 'Back to your quotes');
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
    final said = await sendLetter(widget.api, OrbLetter(to: '', message: words), words, copy: false);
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
      case _Step.deposit:
        await _send('quotation.invoice', <String, Object?>{'quotationId': y.id, 'part': 'deposit', if (_amountMinor != null) 'amountMinor': _amountMinor else 'percent': y.percent}, 'The deposit, from the quote');
      case _Step.send:
        await _share(_unsent!);
      case _Step.material:
        final ask = _material.question.currentContext;
        if (_material.missing == null) {
          await _order();
        } else if (ask != null) {
          await Scrollable.ensureVisible(ask, alignment: 0.3, duration: const Duration(milliseconds: 250));
        }
      case _Step.order:
        await _sendOrder(_material.unsent!);
      case _Step.job:
        final words = _words.text.trim(), site = _site.address;
        if (_site.problem != null) return setState(() => _problem = _site.problem);
        await _send('job.create', <String, Object?>{'partyId': y.customerId, 'description': words.isEmpty ? y.jobWords : words, 'quotationId': y.id, if (site.isNotEmpty) 'siteAddress': site, if (_site.pin != null) 'mapPin': _site.pin, ..._days.made, if (_who != null) 'assigneeId': _who}, 'The job, from the quote');
      case _Step.balance:
        await _invoice(y.started ? 'balance' : 'full');
      case _Step.said:
        await _paidIn(y.invoices.firstWhere((i) => i.said != null && i.outstandingMinor > 0));
      case _Step.paid:
        await _paidIn(y.invoices.firstWhere((i) => i.outstandingMinor > 0));
      case _Step.days:
        await _changeDays();
      case _Step.open:
        await _openJob();
      case _Step.wait:
        await _workDone();
      case _Step.done:
        await Navigator.of(context).maybePop();
    }
  }

  Future<void> _changeDays() async {
    final j = _y!.job!, days = await askDays(context, from: j.on, to: j.to, weekends: j.weekends);
    if (days != null && mounted) await _send('job.schedule', <String, Object?>{'jobId': j.id, ...days}, 'The days of the job');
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

  Future<void> _share(YesInvoice i) async {
    await openShareSheet(context, widget.api, 'document/${i.id}', documentId: i.id, quiet: true);
    if (mounted) await _read();
  }

  void _look(int id) => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => RecordPage(api: widget.api, kind: 'document', id: id)));

  @override
  Widget build(BuildContext context) {
    final y = _y, typing = MediaQuery.viewInsetsOf(context).bottom > 0;
    return PageTag(
      kind: 'quotation',
      id: widget.quotationId,
      label: y == null ? 'What comes next' : 'Quote: ${y.customer}',
      child: Scaffold(
        backgroundColor: OfficeColors.daylight,
        body: SafeArea(
          bottom: false,
          child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            Padding(padding: const EdgeInsets.fromLTRB(20, 8, 12, 0), child: Crumb(path: <String>['Quotes', if (y != null) '#${y.number}', 'What comes next'], onBack: (_) => Navigator.of(context).maybePop())),
            Expanded(child: y == null ? _waiting() : _steps(y)),
            if (y != null && y.accepted && !typing) _dock(),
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
    if (!y.accepted) return const Padding(padding: EdgeInsets.all(20), child: Text('The customer has not said yes to this quote yet.', key: Key('yes-not-yet')));
    return ListView(padding: const EdgeInsets.fromLTRB(20, 4, 20, 24), children: [
      Text('${y.customer} said yes', key: const Key('yes-title'), style: officeFigure(size: 24)),
      const SizedBox(height: 2),
      Text('${plain(y.what)}, ${randFromMinor(y.grossMinor)}', style: const TextStyle(fontSize: 16, color: OfficeColors.quiet)),
      const SizedBox(height: 14),
      YesCard(
        title: before?.part == 'full' ? 'The invoice' : 'The deposit',
        now: step == _Step.deposit || ((step == _Step.send || step == _Step.paid || step == _Step.said) && after == null),
        done: before != null && before.outstandingMinor == 0,
        child: before != null
            ? InvoiceLine(invoice: before, onLook: () => _look(before.id), onSend: () => _share(before), onPaid: y.mayPay && !_busy ? () => _paidIn(before) : null)
            : !y.mayInvoice
                ? const Text('Somebody who may make invoices asks for it.', style: TextStyle(color: OfficeColors.quiet))
                : _noDeposit
                    ? Row(children: [const Expanded(child: Text('No deposit on this one.')), TextButton(key: const Key('yes-deposit-after-all'), onPressed: () => setState(() => _noDeposit = false), child: const Text('Ask for one'))])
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
                      ),
      ),
      if (_material.shown)
        YesCard(
          title: 'The material',
          now: step == _Step.material || step == _Step.order,
          done: _material.now != null && _material.now!.ready && _material.now!.rows.every((r) => r.comingMilli == 0),
          child: MaterialSteps(choice: _material, now: step == _Step.material, paid: _paid, busy: _busy, onOrder: _order, onLook: (o) => _look(o.id), onSend: _sendOrder, onLocal: _local, onGot: y.job == null || y.job!.done ? null : _got, onList: _list),
        ),
      YesCard(
        title: 'The job',
        now: step == _Step.job || step == _Step.days || step == _Step.open || step == _Step.wait,
        done: y.job?.done ?? false,
        child: y.job != null
            ? JobLine(job: y.job!, onOpen: _busy || step == _Step.open ? null : _openJob, onDays: y.mayJob && !y.job!.done && !_busy && step != _Step.days ? _changeDays : null, onDone: y.mayJob && !y.job!.done && !_busy && step != _Step.wait ? _workDone : null)
            : !y.mayJob
                ? const Text('Somebody who plans the work makes the job.', style: TextStyle(color: OfficeColors.quiet))
                : JobPlan(api: widget.api, words: _words, site: _site, days: _days, people: y.people, who: _who, onWho: (w) => setState(() => _who = w), short: step != _Step.job),
      ),
      YesCard(
        title: 'The balance',
        now: step == _Step.balance || ((step == _Step.send || step == _Step.paid || step == _Step.said) && after != null),
        done: y.leftMinor == 0,
        child: after != null
            ? InvoiceLine(invoice: after, onLook: () => _look(after.id), onSend: () => _share(after), onPaid: y.mayPay && !_busy ? () => _paidIn(after) : null)
            : y.leftMinor == 0
                ? const Text('Nothing is left to invoice.', style: TextStyle(color: OfficeColors.quiet))
                : Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Text(y.started ? '${randFromMinor(y.leftMinor)} when the work is done.' : 'What is left when the work is done.', key: const Key('yes-left')),
                    if (y.started && y.mayInvoice && step != _Step.balance) TextButton(key: const Key('yes-balance-now'), style: TextButton.styleFrom(padding: EdgeInsets.zero), onPressed: _busy ? null : () => _invoice('balance'), child: const Text('Invoice it now')),
                  ]),
      ),
    ]);
  }

  Widget _dock() => Material(
        color: OfficeColors.paper,
        child: Container(
          decoration: const BoxDecoration(border: Border(top: BorderSide(color: OfficeColors.line))),
          padding: const EdgeInsets.fromLTRB(20, 10, 20, 16),
          child: SafeArea(
            top: false,
            child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              if (_problem != null) Padding(padding: const EdgeInsets.only(bottom: 8), child: Text(_problem!, key: const Key('yes-problem'), style: const TextStyle(fontSize: 14, color: OfficeColors.orb))),
              Padding(
                padding: const EdgeInsets.only(right: 68),   // the orb keeps its own place beside the button
                child: FilledButton(
                  key: const Key('yes-go'),
                  style: FilledButton.styleFrom(minimumSize: const Size.fromHeight(52), padding: const EdgeInsets.symmetric(horizontal: 14), shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(26))),
                  onPressed: _busy || (_soon?.isActive ?? false) || (_next.step == _Step.deposit && _y!.depositMinor == null) || (_next.step == _Step.material && _material.working) ? null : _go,
                  child: FittedBox(fit: BoxFit.scaleDown, child: Text(_busy ? 'One moment…' : _next.words, key: const Key('yes-next'), maxLines: 1, style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w600))),
                ),
              ),
            ]),
          ),
        ),
      );
}
