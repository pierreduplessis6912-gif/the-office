// The words of a quote being made: how much, of what, at what. Every figure arrives from the engine and is only written out here.
import '../../data/quote_draft.dart';
import '../../data/stock.dart' show qtyText;

/// The unit as a person writes it: m2 is m².
String unitWord(String u) => u == 'm2' ? 'm²' : u == 'm3' ? 'm³' : u;

/// "2 rolls", "1 roll", "45.6 m²", "3 lengths".
String howMuch(int milli, String? unit) {
  final n = qtyText(milli), u = unit == null ? '' : unitWord(unit);
  if (u.isEmpty || u == 'each') return n;
  return '$n ${many(u, milli)}';
}

String many(String unit, int milli) {
  final u = unit.length <= 2 || unit.contains(RegExp(r'[²³/]')) ? unit : unit.toLowerCase();
  if (milli == 1000 || u.length <= 2 || u.contains(RegExp(r'[²³/]')) || u.endsWith('s')) return u;
  return u.endsWith('x') || u.endsWith('ch') || u.endsWith('sh') ? '${u}es' : '${u}s';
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

String percentWords(double? m) => m == null ? '' : m < 0 ? 'loses ${(-m).toStringAsFixed(1)}%' : 'keeps ${m.toStringAsFixed(1)}%';
