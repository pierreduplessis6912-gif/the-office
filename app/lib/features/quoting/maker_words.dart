// The words of a quote being made: how much, of what, at what. Every figure arrives from the engine and is only written out here.
import '../../core/plain_words.dart';
import '../../core/unit_words.dart';
import '../../data/quote_draft.dart';
import '../../data/stock.dart' show qtyText;
import '../../slice_model.dart' show randFromMinor;

export '../../core/unit_words.dart';

/// "2 rolls", "1 roll", "45.6 m²", "3 lengths".
String howMuch(int milli, String? unit) {
  final n = qtyText(milli), u = unit == null ? '' : unitWord(unit);
  if (u.isEmpty || u == 'each') return n;
  return '$n ${many(u, milli)}';
}

/// "R307.69 a m²", "R300.00 a roll", "R450.00" for a thing that is only counted.
String eachOf(String money, String? unit) => unit == null || unit.isEmpty || unit == 'each' ? money : '$money a ${many(unitWord(unit), 1000)}';

/// "Azura R200.00 a m², 19 boxes".
String costWords(DraftRow r, String Function(int) money) {
  final packs = r.packUnit == null || r.packCount < 1 ? '' : ', ${r.packCount} ${many(r.packUnit!, r.packCount * 1000)}';
  if (!r.costed) return '${(r.costWhy ?? 'your own price').replaceFirstMapped(RegExp('^.'), (m) => m[0]!.toUpperCase())}$packs';
  final each = r.costEachMinor == null ? '' : eachOf(money(r.costEachMinor!), r.unit);
  return '${r.supplierName ?? 'Cost'} $each$packs';
}

/// "40 measured + 5.6 for cutting", or nothing when no more is bought than was asked for.
String cutWords(DraftRow r) => r.of != null || r.quantityMilli <= r.askedMilli ? '' : '${qtyText(r.askedMilli)} measured + ${qtyText(r.quantityMilli - r.askedMilli)} for cutting';

/// A product's name up to its first comma, for a message: "Click vinyl plank, natural weathered oak, 5 mm" is "Click vinyl plank".
String shortName(String name) {
  final first = plain(name).split(',').first.trim();
  return first.length < 3 ? plain(name) : first;
}

/// What became of a line: "Oak laminate: 40 m² plus 5.6 for cutting, R14,030.66. 4 rolls of underlay came with it."
String lineSaid(DraftView v, String key, {bool came = false}) {
  final r = v.row(key);
  if (r == null) return 'Changed.';
  final more = r.of == null && r.quantityMilli > r.askedMilli;
  final much = more ? '${howMuch(r.askedMilli, r.unit)} plus ${qtyText(r.quantityMilli - r.askedMilli)} for cutting' : howMuch(r.quantityMilli, r.unit);
  final along = !came ? '' : v.rows.where((x) => x.of == key).map((x) => ' ${howMuch(x.quantityMilli, x.unit)}${x.unit == null || x.unit == 'each' ? '' : ' of'} ${shortName(x.description).toLowerCase()} came with it.').join();
  return '${shortName(r.description)}: $much, ${r.unitPriceMinor == null ? 'no price yet' : randFromMinor(r.netMinor)}.$along';
}

String vatSaid(DraftView v) => '${v.pricesAre == 'no_vat' ? 'No VAT on this quote.' : 'VAT is on.'} The total is ${randFromMinor(v.grossMinor ?? v.netMinor)}.';

/// "Whole quote at 30.0%. You keep R4,149.06."
String marginSaid(DraftView v, DraftRow? line) {
  final m = line == null ? v.marginPercent : line.marginPercent;
  return '${line == null ? 'Whole quote' : shortName(line.description)}${m == null ? '' : ' at ${m.toStringAsFixed(1)}%'}. You keep ${randFromMinor(v.profitMinor)}.';
}

/// A name short enough for a button.
String whoShort(String? name) => name == null || name.length > 16 ? 'the customer' : name;

String percentWords(double? m) => m == null ? '' : m < 0 ? 'loses ${(-m).toStringAsFixed(1)}%' : 'keeps ${m.toStringAsFixed(1)}%';

/// The name an option goes by: the first thing on it that is not on the other one; the engine names them the same way on the card and the customer's page (quote-other.ts).
String nameOfOption(DraftView v, [DraftView? beside]) {
  final mains = v.rows.where((r) => r.of == null).toList(), others = <String>{for (final r in beside?.rows ?? const <DraftRow>[]) r.description};
  final own = mains.where((r) => !others.contains(r.description)).firstOrNull ?? mains.where((r) => v.rows.any((x) => x.of == r.key)).firstOrNull ?? mains.where((r) => r.itemId != null).firstOrNull ?? mains.firstOrNull;
  return own == null ? 'This one' : shortName(own.description);
}
