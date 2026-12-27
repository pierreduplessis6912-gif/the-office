// What was said about a quote, as changes to the page (docs/decisions/quote-page.md; worker/src/engine/quote-said.ts). The engine has already found the products, the lines and the customer; the page only does what a finger would have done.
import '../engine/engine_api.dart';
import 'quote_draft.dart';

abstract class QuoteSaidApi {
  /// POST /engine/quotes/said: a sentence on the open page. [open] is the line it may mean by "it".
  Future<EngineResponse> quoteSaid(String text, List<Object?> lines, {String? open});
}

enum SaidDo { add, amount, quantity, price, margin, remove, swap, compare, vat, customer }

class SaidChange {
  const SaidChange(this.what, {this.key, this.itemId, this.name = '', this.unit, this.milli, this.minor, this.percent, this.on = false, this.which = const <DraftWhich>[], this.product, this.phone = '', this.unsure = false});
  final SaidDo what;
  final String? key, unit;
  final int? itemId, milli, minor;
  final String name, phone;
  final double? percent;
  final bool on, unsure;
  final List<DraftWhich> which;
  final DraftProduct? product;
}

class SaidOnQuote {
  const SaidOnQuote(this.changes, this.ask);
  final List<SaidChange> changes;

  /// What could not be done, in the engine's words.
  final String? ask;
  bool get isEmpty => changes.isEmpty && ask == null;
}

/// Null when it cannot be read whole: half of what somebody said is worse than nothing.
SaidOnQuote? readSaid(Object? v) {
  if (v is! Map || v['changes'] is! List) return null;
  final out = <SaidChange>[];
  for (final c in v['changes']! as List) {
    if (c is! Map) return null;
    final what = SaidDo.values.where((d) => d.name == c['do']).firstOrNull, product = c['product'];
    if (what == null) return null;
    int? whole(String k) => c[k] is int ? c[k]! as int : null;
    out.add(SaidChange(
      what,
      key: c['key'] is String ? c['key']! as String : null,
      itemId: whole(what == SaidDo.customer ? 'id' : 'itemId'),
      name: c['name'] is String ? c['name']! as String : '',
      unit: c['unit'] is String ? c['unit']! as String : null,
      milli: whole('quantityMilli'),
      minor: whole('unitPriceMinor'),
      percent: c['marginPercent'] is num ? (c['marginPercent']! as num).toDouble() : null,
      on: c['on'] == true,
      which: <DraftWhich>[if (c['which'] is List) for (final w in c['which']! as List) if (w is Map && w['itemId'] is int) (itemId: w['itemId']! as int, name: '${w['name']}')],
      product: product is Map ? readProduct(product.cast<String, Object?>()) : null,
      phone: c['phone'] is String ? c['phone']! as String : '',
      unsure: c['unsure'] == true,
    ));
  }
  return SaidOnQuote(out, v['ask'] is String ? v['ask']! as String : null);
}

SaidOnQuote? parseSaid(int status, Object? body) => status == 200 && body is Map ? readSaid(body['result']) : null;
