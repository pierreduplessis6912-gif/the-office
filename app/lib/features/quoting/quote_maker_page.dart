// The one page of a quote (docs/decisions/quote-page.md), from its first line until the customer agrees: making it, changing it later, approving, sending. Products from the books and the suppliers' lists, what goes with them, what they cost, the margin wheel and
// the total are there from the first line; every tap says what it did, with the way back; and the red button always says what comes next. What was chosen and what happens is in [Making]; every figure is the engine's.
import 'dart:async';

import 'package:flutter/material.dart';

import '../../core/office_theme.dart';
import '../../core/orb_answer.dart';
import '../../core/page_scope.dart';
import '../../core/plain_words.dart';
import '../../core/records_changed.dart';
import '../../core/ui/approval_here.dart';
import '../../core/ui/crumb.dart';
import '../../core/ui/goes_with.dart' show GoesWithPage;
import '../../core/ui/person_heading.dart' show openPerson;
import '../../data/after_yes.dart' show AfterYesApi;
import '../../data/approvable.dart' show Approvable;
import '../../data/draft_keeper.dart';
import '../../data/orb_asker.dart';
import '../../data/quote_compare.dart' show QuoteCompareApi;
import '../../data/quote_draft.dart';
import '../../data/quote_made.dart';
import '../../data/quote_said.dart';
import '../../engine/engine_api.dart';
import '../../engine/print_button.dart' show openShareSheet;
import '../../engine/record_page.dart' show RecordPage;
import '../../engine/shared_links_page.dart' show SharedLinksPage;
import 'after_yes_page.dart';
import 'maker_beside.dart';
import 'maker_customer.dart';
import 'maker_deposit.dart';
import 'maker_details.dart';
import 'maker_dock.dart';
import 'maker_find.dart';
import 'maker_fresh.dart';
import 'maker_photos.dart';
import 'maker_row.dart';
import 'maker_said.dart';
import 'maker_words.dart';
import 'making.dart';
import 'making_next.dart';
import 'quote_workspace_page.dart';

class QuoteMakerPage extends StatefulWidget {
  const QuoteMakerPage({super.key, required this.api, this.quotationId, this.title = '', this.keeper = const PhoneDraftKeeper(), this.clock, this.said});
  final EngineApi api;

  /// The quote to work on; null to make a new one.
  final int? quotationId;
  final String title;
  final DraftKeeper keeper;
  final DateTime Function()? clock;

  /// What was said to the orb to make it: it is on the page when it opens.
  final SaidOnQuote? said;

  @override
  State<QuoteMakerPage> createState() => _QuoteMakerPageState();
}

class _QuoteMakerPageState extends State<QuoteMakerPage> with ReloadOnChange<QuoteMakerPage> {
  late final Making _m = Making(api: widget.api, keeper: widget.keeper, madeId: widget.quotationId, spoken: widget.said);
  bool _forCustomer = false, _more = false, _filling = false;
  final TextEditingController _date = TextEditingController(), _until = TextEditingController(), _reference = TextEditingController();
  final GlobalKey<MakerFindState> _find = GlobalKey<MakerFindState>();
  final GlobalKey<MakerFreshState> _fresh = GlobalKey<MakerFreshState>();

  @override
  void initState() {
    super.initState();
    final d = (widget.clock ?? DateTime.now)();
    if (widget.quotationId == null) _m.quote.issuedOn = '${d.year}-${'${d.month}'.padLeft(2, '0')}-${'${d.day}'.padLeft(2, '0')}';
    _fill();
    for (final c in <TextEditingController>[_date, _until, _reference]) {
      c.addListener(_facts);
    }
    _m.addListener(_drawn);
    unawaited(_m.begin());
    _asks(widget.said);
  }

  @override
  void dispose() {
    _m
      ..removeListener(_drawn)
      ..dispose();
    _date.dispose();
    _until.dispose();
    _reference.dispose();
    super.dispose();
  }

  void _drawn() {
    _fill();
    if (mounted) setState(() {});
  }

  /// The boxes show what the quote says, after it was opened, put back or started over.
  void _fill() {
    _filling = true;
    for (final (c, v) in <(TextEditingController, String)>[(_date, _m.quote.issuedOn), (_until, _m.quote.validUntil), (_reference, _m.quote.reference)]) {
      if (c.text != v) c.text = v;
    }
    _filling = false;
  }

  void _facts() {
    if (!_filling) _m.facts(issuedOn: _date.text, until: _until.text, reference: _reference.text);
  }

  /// Something was recorded elsewhere (the orb did it, or a card): read the quote again, unless the person is in the middle of changing it.
  @override
  void reload() {
    if (_m.made != null && !_m.changed && !_m.sending && !_m.loading) unawaited(_m.load());
  }

  // ---- the next step ----

  Future<void> _next() async {
    if (_m.pending == null) {
      _m.finish();
      await _m.settled();   // closing a line can set the engine working: the step is about the quote as it then stands
      if (!mounted || _m.stale) return;
    }
    final step = _m.next.step;
    switch (step) {
      case NextStep.first:
        _find.currentState?.start();
      case NextStep.amount:
        _fresh.currentState?.show();
      case NextStep.which:
        _m.busy(false, why: 'There is more than one. Tap the one you mean, under the line.');
      case NextStep.price:
        final off = _m.bare == null ? _m.bareElsewhere : null;
        if (off != null) return _m.look(off);
        final r = _m.bare;
        if (r == null) return;
        _m.choose(r.key);
        if (r.costed && !_m.wheelNeeded) _m.openWheel(r.key);
        _m.busy(false, why: 'Type a price for ${plain(r.description)}${r.costed ? ', or turn the wheel' : ''}.');
      case NextStep.customer:
        await _customer();
      case NextStep.vat:
        _m.busy(false, why: 'Is VAT added to these prices? Choose it under the lines.');
      case NextStep.check:
      case NextStep.changes:
        await _approve();
      case NextStep.send:
        await _send();
      case NextStep.chosen:
        await _accepted(_m.made?.chosen);
      case NextStep.accepted:
        await _whichTaken();
      case NextStep.done:
        await _afterYes();
    }
  }

  Future<void> _customer({String said = ''}) async {
    final c = await chooseCustomer(context, widget.api, said: said);
    if (c != null && mounted) _m.setCustomer(c);
  }

  Future<void> _approve() async {
    if (_m.view == null) return;
    _m
      ..hush()
      ..busy(true);
    final p = _m.proposal, messenger = ScaffoldMessenger.maybeOf(context);
    final sent = await sendAndDecide(context, widget.api, p.capability, p.payload, 'Made on the quote page', keepsInput: true);
    if (!mounted) return;
    _m.busy(false, why: sent.problem);
    if (!sent.settled && !sent.waiting) return;
    final id = sent.documentId ?? _m.made?.id;
    if (sent.approved && id != null && await _m.becomes(id)) return;
    // left for later, or somebody else approves it: this page is finished with
    if (_m.made == null) await widget.keeper.forget();
    if (!mounted) return;
    messenger?.showSnackBar(SnackBar(content: Text(sent.said ?? sentToWait)));
    Navigator.of(context).pop();
  }

  Future<void> _send() async {
    final id = _m.made?.id;
    if (id == null) return;
    final went = await openShareSheet(context, widget.api, 'document/$id', documentId: id, quiet: true);
    if (went != null && mounted) await _m.wentOut(went);
  }

  /// Of two options, the person says which one was taken; the customer's own choice says it by itself.
  Future<void> _whichTaken() async {
    if (!_m.two) return _accepted(null);
    final i = await whichTaken(context, _m);
    if (i != null && mounted) await _accepted(i);
  }

  Future<void> _accepted(int? option) async {
    final id = _m.made?.id, waits = _m.made?.chosenAction;
    if (id == null) return;
    _m
      ..hush()
      ..busy(true);
    // what the customer chose waits already; when that one is gone (declined, or decided elsewhere) it is asked for again
    final held = waits == null ? null : await Approvable(widget.api, waits).card();
    if (!mounted) return;
    final sent = held != null ? await decideHere(context, widget.api, waits!) : await sendAndDecide(context, widget.api, 'quotation.accept', <String, Object?>{'quotationId': id, if (_m.two && option != null) 'option': option}, 'The customer agreed');
    if (!mounted) return;
    _m.busy(false, why: sent.problem);
    if (sent.approved && await _m.load()) {
      _m.tell('Accepted. Well done.');
      if (widget.api is AfterYesApi) await _afterYes();
    } else if (sent.said != null && sent.problem == null) {
      _m.tell(sent.said!);
    }
  }

  /// What the yes still has to become: the deposit, the job, the balance.
  Future<void> _afterYes() async => widget.api is AfterYesApi ? Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => AfterYesPage(api: widget.api, quotationId: _m.made!.id))) : Navigator.of(context).maybePop();

  // ---- leaving ----

  Future<void> _leave() async {
    final go = await showDialog<bool>(
      context: context,
      builder: (c) => AlertDialog(
        title: Text('Leave without these changes?', style: officeFigure(size: 22)),
        content: const Text('The quote stays as it was approved.'),
        actions: [
          TextButton(key: const Key('maker-leave'), onPressed: () => Navigator.of(c).pop(true), child: const Text('Leave', style: TextStyle(color: OfficeColors.quiet))),
          TextButton(key: const Key('maker-stay'), onPressed: () => Navigator.of(c).pop(false), child: const Text('Keep working')),
        ],
      ),
    );
    if (go == true && mounted) Navigator.of(context).pop();
  }

  /// What was said that only the page can ask back about: who it is, or another product to look at beside this one.
  void _asks(SaidOnQuote? said) => WidgetsBinding.instance.addPostFrameCallback((_) async {
        for (final c in said?.changes ?? const <SaidChange>[]) {
          if (mounted && c.what == SaidDo.customer && c.unsure) await _customer(said: c.name);
          if (mounted && c.what == SaidDo.compare) await besideSaid(context, _m, c);
        }
      });

  /// The orb on this page: a sentence that changes the quote changes it here, as a finger would. Anything else is answered as everywhere; about a made quote, about that quote.
  Future<OrbAnswer?> _ask(String sentence, String? previous) async {
    final api = widget.api, made = _m.made;
    if (api is QuoteSaidApi && !_m.locked && _m.shut == null && !_m.sending) {
      final r = await (api as QuoteSaidApi).quoteSaid(sentence, <Object?>[for (final l in _m.quote.lines) l.toJson()], open: _m.open), said = parseSaid(r.status, r.body);
      if (!mounted) return null;
      if (said != null && !said.isEmpty) {
        _m.heard(said);
        _asks(said);
        await _m.settled();
        return OrbAnswer('The quote', const <AnswerView>[], <String>[_m.said?.words ?? 'Done.'], onPage: true);
      }
    }
    final answer = await (made == null || _m.changed ? OrbAsker.at(api, const <String, Object?>{'kind': 'room', 'key': 'quotes'}) : OrbAsker.forPage(api, 'quotation', made.id)).ask(sentence, previous);
    if (mounted) reload();
    return answer;
  }

  void _workspace({bool instead = false}) {
    final id = _m.made?.id ?? widget.quotationId;
    if (id == null) return;
    final route = MaterialPageRoute<void>(builder: (_) => widget.api is QuoteCompareApi ? QuoteWorkspacePage(api: widget.api, quotationId: id, title: widget.title.isEmpty ? _m.quote.customer?.name ?? 'Quote' : widget.title) : RecordPage(api: widget.api, kind: 'document', id: id));
    instead ? Navigator.of(context).pushReplacement(route) : Navigator.of(context).push(route);
  }

  // ---- the page ----

  /// Under a line: which of several was meant, or a look at another product beside this one.
  Widget? _belowRow(DraftRow r) {
    if (_forCustomer || _m.locked || r.of != null) return null;
    final which = _m.quote.line(r.key)?.which ?? const <DraftWhich>[];
    if (which.isNotEmpty) return MakerWhich(name: shortName(r.description), which: which, onChoose: (w) => _m.settle(r.key, w));
    if (_m.two || _m.stale || _m.unsettled != null || r.key != _m.mainKey) return null;
    return Align(alignment: Alignment.centerLeft, child: TextButton(key: const Key('maker-compare'), style: TextButton.styleFrom(padding: EdgeInsets.zero), onPressed: _m.asking ? null : () => compareAnother(context, _m, r), child: const Text('Compare another product')));
  }

  Widget _row(DraftRow r) {
    final view = _m.view!, w = view.wheel, turned = _m.turning != null && w != null && w.keys.contains(r.key), at = turned ? w.step(_m.turning!) : 0, open = _m.open == r.key && !_forCustomer;
    final each = turned ? w.unitPrices[r.key]![at] : r.unitPriceMinor, line = _m.quote.line(r.key);
    return MakerRow(
      row: r,
      open: open,
      forCustomer: _forCustomer,
      costShown: view.costShown,
      unitPriceMinor: each,
      netMinor: turned ? w.lineNets[r.key]![at] : r.netMinor,
      marginPercent: turned ? _m.turning : r.marginPercent,
      below: _belowRow(r),
      turning: _m.about?.key == r.key,
      onKeeps: _forCustomer || _m.locked || view.wheel == null ? null : () => _m.aimed == r.key ? _m.shutWheel() : _m.openWheel(r.key),
      onTap: _forCustomer || _m.locked ? null : () {
        FocusManager.instance.primaryFocus?.unfocus();
        open ? _m.finish() : _m.choose(r.key);
      },
      tools: !open ? null : MakerTools(
        key: ValueKey<String>('tools-${r.key}'),
        row: r,
        unitPriceMinor: each,
        onQuantity: (q) => _m.setQuantity(r, q),
        onPrice: (p) => _m.setPrice(r, p),
        onRemove: () => _m.remove(r),
        onMargin: view.wheel == null || !r.costed || r.marginPercent == null ? null : () => _m.openWheel(r.key),
        onDone: () {
          FocusManager.instance.primaryFocus?.unfocus();
          _m.finish();
        },
        onWhole: r.of != null || line == null || line.exact ? null : (v) => _m.setWhole(r, v),
        onGoesWith: r.of != null || r.itemId == null || !view.costShown || (line?.exact ?? true) ? null : () async {
          await Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => GoesWithPage(api: widget.api, itemId: r.itemId!, name: plain(r.description), unit: r.unit ?? 'each')));
          if (mounted) unawaited(_m.ask());
        },
        onUnit: r.itemId != null || line == null ? null : (u) => _m.setUnit(r, u),
      ),
    );
  }

  List<Widget> _below(DraftView? view) => <Widget>[
        if (_m.pending != null)
          MakerFresh(key: _fresh, pending: _m.pending!, same: _m.sameMeasure, onAdd: _m.add, onNotNow: _m.notNow)
        else if (!_m.locked)
          MakerFind(key: _find, api: widget.api as QuoteDraftApi, marginPercent: view?.marginPercent == null || view!.marginPercent! < 0 ? null : view.marginPercent, onProduct: (p) => _m.start(Pending.product(p)), onWords: (t) => _m.start(Pending.words(t))),
        if (view == null && _m.pending == null && !_m.asking) const Padding(padding: EdgeInsets.fromLTRB(20, 14, 20, 0), child: Text('Start typing a product, a supplier or the work to be done. What it costs, what goes with it and the total come up as you go.', style: TextStyle(fontSize: 14, color: OfficeColors.quiet, height: 1.4))),
        if (view != null) ...[MakerDeposit(making: _m, forCustomer: false), MakerPhotos(making: _m, locked: _m.locked)],
        MakerDetails(
          open: _more,
          locked: _m.locked,
          date: _date,
          until: _until,
          reference: _reference,
          askVat: view != null && view.pricesAre.isEmpty,   // whether it is registered is asked, never assumed
          onVat: _m.setVat,
          onOpen: () => setState(() => _more = !_more),
          onOver: _m.made != null || (_m.quote.isEmpty && _m.pending == null) ? null : _m.startOver,
          onLinks: _m.made == null || !(_m.made!.linked || _m.made!.earlierSent) ? null : () => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => SharedLinksPage(api: widget.api, documentId: _m.made!.id, from: 'Quote'))),
          onHistory: _m.made == null ? null : () => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => RecordPage(api: widget.api, kind: 'document', id: _m.made!.id))),
        ),
      ];

  @override
  Widget build(BuildContext context) {
    final view = _m.view, who = _m.quote.customer, made = _m.made, shut = _m.shut, typing = MediaQuery.viewInsetsOf(context).bottom > 0;
    final opening = widget.quotationId != null && made == null, stage = _m.stage;
    final page = PopScope(
      canPop: !_m.changed,
      onPopInvokedWithResult: (gone, _) {
        if (!gone) unawaited(_leave());
      },
      child: Scaffold(
        backgroundColor: OfficeColors.daylight,
        body: SafeArea(
          bottom: false,
          child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            Padding(
              padding: const EdgeInsets.fromLTRB(20, 8, 12, 0),
              child: Row(children: [
                Expanded(child: Crumb(path: <String>['Quotes', made?.number != null ? '#${made!.number}' : widget.quotationId != null ? 'Quote' : 'New'], onBack: (_) => Navigator.of(context).maybePop())),
                if (view != null) FilterChip(key: const Key('maker-customer-sees'), label: const Text('Customer sees'), selected: _forCustomer, onSelected: (v) => setState(() => _forCustomer = v)),
              ]),
            ),
            if (opening)
              shut == null ? const Padding(padding: EdgeInsets.all(20), child: Text('Reading…', style: TextStyle(color: OfficeColors.quiet))) : MakerShut(why: shut, onAgain: _m.load, onLook: () => _workspace(instead: true))
            else ...[
              InkWell(key: const Key('maker-who'),
                onTap: _forCustomer ? null : made == null ? _customer : who?.id == null ? null : () => openPerson(context, widget.api, who!.id!),
                child: Padding(
                  padding: const EdgeInsets.fromLTRB(20, 4, 20, 10),
                  child: Row(children: [Flexible(child: Text(who?.name ?? 'Who is it for?', maxLines: 2, overflow: TextOverflow.ellipsis, style: officeFigure(size: 24, color: who == null ? OfficeColors.care : OfficeColors.ink))), if (made != null && who?.id != null && !_forCustomer) const Icon(Icons.chevron_right, color: OfficeColors.quiet)]),
                ),
              ),
              if (!typing) MakerStage(at: stage.at, words: stage.words),
              Expanded(
                child: Stack(children: [
                  // all of it stays built, so what is typed in the search is not lost when it scrolls away
                  SingleChildScrollView(
                    padding: EdgeInsets.only(bottom: typing ? 260 : 24),
                    child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                      if (_m.carried) const Padding(padding: EdgeInsets.fromLTRB(20, 0, 20, 8), child: Text('Carried on from where you left off.', key: Key('maker-carried'), style: TextStyle(fontSize: 14, color: OfficeColors.quiet))),
                      // with the lines, so that on a small phone they do not take the lines' room
                      if (_m.two) MakerTabs(making: _m, chosen: made?.chosen, onBeside: _m.locked || _m.asking || _m.stale ? null : () => lookBeside(context, _m)),
                      if (view != null) for (final r in view.rows) _row(r),
                      if (_forCustomer) ...[MakerDeposit(making: _m, forCustomer: true), const Padding(padding: EdgeInsets.fromLTRB(20, 14, 20, 0), child: Text('Your cost and what you keep are never on the customer’s side.', style: TextStyle(fontSize: 14, color: OfficeColors.quiet)))] else ..._below(view),
                    ]),
                  ),
                  if (_m.said != null && !typing) Positioned(left: 0, right: 0, top: _m.open == null ? null : 0, bottom: _m.open == null ? 0 : null, child: MakerSaid(said: _m.said!, onUndo: _m.undo)),
                ]),
              ),
              MakerDock(making: _m, typing: typing, forCustomer: _forCustomer, onNext: _next, onAgain: _m.next.step == NextStep.accepted ? _send : null),
            ],
          ]),
        ),
      ),
    );
    if (made == null || _m.changed) return PageTag(kind: 'room', scope: const <String, Object?>{'kind': 'room', 'key': 'quotes'}, label: made == null ? 'A new quote' : 'Quote: ${who?.name ?? ''}', ask: _ask, child: page);
    return PageTag(kind: 'quotation', id: made.id, label: 'Quote: ${who?.name ?? ''}', ask: _ask, child: page);
  }
}
