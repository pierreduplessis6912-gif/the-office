// Two options on one quote (docs/decisions/quote-page.md): the second is the first with another product in it. The room is measured once, so its size, what is added and what is removed go for both; the wheel turns only the one in view. And the photos of each, where a product's own sample comes along by itself.
part of 'making.dart';

extension MakingOptions on Making {
  /// The same line, where the other option has the same thing on it.
  Iterable<DraftLine> _same(DraftLine line) sync* {
    for (final o in quote.options) {
      final l = o.line(line.key);
      if (l != null && l.itemId == line.itemId && l.description == line.description) yield l;
    }
  }

  void _measure(String key, int milli) {
    for (final o in quote.options) {
      o.line(key)?.quantityMilli = milli;
    }
  }

  /// The name an option goes by: the first thing on it that is not on the other one.
  String optionName(int i) {
    final v = i < views.length ? views[i] : null;
    if (v == null) return 'Option ${i + 1}';
    return nameOfOption(v, two ? views[i == 0 ? 1 : 0] : null);
  }

  /// The line another product is looked for beside: the dearest product on the quote, or the dearest thing that is measured where no line is a product.
  String? get mainKey {
    DraftRow? top;
    final all = view?.rows.where((r) => r.of == null).toList() ?? const <DraftRow>[], products = all.where((r) => r.itemId != null).toList();
    for (final r in products.isNotEmpty ? products : all.where((r) => r.unit != null && r.unit != 'each')) {
      if (top == null || r.netMinor > top.netMinor) top = r;
    }
    return top?.key;
  }

  void look(int i) {
    if (i == quote.at) return;
    finish();
    quote.at = i;
    open = null;
    turning = null;
    unawaited(ask());
  }

  /// This quote with [product] where [key] is now: the same room, the same work.
  DraftOption withProduct(String key, DraftProduct product) {
    return DraftOption(<DraftLine>[
      for (final l in quote.lines)
        if (l.key == key)
          DraftLine(key: key, itemId: product.itemId, quantityMilli: l.quantityMilli, unitPriceMinor: product.priceFrom == 'none' && _atMargin == null ? l.unitPriceMinor : null, marginPercent: product.priceFrom == 'list' || product.priceFrom == 'usual' ? null : _atMargin)
        else
          DraftLine.read(l.keep())!,
    ]);
  }

  /// Works an option out without putting it on the quote.
  Future<DraftView?> workOut(DraftOption o) async {
    try {
      final r = await _engine.quoteDraft(quote.ask(of: o));
      return parseDraft(r.status, r.body);
    } on Object {
      return null;
    }
  }

  /// Offers [other] beside what is there.
  void offerBoth(DraftOption other) {
    if (two) return;
    _mark();
    quote.options.add(other);
    _changed(tell: (_) => 'Two options on this quote: ${optionName(0)} and ${optionName(1)}.');
  }

  /// One option from here on.
  void useOnly(DraftOption o, String name) {
    _mark();
    quote.options
      ..clear()
      ..add(o);
    quote.at = 0;
    open = null;
    lineOnly = false;
    _changed(tell: (_) => 'Only $name is on the quote now.');
  }

  /// It is settled which product was meant: it takes the place of the words, at the price that was said.
  void settle(String key, DraftWhich? to) {
    _mark();
    for (final o in quote.options) {
      final i = o.lines.indexWhere((l) => l.key == key);
      if (i < 0) continue;
      final l = o.lines[i];
      o.lines[i] = DraftLine(key: key, itemId: to?.itemId, description: to == null ? l.description : null, unit: to == null ? l.unit : null, quantityMilli: l.quantityMilli, unitPriceMinor: l.unitPriceMinor, marginPercent: to == null || l.unitPriceMinor != null ? null : _atMargin);
    }
    _changed(tell: (v) => to == null ? 'It stays as you said it.' : lineSaid(v, key, came: true));
  }

  /// The first line that could be more than one product.
  DraftLine? get unsettled => quote.lines.where((l) => l.which.isNotEmpty).firstOrNull;

  // ---- photos ----

  /// After the engine answered: a product that came on brings its sample, one that left takes it away.
  void _samples() {
    final first = _reading;
    _reading = false;
    for (final (i, o) in quote.options.indexed) {
      final v = views[i];
      if (v == null) continue;
      final now = <int, String>{for (final r in v.rows) if (r.of == null && r.photoId != null) r.photoId!: shortName(r.description)};
      o.photos.removeWhere((p) => !p.work && o.seen.contains(p.photoId) && !now.containsKey(p.photoId));
      o.seen.retainAll(now.keys);
      for (final e in now.entries) {
        if (!o.seen.add(e.key) || first || o.photos.any((p) => p.photoId == e.key) || o.photos.length >= mostPhotos) continue;
        o.photos.insert(0, QuotePhoto(e.key, work: false, caption: e.value));
      }
    }
    _keep();
  }

  void showPhoto(QuotePhoto p) {
    final o = quote.option;
    if (o.photos.any((x) => x.photoId == p.photoId)) return;
    if (o.photos.length >= mostPhotos) return tell('$mostPhotos photos are the most a quote can show.');
    _mark();
    o.photos.add(p);
    if (!p.work) o.seen.add(p.photoId);
    _keep();
    tell('$who will see this photo.', undo: true);
  }

  void hidePhoto(QuotePhoto p) {
    _mark();
    quote.option.photos.removeWhere((x) => x.photoId == p.photoId);
    _keep();
    tell('The photo is off this quote.', undo: true);
  }
}
