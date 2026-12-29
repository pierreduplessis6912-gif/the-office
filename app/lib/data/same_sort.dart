// The same sort of thing (docs/decisions/same-sort.md): ranges of two suppliers that look alike and are asked about, and what a person has already said. Every figure and every guess is the engine's; nothing counts until it was approved.
import '../core/unit_words.dart';
import '../engine/engine_api.dart';
import 'insight.dart' show wholeRand;

abstract class SameSortApi {
  /// POST /engine/sorts/no: these two are not the same. The person's own answer, so that it is not asked again.
  Future<EngineResponse> notTheSame(List<int> a, List<int> b);
}

class SortProduct {
  const SortProduct(this.id, this.name);
  final int id;
  final String name;
}

/// One supplier's part: what they call it, the products, and what they charge for one unit.
class SortSide {
  const SortSide({required this.supplier, required this.label, required this.items, required this.fromMinor, required this.toMinor});
  final String supplier, label;
  final List<SortProduct> items;
  final int fromMinor, toMinor;

  /// "20 products, R259 to R266 a m²".
  String words(String unit) {
    final many = '${items.length} ${items.length == 1 ? 'product' : 'products'}';
    if (toMinor == 0) return many;
    return '$many, ${fromMinor == toMinor ? wholeRand(fromMinor) : '${wholeRand(fromMinor)} to ${wholeRand(toMinor)}'} ${unit == 'each' ? 'each' : 'a ${unitWord(unit).toLowerCase()}'}';
  }
}

/// Two ranges that may be one sort. [intoId] is the sort one of them is in already: a yes adds the other.
class SortAsk {
  const SortAsk({required this.name, required this.unit, required this.a, required this.b, required this.itemIds, required this.sizeUnsaid, this.intoId, this.intoName});
  final String name, unit;
  final SortSide a, b;
  final List<int> itemIds;
  final bool sizeUnsaid;
  final int? intoId;
  final String? intoName;
  String get key => '${a.items.first.id}-${b.items.first.id}';
}

class KnownSort {
  const KnownSort({required this.id, required this.name, required this.unit, required this.itemIds, required this.from});
  final int id;
  final String name, unit;
  final List<int> itemIds;
  final List<SortSide> from;
}

class SameSorts {
  const SameSorts({required this.asks, required this.sorts, required this.askCount});
  final List<SortAsk> asks;
  final List<KnownSort> sorts;
  final int askCount;
}

Map<String, Object?> _map(Object? v) => v is Map ? v.cast<String, Object?>() : const <String, Object?>{};
List<Map<String, Object?>> _list(Object? v) => v is List ? <Map<String, Object?>>[for (final x in v) if (x is Map) x.cast<String, Object?>()] : const <Map<String, Object?>>[];
List<int> _ids(Object? v) => v is List ? v.whereType<int>().toList() : const <int>[];
int _int(Object? v) => v is int ? v : 0;
SortSide _side(Map<String, Object?> m) => SortSide(supplier: '${m['supplier'] ?? ''}', label: m['label'] is String ? m['label']! as String : '', fromMinor: _int(m['fromMinor']), toMinor: _int(m['toMinor']), items: <SortProduct>[for (final i in _list(m['items'])) if (i['id'] is int) SortProduct(i['id']! as int, '${i['name']}')]);

SameSorts? parseSameSorts(int status, Object? body) {
  final r = _map(_map(body)['result']);
  if (status != 200 || r['measure'] != 'item_sorts') return null;
  final asks = <SortAsk>[];
  for (final a in _list(r['asks'])) {
    final sides = _list(a['sides']).map(_side).toList(), into = _map(a['into']);
    if (sides.length != 2 || sides.any((s) => s.items.isEmpty)) continue;
    asks.add(SortAsk(name: '${a['name']}', unit: '${a['unit']}', a: sides[0], b: sides[1], itemIds: _ids(a['itemIds']), sizeUnsaid: a['sizeUnsaid'] == true, intoId: into['id'] as int?, intoName: into['name'] as String?));
  }
  return SameSorts(asks: asks, askCount: _int(r['askCount']), sorts: <KnownSort>[for (final s in _list(r['sorts'])) if (s['id'] is int) KnownSort(id: s['id']! as int, name: '${s['name']}', unit: '${s['unit']}', itemIds: _ids(s['itemIds']), from: _list(s['from']).map(_side).toList())]);
}
