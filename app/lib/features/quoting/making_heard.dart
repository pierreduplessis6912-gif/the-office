// What was said, done to the page as a finger would do it (data/quote_said.dart): one thing to take back, and it says what it did.
part of 'making.dart';

extension MakingHeard on Making {
  /// Does it, and answers with what the page still has to do itself: a customer to choose, another product to show beside this one.
  void heard(SaidOnQuote said, {bool first = false}) {
    if (!first) finish();
    final list = said.changes;
    if (list.isEmpty) {
      if (said.ask != null) tell(said.ask!);
      return;
    }
    if (!first || !quote.isEmpty) _mark();
    String? one;   // the row the words will be about, when only one thing changed
    final lost = <String>[if (said.ask != null) said.ask!];
    void row(String? key, void Function(DraftLine line, int? companion) change) {
      final cut = key?.indexOf('-') ?? -1, main = key == null ? null : cut < 0 ? key : key.substring(0, cut), line = main == null ? null : quote.line(main);
      if (line == null) return lost.add('One line had changed in the meantime.');
      change(line, cut < 0 ? null : int.tryParse(key!.substring(cut + 1)));
      one = key;
    }

    Pending? next;
    var put = 0;
    for (final c in list) {
      switch (c.what) {
        case SaidDo.add:
          final key = one = quote.freshKey();
          put++;
          for (final o in quote.options) {
            o.lines.add(DraftLine(key: key, itemId: c.itemId, description: c.itemId == null ? c.name : null, unit: c.unit, quantityMilli: c.milli ?? 1000, unitPriceMinor: c.minor, marginPercent: c.itemId == null || c.minor != null ? null : _atMargin, which: c.which));
          }
        case SaidDo.amount:
          if (c.product != null) next = Pending.product(c.product!);
        case SaidDo.quantity:
          row(c.key, (l, goes) => goes == null ? _measure(l.key, c.milli ?? l.quantityMilli) : l.companion(goes).quantityMilli = c.milli);
        case SaidDo.price:
          row(c.key, (l, goes) {
            if (goes != null) {
              l.companion(goes)
                ..unitPriceMinor = c.minor
                ..marginPercent = null;
            } else {
              for (final x in _same(l).toList()) {
                x
                  ..unitPriceMinor = c.minor
                  ..marginPercent = null;
              }
            }
          });
        case SaidDo.margin:
          final v = view, m = c.percent;
          if (v != null && m != null) quote.turn(v.rows.where((r) => r.costed && (c.key == null || r.key == c.key)), m);
          one = c.key;
        case SaidDo.remove:
          row(c.key, (l, goes) {
            if (goes != null) {
              l.companion(goes).off = true;
            } else {
              for (final o in quote.options) {
                o.lines.removeWhere((x) => x.key == l.key);
              }
            }
          });
        case SaidDo.swap:
          final i = quote.lines.indexWhere((l) => l.key == c.key);
          if (i < 0 || c.itemId == null) break;
          quote.lines[i] = DraftLine(key: c.key!, itemId: c.itemId, quantityMilli: quote.lines[i].quantityMilli, marginPercent: _atMargin);
          one = c.key;
        case SaidDo.vat:
          quote.pricesAre = c.on ? 'plus_vat' : 'no_vat';
        case SaidDo.customer:
          // a name that could be somebody on the books is asked, never guessed (the page opens the question)
          if (!c.unsure && made == null) quote.customer = c.itemId == null ? DraftCustomer.fresh(c.name, phone: c.phone) : DraftCustomer.known(c.itemId!, c.name);
        case SaidDo.compare:
          break;   // the page shows the two beside each other
      }
    }
    open = null;
    aimed = null;
    _typed = false;
    pending = next;
    final only = list.length == 1 ? list.first : null, more = lost.isEmpty ? '' : ' ${lost.join(' ')}';
    if (only?.what == SaidDo.compare) return;
    _changed(tell: (v) {
      if (first) return '$put ${put == 1 ? 'line' : 'lines'} from what you said. Look it over.$more';
      final said = switch (only?.what) {
        SaidDo.add => lineSaid(v, one!, came: true),
        SaidDo.remove => 'Taken off.',
        SaidDo.vat => vatSaid(v),
        SaidDo.margin => marginSaid(v, v.row(one)),
        SaidDo.customer => 'The quote is for ${quote.customer?.name ?? only!.name}.',
        SaidDo.quantity || SaidDo.price || SaidDo.swap when one != null => lineSaid(v, one!),
        _ => 'Done: ${list.length} changes. The total is ${randFromMinor(v.grossMinor ?? v.netMinor)}.',
      };
      return '$said$more';
    });
    if (quote.lines.isEmpty) tell(more.isEmpty ? 'Done.' : more.trim(), undo: true);
  }
}
