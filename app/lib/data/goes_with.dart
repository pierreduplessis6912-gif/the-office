// What goes with a product (docs/decisions/quote-cost.md, section 8): how much extra for cutting, and the things it needs around it with a rule for how much. Recorded once per product; quotes then bring them along by themselves.
import '../core/unit_words.dart';
import 'quote_draft.dart' show DraftProduct;
import 'stock.dart' show qtyText;

Map<String, Object?> _map(Object? v) => v is Map ? v.cast<String, Object?>() : const <String, Object?>{};
int? _int(Object? v) => v is int ? v : null;

/// One covers so much; so much for each; the same on every job.
enum GoesBy { coverage, perMain, perJob }

class GoesAlong {
  GoesAlong({required this.itemId, required this.name, required this.unit, required this.by, required this.milli, this.units = const <String>[], this.holds = const <String, int>{}});
  final int itemId;
  final String name;
  String unit;
  GoesBy by;

  /// The number of the rule in thousandths; null while it is still to be typed.
  int? milli;

  /// The units it can be counted in, where they are known, and what a box or roll of it holds.
  final List<String> units;
  final Map<String, int> holds;

  /// A product just chosen. One sold in a roll that is measured the way the main product is needs nothing typed: the roll says how much it covers.
  factory GoesAlong.fresh(DraftProduct p, String mainUnit) {
    final pack = p.unit == mainUnit ? p.holds.entries.firstOrNull : null;
    final same = pack == null && p.unit == mainUnit;   // measured like the product itself: as much of it as of the product
    return GoesAlong(itemId: p.itemId, name: p.name, unit: pack?.key ?? p.unit, by: same ? GoesBy.perMain : GoesBy.coverage, milli: same ? 1000 : pack?.value, units: p.units, holds: p.holds);
  }

  static GoesAlong? read(Object? v) {
    final m = _map(v), r = _map(m['rule']), id = _int(m['itemId']);
    final (by, milli) = switch (r['kind']) { 'coverage' => (GoesBy.coverage, _int(r['coverageMilli'])), 'per_main' => (GoesBy.perMain, _int(r['perMainMilli'])), 'per_job' => (GoesBy.perJob, _int(r['quantityMilli'])), _ => (GoesBy.coverage, null) };
    if (id == null || milli == null) return null;
    return GoesAlong(itemId: id, name: m['itemName'] is String ? m['itemName']! as String : 'Product #$id', unit: m['unit'] is String ? m['unit']! as String : 'each', by: by, milli: milli);
  }

  Map<String, Object?> toJson() => <String, Object?>{
        'itemId': itemId,
        'unit': unit,
        'rule': switch (by) {
          GoesBy.coverage => <String, Object?>{'kind': 'coverage', 'coverageMilli': milli},
          GoesBy.perMain => <String, Object?>{'kind': 'per_main', 'perMainMilli': milli},
          GoesBy.perJob => <String, Object?>{'kind': 'per_job', 'quantityMilli': milli},
        },
      };

  /// "1 roll for every 15 m²".
  String words(String mainUnit) {
    String some(int n) => unit == 'each' ? qtyText(n) : '${qtyText(n)} ${many(unitWord(unit), n)}';
    final n = milli ?? 0;
    return switch (by) {
      GoesBy.coverage => '${some(1000)} for every ${qtyText(n)} ${many(unitWord(mainUnit), n)}',
      GoesBy.perMain => '${some(n)} for every ${mainUnit == 'each' ? 'one' : unitWord(mainUnit)}',
      GoesBy.perJob => '${some(n)} on every job',
    };
  }

  String question(String mainUnit) => switch (by) {
        GoesBy.coverage => 'How many ${mainUnit == 'each' ? '' : '${many(unitWord(mainUnit), 2000)} '}does 1 ${unit == 'each' ? '' : '${unitWord(unit).toLowerCase()} '}cover?',
        GoesBy.perMain => 'How many ${unit == 'each' ? '' : '${many(unitWord(unit), 2000)} '}for each ${mainUnit == 'each' ? 'one' : unitWord(mainUnit)}?',
        GoesBy.perJob => 'How many ${unit == 'each' ? '' : '${many(unitWord(unit), 2000)} '}on every job?',
      };
}

class ProductSystem {
  const ProductSystem({required this.recorded, required this.wastagePercent, required this.along});

  /// False when nobody has said anything yet, which is not the same as "it needs nothing".
  final bool recorded;
  final double wastagePercent;
  final List<GoesAlong> along;
}

/// Null when it could not be read, or this person may not see it.
ProductSystem? parseSystem(int status, Object? body) {
  final r = _map(_map(body)['result']), all = r['systems'];
  if (status != 200 || all is! List) return null;
  if (all.isEmpty) return const ProductSystem(recorded: false, wastagePercent: 0, along: <GoesAlong>[]);
  final s = _map(all.first), w = s['wastagePercent'], along = s['companions'] is List ? (s['companions']! as List).map(GoesAlong.read).toList() : <GoesAlong?>[];
  if (along.any((a) => a == null)) return null;   // one that cannot be read must not be dropped by saving over it
  return ProductSystem(recorded: true, wastagePercent: w is num ? w.toDouble() : 0, along: along.whereType<GoesAlong>().toList());
}
