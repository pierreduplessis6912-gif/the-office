// Ordering, quoting and receiving in PACKS: a box that holds 2.6 m² is typed as "3" and goes to the engine as 7.8 m² (7800 thousandths), because the engine only ever counts an item in its own unit. The pack is a way of typing a
// quantity, nothing more: the document line stays in the item's unit, so stock, prices and totals are unchanged. The conversion is whole-number arithmetic on thousandths, rounded to the nearest thousandth.
import 'money_input.dart';
import 'assistant_model.dart' show quantityFromMilli;

/// A named pack of an item: how many of the item's unit it holds, in thousandths.
class PackSize {
  final String name;
  final int unitsMilli;
  const PackSize(this.name, this.unitsMilli);
}

/// The packs of an item as the engine lists them (`packs` on the item), or none.
List<PackSize> parsePacks(Object? v) {
  final out = <PackSize>[];
  if (v is List) {
    for (final x in v) {
      if (x is Map && x['name'] is String && x['unitsMilli'] is int && (x['unitsMilli'] as int) > 0) out.add(PackSize(x['name'] as String, x['unitsMilli'] as int));
    }
  }
  return out;
}

/// What was typed, as thousandths of the item's unit: as typed when [pack] is null, otherwise that many packs. Null when it is not a number above zero.
int? unitsMilliOf(String typed, PackSize? pack) {
  final q = quantityToMilli(typed);
  if (q == null || q < 1) return null;
  if (pack == null) return q;
  final units = (q * pack.unitsMilli / 1000).round();
  return units < 1 ? null : units;
}

/// "= 7.8 m²" for the hint under a quantity typed in packs, or an empty string when there is nothing to show.
String packHint(String typed, PackSize? pack, String unit) {
  if (pack == null) return '';
  final m = unitsMilliOf(typed, pack);
  return m == null ? '' : '= ${quantityFromMilli(m)}${unit.isEmpty ? '' : ' $unit'}';
}
