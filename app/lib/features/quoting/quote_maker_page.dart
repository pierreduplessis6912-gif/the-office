// Where a quote is made (docs/decisions/quote-page.md): making it IS working on it. Products from the books and the suppliers' lists, what goes with them, what they cost, the margin wheel and the total are on one page from the first line,
// and one approval at the end makes the quote. The page holds what the person chose; every figure is the engine's. What is half made is kept on the phone until it is made or started over.
import 'dart:async';

import 'package:flutter/material.dart';

import '../../core/office_theme.dart';
import '../../core/page_scope.dart';
import '../../core/plain_words.dart';
import '../../core/ui/approval_here.dart';
import '../../core/ui/crumb.dart';
import '../../core/ui/goes_with.dart' show GoesWithPage;
import '../../data/draft_keeper.dart';
import '../../data/quote_compare.dart' show refusalWords;
import '../../data/quote_draft.dart';
import '../../data/sent_once.dart';
import '../../engine/engine_api.dart';
import 'maker_customer.dart';
import 'maker_details.dart';
import 'maker_dock.dart';
import 'maker_find.dart';
import 'maker_row.dart';

class QuoteMakerPage extends StatefulWidget {
  const QuoteMakerPage({super.key, required this.api, this.keeper = const PhoneDraftKeeper(), this.clock});
  final EngineApi api;
  final DraftKeeper keeper;
  final DateTime Function()? clock;

  @override
  State<QuoteMakerPage> createState() => _QuoteMakerPageState();
}

class _QuoteMakerPageState extends State<QuoteMakerPage> {
  DraftQuote _quote = DraftQuote();
  DraftView? _view;
  String? _open;

  /// What the wheel that came with [_view] turns: a line, or all of it.
  String _wheelFor = 'all';
  double? _turning;
  bool _asking = false, _sending = false, _stale = false, _forCustomer = false, _more = false, _carried = false;
  String? _problem;
  Timer? _wait;
  int _seq = 0;
  final TextEditingController _date = TextEditingController(), _until = TextEditingController(), _reference = TextEditingController();

  QuoteDraftApi get _api => widget.api as QuoteDraftApi;

  @override
  void initState() {
    super.initState();
    final d = (widget.clock ?? DateTime.now)();
    _date.text = '${d.year}-${'${d.month}'.padLeft(2, '0')}-${'${d.day}'.padLeft(2, '0')}';
    _until.addListener(_facts);
    _reference.addListener(_facts);
    _begin();
  }

  @override
  void dispose() {
    _wait?.cancel();
    _date.dispose();
    _until.dispose();
    _reference.dispose();
    super.dispose();
  }

  Future<void> _begin() async {
    final kept = await widget.keeper.read();
    if (!mounted || kept == null || kept.isEmpty || !_quote.isEmpty) return;   // never over something already started
    setState(() {
      _carried = true;
      _quote = kept;
      _until.text = kept.validUntil;
      _reference.text = kept.reference;
    });
    if (_quote.lines.isNotEmpty) unawaited(_ask());
  }

  void _facts() {
    if (_quote.validUntil == _until.text && _quote.reference == _reference.text) return;
    _quote
      ..validUntil = _until.text
      ..reference = _reference.text;
    _keep();
  }

  void _keep() => unawaited(widget.keeper.keep(_quote));

  /// Something on the quote changed: keep it, and have it worked out again. [soon]: while typing, after a short breath.
  void _changed({bool soon = false}) {
    _keep();
    _problem = null;
    _wait?.cancel();
    if (soon) {
      _seq++;   // what is on its way is about the quote as it was
      setState(() => _asking = true);
      _wait = Timer(const Duration(milliseconds: 350), _ask);
    } else {
      unawaited(_ask());
    }
  }

  Future<void> _ask() async {
    _wait?.cancel();
    final mine = ++_seq;
    if (_quote.lines.isEmpty) {
      return setState(() {
        _view = null;
        _turning = null;
        _asking = _stale = false;
      });
    }
    setState(() => _asking = true);
    DraftView? got;
    String? problem;
    var turns = 'all';
    try {
      // the wheel turns the line that is open; where that has no cost it turns the whole quote
      for (final wheel in <String>[if (_open != null) _open!, 'all']) {
        turns = wheel;
        final seen = _view?.costShown ?? true;
        var r = await _api.quoteDraft(_quote.ask(wheel: seen ? wheel : null));
        if (r.status != 200 && _view == null) r = await _api.quoteDraft(_quote.ask());   // somebody who may not see costs has no wheel
        got = parseDraft(r.status, r.body);
        if (got == null) problem = refusalWords(r.body, 'The quote could not be worked out just now.');
        if (got == null || got.wheel != null || !got.costShown || got.costedLines == 0 || mine != _seq) break;
      }
    } on Object catch (e) {
      got = null;
      problem = noAnswerWords(e, other: 'The quote could not be worked out just now.');
    }
    if (!mounted || mine != _seq) return;
    setState(() {
      _asking = false;
      _stale = got == null;
      _problem = got == null ? problem : null;
      if (got != null) {
        _view = got;
        _wheelFor = turns;
        _turning = null;
      }
    });
  }

  // ---- the lines ----

  void _add(DraftLine line) {
    setState(() {
      _quote.lines.add(line);
      _open = line.key;
      _carried = false;
    });
    _changed();
  }

  void _addProduct(DraftProduct p) {
    // a room is measured once: the next thing sold by the same measure starts at the same amount
    final same = _view?.rows.where((r) => r.of == null && r.unit == p.unit && r.unit != 'each').lastOrNull;
    _add(DraftLine(key: _quote.freshKey(), itemId: p.itemId, quantityMilli: same?.askedMilli ?? 1000, marginPercent: p.priceFrom == 'margin' ? _view?.marginPercent : null));
  }

  void _remove(DraftRow r) {
    setState(() {
      if (r.of == null) {
        _quote.lines.removeWhere((l) => l.key == r.key);
      } else {
        _quote.line(r.of!)?.companion(r.itemId!).off = true;
      }
      _open = null;
    });
    _changed();
  }

  void _setPrice(DraftRow r, int minor) {
    final line = _quote.line(r.of ?? r.key);
    if (line == null) return;
    if (r.of == null) {
      line
        ..unitPriceMinor = minor
        ..marginPercent = null;
    } else {
      line.companion(r.itemId!)
        ..unitPriceMinor = minor
        ..marginPercent = null;
    }
    _changed(soon: true);
  }

  void _setQuantity(DraftRow r, int milli) {
    final line = _quote.line(r.of ?? r.key);
    if (line == null) return;
    r.of == null ? line.quantityMilli = milli : line.companion(r.itemId!).quantityMilli = milli;
    _changed(soon: true);
  }

  // ---- the wheel ----

  DraftRow? get _about {
    final r = _wheelFor == _open ? _view?.row(_open) : null;
    return r != null && r.costed ? r : null;
  }

  double? get _percent => _turning ?? (_about == null ? _view?.marginPercent : _about!.marginPercent);

  void _let(double v) {
    final view = _view, wheel = view?.wheel;
    if (view == null || wheel == null) return;
    _quote.turn(view.rows.where((r) => wheel.keys.contains(r.key)), v);
    setState(() => _turning = v);
    _changed();
  }

  // ---- making it ----

  Future<void> _customer() async {
    final c = await chooseCustomer(context, widget.api);
    if (c == null || !mounted) return;
    setState(() {
      _quote.customer = c;
      _problem = null;
    });
    _keep();
  }

  Future<void> _make() async {
    if (_quote.customer == null) await _customer();
    final view = _view;
    if (!mounted || _quote.customer == null || view == null || _asking) return;
    final bare = view.rows.where((r) => r.unitPriceMinor == null).firstOrNull;
    if (bare != null) {
      return setState(() {
        _open = bare.key;
        _problem = 'Give ${plain(bare.description)} a price first.';
      });
    }
    setState(() {
      _sending = true;
      _problem = null;
    });
    _quote.issuedOn = _date.text;
    final sent = await sendForm(context, widget.api, 'quotation.create', _quote.proposal(view), 'Made on the quote page');
    if (!mounted) return;
    setState(() {
      _sending = false;
      _problem = sent.problem;
    });
    if (!sent.settled && !sent.waiting) return;
    await widget.keeper.forget();
    if (!mounted) return;
    if (sent.waiting) ScaffoldMessenger.maybeOf(context)?.showSnackBar(const SnackBar(content: Text(sentToWait)));
    Navigator.of(context).pop();
  }

  void _over() {
    setState(() {
      _quote = DraftQuote();
      _open = null;
      _carried = _more = false;
      _until.clear();
      _reference.clear();
    });
    unawaited(widget.keeper.forget());
    _ask();
  }

  // ---- the page ----

  Widget _row(DraftRow r) {
    final w = _view!.wheel, turned = _turning != null && w != null && w.keys.contains(r.key), at = turned ? w.step(_turning!) : 0, open = _open == r.key && !_forCustomer;
    final each = turned ? w.unitPrices[r.key]![at] : r.unitPriceMinor, line = _quote.line(r.key);
    return MakerRow(
      row: r,
      open: open,
      forCustomer: _forCustomer,
      costShown: _view!.costShown,
      unitPriceMinor: each,
      netMinor: turned ? w.lineNets[r.key]![at] : r.netMinor,
      marginPercent: turned ? _turning : r.marginPercent,
      onTap: _forCustomer ? null : () {
        FocusManager.instance.primaryFocus?.unfocus();
        setState(() => _open = open ? null : r.key);
        unawaited(_ask());
      },
      tools: !open ? null : MakerTools(
        key: ValueKey<String>('tools-${r.key}'),
        row: r,
        unitPriceMinor: each,
        onQuantity: (q) => _setQuantity(r, q),
        onPrice: (p) => _setPrice(r, p),
        onRemove: () => _remove(r),
        onWhole: r.of != null || line == null ? null : (v) {
          line.wholePacks = v;
          _changed();
        },
        onGoesWith: r.of != null || r.itemId == null || !_view!.costShown ? null : () async {
          await Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => GoesWithPage(api: widget.api, itemId: r.itemId!, name: plain(r.description), unit: r.unit ?? 'each')));
          if (mounted) unawaited(_ask());
        },
        onUnit: r.itemId != null || line == null ? null : (u) {
          line.unit = u.isEmpty ? null : u;
          _changed(soon: true);
        },
      ),
    );
  }

  List<Widget> _below(DraftView? view) => <Widget>[
        MakerFind(api: _api, marginPercent: view?.marginPercent == null || view!.marginPercent! < 0 ? null : view.marginPercent, onProduct: _addProduct, onWords: (t) => _add(DraftLine(key: _quote.freshKey(), description: t))),
        if (view == null && !_asking) const Padding(padding: EdgeInsets.fromLTRB(20, 14, 20, 0), child: Text('Start typing a product, a supplier or the work to be done. What it costs, what goes with it and the total come up as you go.', style: TextStyle(color: OfficeColors.quiet, height: 1.4))),
        MakerDetails(
          open: _more,
          date: _date,
          until: _until,
          reference: _reference,
          // a business that has not said whether it is registered is asked here; nothing is assumed
          askVat: view != null && (view.vatRegistered == null || _more),
          pricesAre: _quote.pricesAre ?? view?.pricesAre,
          onVat: (are) {
            _quote.pricesAre = are;
            _changed();
          },
          onOpen: () => setState(() => _more = !_more),
          onOver: _quote.isEmpty ? null : _over,
        ),
      ];

  @override
  Widget build(BuildContext context) {
    final view = _view, who = _quote.customer;
    return PageTag.room('quotes', label: 'A new quote', child: Scaffold(
      backgroundColor: OfficeColors.daylight,
      body: SafeArea(
        bottom: false,
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(20, 8, 12, 0),
            child: Row(children: [
              Expanded(child: Crumb(path: const <String>['Quotes', 'New'], onBack: (_) => Navigator.of(context).maybePop())),
              if (view != null) FilterChip(key: const Key('maker-customer-sees'), label: const Text('Customer sees'), selected: _forCustomer, onSelected: (v) => setState(() => _forCustomer = v)),
            ]),
          ),
          Expanded(
            // all of it stays built, so what is typed in the search is not lost when it scrolls away
            child: SingleChildScrollView(padding: EdgeInsets.only(bottom: MediaQuery.viewInsetsOf(context).bottom > 0 ? 260 : 24), child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                    InkWell(
                      key: const Key('maker-who'),
                      onTap: _forCustomer ? null : _customer,
                      child: Padding(
                        padding: const EdgeInsets.fromLTRB(20, 4, 20, 10),
                        child: Text(who?.name ?? 'Who is it for?', style: officeFigure(size: 24, color: who == null ? OfficeColors.orb : OfficeColors.ink)),
                      ),
                    ),
                    if (_carried) const Padding(padding: EdgeInsets.fromLTRB(20, 0, 20, 8), child: Text('Carried on from where you left off.', key: Key('maker-carried'), style: TextStyle(fontSize: 14, color: OfficeColors.quiet))),
                    if (view != null) for (final r in view.rows) _row(r),
                    if (_forCustomer) const Padding(padding: EdgeInsets.fromLTRB(20, 14, 20, 0), child: Text('Your cost and what you keep are never on the customer’s side.', style: TextStyle(fontSize: 14, color: OfficeColors.quiet))) else ..._below(view),
                    if (view == null && _stale)
                      Padding(
                        padding: const EdgeInsets.symmetric(horizontal: 20),
                        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [Text(_problem ?? '', key: const Key('maker-problem'), style: const TextStyle(color: OfficeColors.orb)), TextButton(key: const Key('maker-again'), onPressed: _ask, child: const Text('Try again'))]),
                      ),
                  ])),
          ),
          if (view != null)
            MakerDock(
              view: view,
              turning: _turning,
              percent: _percent,
              about: _about == null ? null : plain(_about!.description),
              usual: _about?.usualMarginPercent,
              forCustomer: _forCustomer,
              busy: _asking || _sending || _turning != null,
              stale: _stale,
              problem: _problem,
              typing: MediaQuery.viewInsetsOf(context).bottom > 0,
              onTurn: (v) => setState(() {
                _seq++;   // an answer about where the wheel was must not pull it back
                _turning = v;
              }),
              onLet: _let,
              onWhole: () {
                setState(() => _open = null);
                _ask();
              },
              onMake: _make,
              onAgain: _ask,
            ),
        ]),
      ),
    ));
  }
}
