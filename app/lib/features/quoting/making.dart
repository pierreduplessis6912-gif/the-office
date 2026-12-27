// A quote being worked on, apart from how it looks (docs/decisions/quote-page.md): what the person chose, what the engine makes of it, what just happened and how to take it back, and what comes next. The page only draws this and passes taps on.
import 'dart:async';
import 'dart:convert';

import 'package:flutter/foundation.dart';

import '../../core/plain_words.dart';
import '../../data/draft_keeper.dart';
import '../../data/quote_compare.dart' show refusalWords;
import '../../data/quote_draft.dart';
import '../../data/quote_made.dart';
import '../../data/quote_photos.dart';
import '../../data/quote_said.dart';
import '../../data/sent_once.dart';
import '../../engine/engine_api.dart';
import '../../slice_model.dart' show randFromMinor;
import 'maker_words.dart';
import 'making_next.dart';

part 'making_heard.dart';
part 'making_lines.dart';
part 'making_options.dart';
part 'making_wheel.dart';

/// A line that waits to hear how much of it: a product from the books, or work in the person's own words.
class Pending {
  const Pending.product(DraftProduct this.product) : words = null;
  const Pending.words(String this.words) : product = null;
  final DraftProduct? product;
  final String? words;
  String get name => plain(product?.name ?? words!);
}

/// What just happened, in one line.
typedef Said = ({String words, bool undo});

class Making extends ChangeNotifier {
  Making({required this.api, required this.keeper, this.madeId, this.spoken});
  final EngineApi api;
  final DraftKeeper keeper;
  int? madeId;

  DraftQuote quote = DraftQuote();

  /// What the engine makes of each option, in their order.
  List<DraftView?> views = <DraftView?>[null];
  DraftView? get view => _at < views.length ? views[_at] : null;
  int get _at => quote.at < quote.options.length ? quote.at : 0;
  bool get two => quote.options.length > 1;

  /// What was said to make it, put on the page as it opens.
  SaidOnQuote? spoken;

  /// The quote on the books that this page is about; null while it is still being made.
  MadeQuote? made;
  String _asMade = '';
  Pending? pending;
  String? open;

  /// The wheel turns the line that is open, because the person said so.
  bool get lineOnly => aimed != null;
  String? aimed;

  /// The wheel for the whole quote was asked for; otherwise it is folded into what is kept (making_wheel.dart).
  bool wheelOpen = false;

  /// Nobody on this phone has used the wheel yet; and it has just been folded away for the first time, which the button shows.
  bool newToWheel = false, folded = false;

  /// What the wheel that came with [view] turns: a line, or all of it.
  String wheelFor = 'all';
  double? turning;
  bool asking = false, sending = false, stale = false, carried = false, loading = false;

  /// The link was handed on while this page was open.
  bool handedOn = false;
  String? problem;

  /// Why a made quote cannot be worked on here, in the engine's words.
  String? shut;
  Said? said;

  final List<String> _past = <String>[];
  String Function(DraftView view)? _tell;
  bool _typed = false, _gone = false;
  Timer? _wait, _hush;
  int _seq = 0;

  QuoteDraftApi get _engine => api as QuoteDraftApi;

  @override
  void dispose() {
    _gone = true;
    _wait?.cancel();
    _hush?.cancel();
    super.dispose();
  }

  void _show() {
    if (!_gone) notifyListeners();
  }

  // ---- opening it ----

  Future<void> begin() async {
    unawaited(_meet());
    if (madeId != null) {
      await load();
      return;
    }
    final kept = await keeper.read(), said = spoken;
    if (_gone) return;
    if (said != null) {
      spoken = null;
      // what was being made before is not lost: Undo brings it back
      if (kept != null && !kept.isEmpty) _past.add(jsonEncode(kept.toJson()));
      heard(said, first: true);
      return;
    }
    if (_gone || kept == null || kept.isEmpty || !quote.isEmpty || pending != null) return;   // never over something already started
    carried = true;
    quote = kept..issuedOn = quote.issuedOn;
    _show();
    if (quote.lines.isNotEmpty) await ask();
  }

  /// Reads the made quote again, as it stands on the books.
  Future<bool> load() async {
    final engine = api, id = madeId;
    if (engine is! QuoteReopenApi || id == null) return false;
    loading = true;
    _show();
    ({MadeQuote made, DraftQuote quote})? got;
    String words = 'The quote could not be read just now.';
    try {
      final r = await (engine as QuoteReopenApi).quoteReopen(id);
      got = parseReopened(r.status, r.body);
      if (got == null) words = refusalWords(r.body, words);
    } on Object catch (e) {
      words = noAnswerWords(e, other: words);
    }
    if (_gone) return false;
    loading = false;
    if (got == null) {
      if (made == null) shut = words;
      _show();
      return false;
    }
    shut = null;
    made = got.made;
    madeId = got.made.id;
    quote = got.quote;
    _asMade = _now;
    _past.clear();
    open = pending = null;
    aimed = null;
    _typed = false;
    _reading = true;
    await ask();
    return true;
  }

  /// The samples that belong to a quote just opened are not new: only what is added after this brings its photo along.
  bool _reading = false;

  String get _now => jsonEncode(<Object?>[
        for (final o in quote.options) <Object?>[for (final l in o.lines) l.toJson(), photosOf(o)],
        quote.toJson()..remove('options'),
        quote.issuedOn,
      ]);

  /// Something differs from what is on the books.
  bool get changed => made != null && _now != _asMade;
  bool get locked => made?.accepted ?? false;

  // ---- telling and taking back ----

  void tell(String words, {bool undo = false}) {
    _hush?.cancel();
    said = (words: words, undo: undo && _past.isNotEmpty);
    _hush = Timer(const Duration(seconds: 9), hush);
    _show();
  }

  void hush() {
    _hush?.cancel();
    if (said == null) return;
    said = null;
    _show();
  }

  /// Remembers the quote as it is, before something changes.
  void _mark() {
    _past.add(jsonEncode(quote.toJson()));
    if (_past.length > 40) _past.removeAt(0);
  }

  void undo() {
    if (_past.isEmpty) return;
    final issued = quote.issuedOn, at = quote.at;
    quote = DraftQuote.read(jsonDecode(_past.removeLast()))..issuedOn = issued;
    quote.at = at < quote.options.length ? at : 0;
    open = pending = null;
    aimed = null;
    _typed = false;
    _changed(tell: (_) => 'Put back.');
    if (quote.lines.isEmpty) tell('Put back.');
  }

  // ---- asking the engine ----

  void _keep() {
    if (made == null) unawaited(keeper.keep(quote));
  }

  /// Something on the quote changed: keep it, and have it worked out again. [soon]: while typing, after a short breath. [tell]: what to say of it once it is worked out.
  void _changed({bool soon = false, String Function(DraftView view)? tell}) {
    _keep();
    problem = null;
    _tell = tell ?? _tell;
    _wait?.cancel();
    if (soon) {
      _seq++;   // what is on its way is about the quote as it was
      asking = true;
      _show();
      _wait = Timer(const Duration(milliseconds: 350), ask);
    } else {
      unawaited(ask());
    }
  }

  Future<void> ask() async {
    _wait?.cancel();
    if (_gone) return;
    final mine = ++_seq;
    if (quote.lines.isEmpty) {
      views = <DraftView?>[null];
      turning = null;
      asking = stale = false;
      _tell = null;
      return _show();
    }
    asking = true;
    _show();
    DraftView? got;
    String? words;
    var turns = 'all';
    final at = _at;
    final all = List<DraftView?>.filled(quote.options.length, null);
    try {
      // the wheel turns the open line when the person said so; where that has no cost it turns the whole quote
      for (final wheel in <String>[if (aimed != null) aimed!, 'all']) {
        turns = wheel;
        final seen = view?.costShown ?? true;
        var r = await _engine.quoteDraft(quote.ask(wheel: seen ? wheel : null));
        if (r.status != 200 && view == null) r = await _engine.quoteDraft(quote.ask());   // somebody who may not see costs has no wheel
        got = parseDraft(r.status, r.body);
        if (got == null) words = refusalWords(r.body, 'The quote could not be worked out just now.');
        if (got == null || got.wheel != null || !got.costShown || got.costedLines == 0 || mine != _seq) break;
      }
    } on Object catch (e) {
      got = null;
      words = noAnswerWords(e, other: 'The quote could not be worked out just now.');
    }
    for (var i = 0; i < all.length && got != null && mine == _seq; i++) {
      if (i == at) continue;
      try {
        final r = await _engine.quoteDraft(quote.ask(of: quote.options[i]));
        all[i] = parseDraft(r.status, r.body);
        if (all[i] == null) words = refusalWords(r.body, 'The other option could not be worked out just now.');
      } on Object catch (e) {
        words = noAnswerWords(e, other: 'The other option could not be worked out just now.');
      }
      if (all[i] == null) got = null;   // never one option that is right beside one that is old
    }
    if (_gone || mine != _seq) return;
    asking = false;
    stale = got == null;
    problem = got == null ? words : null;
    if (got != null) {
      all[at] = got;
      views = all;
      _samples();
      wheelFor = turns;
      turning = null;
      final say = _tell;
      _tell = null;
      if (say != null) return tell(say(got), undo: true);
    }
    _show();
  }

  // ---- VAT, dates, the customer ----

  void setVat(bool on) {
    _mark();
    quote.pricesAre = on ? 'plus_vat' : 'no_vat';
    _changed(tell: (v) => vatSaid(v));
  }

  /// How much is asked for before the work: a percentage, or 0 for none.
  void setDeposit(int percent) {
    _mark();
    quote.depositPercent = percent;
    _changed(tell: (v) => percent == 0 ? 'No deposit on this quote.' : v.depositMinor == null ? 'A deposit of $percent%.' : 'A deposit of $percent%: ${randFromMinor(v.depositMinor!)} to start.');
  }

  void facts({required String issuedOn, required String until, required String reference}) {
    if (quote.issuedOn == issuedOn && quote.validUntil == until && quote.reference == reference) return;
    quote
      ..issuedOn = issuedOn
      ..validUntil = until
      ..reference = reference;
    _keep();
    _show();
  }

  void setCustomer(DraftCustomer c) {
    _mark();
    quote.customer = c;
    problem = null;
    _keep();
    tell('The quote is for ${c.name}.', undo: true);
  }

  void startOver() {
    _past.clear();
    views = <DraftView?>[null];
    quote = DraftQuote(issuedOn: quote.issuedOn);
    open = pending = null;
    aimed = null;
    carried = _typed = false;
    unawaited(keeper.forget());
    hush();
    unawaited(ask());
  }

  /// Waits until what was changed last is worked out.
  Future<void> settled() async {
    while (asking && !_gone) {
      await Future<void>.delayed(const Duration(milliseconds: 40));
    }
  }

  void busy(bool now, {String? why}) {
    sending = now;
    problem = why;
    _show();
  }

  /// It was approved: this page is now about the quote on the books.
  Future<bool> becomes(int id) async {
    madeId = id;
    handedOn = false;
    if (made == null) await keeper.forget();
    if (!await load()) return false;
    tell('Approved. Next: ${next.words.replaceFirstMapped(RegExp('^.'), (m) => m[0]!.toLowerCase())}.');
    return true;
  }

  Future<void> wentOut(String words) async {
    handedOn = true;
    await load();
    tell(words);
  }
}
