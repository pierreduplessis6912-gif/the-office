// What can be done to the lines of a quote and to its margin. Each is one thing to take back, and each says what it did.
part of 'making.dart';

extension MakingLines on Making {
  // ---- the lines ----

  void start(Pending p) {
    finish();
    pending = p;
    open = null;
    lineOnly = carried = false;
    hush();
    _show();
  }

  void notNow() {
    pending = null;
    _show();
  }

  /// A room is measured once: the next thing sold by the same measure is offered at the same amount.
  DraftRow? get sameMeasure {
    final unit = pending?.product?.unit;
    return unit == null || unit == 'each' || unit.isEmpty ? null : view?.rows.where((r) => r.of == null && r.unit == unit).lastOrNull;
  }

  void add(int milli, {int? priceMinor, String? unit}) {
    final p = pending;
    if (p == null) return;
    _mark();
    final key = quote.freshKey(), product = p.product;
    DraftLine line() => product != null
        ? DraftLine(key: key, itemId: product.itemId, quantityMilli: milli, unitPriceMinor: priceMinor, marginPercent: priceMinor == null && product.priceFrom == 'margin' ? _atMargin : null)
        : DraftLine(key: key, description: p.words, unit: unit, quantityMilli: milli, unitPriceMinor: priceMinor);
    for (final o in quote.options) {
      o.lines.add(line());
    }
    pending = null;
    _changed(tell: (v) => lineSaid(v, key, came: true));
  }

  double? get _atMargin => (view?.marginPercent ?? -1) < 0 ? null : view!.marginPercent;

  void choose(String key) {
    final was = open, told = was != null && _typed;
    finish();
    if (was != key) {
      open = key;
      if (!told) hush();   // an older message would cover the line that was just opened
    }
    _show();
  }

  /// The line is done with: closed, and what became of it is said.
  void finish() {
    final key = open;
    if (key == null) return;
    open = null;
    final was = _typed;
    _typed = false;
    if (lineOnly) {
      lineOnly = false;
      _changed(tell: was ? (v) => lineSaid(v, key) : null);
    } else if (was) {
      if (asking) {
        _tell = (v) => lineSaid(v, key);
      } else if (view != null) {
        tell(lineSaid(view!, key), undo: true);
      }
    }
    _show();
  }

  void remove(DraftRow r) {
    _mark();
    if (r.of == null) {
      for (final o in quote.options) {
        o.lines.removeWhere((l) => l.key == r.key);
      }
    } else {
      quote.line(r.of!)?.companion(r.itemId!).off = true;
    }
    open = null;
    lineOnly = _typed = false;
    final words = '${shortName(r.description)} ${r.of == null ? 'removed' : 'left out'}.';
    _changed(tell: (_) => words);
    if (quote.lines.isEmpty) tell(words, undo: true);
  }

  /// While a line is open everything typed on it is one change to take back.
  void _typing() {
    if (_typed) return;
    _mark();
    _typed = true;
    hush();
  }

  void setPrice(DraftRow r, int minor) {
    final line = quote.line(r.of ?? r.key);
    if (line == null) return;
    _typing();
    if (r.of == null) {
      // the same work costs the customer the same on both options
      for (final l in _same(line)) {
        l
          ..unitPriceMinor = minor
          ..marginPercent = null;
      }
    } else {
      line.companion(r.itemId!)
        ..unitPriceMinor = minor
        ..marginPercent = null;
    }
    _changed(soon: true);
  }

  void setQuantity(DraftRow r, int milli) {
    final line = quote.line(r.of ?? r.key);
    if (line == null) return;
    _typing();
    if (r.of == null) {
      _measure(r.key, milli);
    } else {
      line.companion(r.itemId!).quantityMilli = milli;
    }
    _changed(soon: true);
  }

  void setUnit(DraftRow r, String unit) {
    final line = quote.line(r.key);
    if (line == null) return;
    _typing();
    for (final l in _same(line)) {
      l.unit = unit.isEmpty ? null : unit;
    }
    _changed(soon: true);
  }

  void setWhole(DraftRow r, bool whole) {
    final line = quote.line(r.key);
    if (line == null) return;
    _mark();
    line.wholePacks = whole;
    _changed(tell: (v) => lineSaid(v, r.key));
  }

  // ---- the wheel ----

  DraftRow? get about {
    final r = wheelFor == open ? view?.row(open) : null;
    return r != null && r.costed ? r : null;
  }

  double? get percent => turning ?? (about == null ? view?.marginPercent : about!.marginPercent);

  void aim({required bool line}) {
    if (line == lineOnly) return;
    lineOnly = line;
    unawaited(ask());
  }

  void turn(double v) {
    _seq++;   // an answer about where the wheel was must not pull it back
    turning = v;
    _show();
  }

  void letGo(double v) {
    final now = view, wheel = view?.wheel;
    if (now == null || wheel == null) return;
    _mark();
    final line = about;
    quote.turn(now.rows.where((r) => wheel.keys.contains(r.key)), v);
    turning = v;
    _show();
    _changed(tell: (x) => marginSaid(x, line == null ? null : x.row(line.key)));
  }
}
