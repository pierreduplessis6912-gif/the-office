// The stock room (docs/decisions/inventory-standards.md, step 1): what the business holds of each item and where every unit came from or went. This file only reads what the engine sent: quantities arrive in thousandths and money in minor units, and nothing here adds, averages or values anything. Money is null when the person may not see it.
import '../engine/engine_api.dart';
import '../slice_model.dart' show randFromMinor;

Map<String, Object?>? _map(Object? v) => v is Map<String, Object?> ? v : (v is Map ? v.cast<String, Object?>() : null);
int? _int(Object? v) => v is int ? v : null;
String _str(Object? v, [String or = '']) => v is String && v.trim().isNotEmpty ? v : or;

/// An engine that answers stock questions (the real one over HTTP; the recorded demo does not).
abstract class StockApi {
  /// GET /engine/items?active=true: every item with what is held, promised and where.
  Future<EngineResponse> stockItems();

  /// GET /engine/stock/ledger?itemId=: every movement of one item.
  Future<EngineResponse> stockLedger(int itemId);
}

/// A quantity in thousandths as a person says it: 12000 is "12", 2500 is "2.5", 250 is "0.25".
String qtyText(int milli) {
  final negative = milli < 0, a = milli.abs();
  final frac = (a % 1000).toString().padLeft(3, '0').replaceFirst(RegExp(r'0+$'), '');
  return '${negative ? '-' : ''}${a ~/ 1000}${frac.isEmpty ? '' : '.$frac'}';
}

class StockPlace {
  const StockPlace({required this.name, required this.quantityMilli});
  final String name;
  final int quantityMilli;
}

class StockItem {
  const StockItem({required this.id, required this.sku, required this.name, required this.unit, required this.quantityMilli, required this.reservedMilli, required this.availableMilli, required this.below, required this.places, this.reorderLevelMilli, this.reorderQtyMilli, this.valueMinor, this.averageCostMinor});
  final int id;
  final String sku, name, unit;
  final int quantityMilli, reservedMilli, availableMilli;
  final int? reorderLevelMilli, reorderQtyMilli, valueMinor, averageCostMinor;

  /// The engine's own judgement that this item is at or below its reorder level.
  final bool below;
  final List<StockPlace> places;

  /// "12 sheet on hand", the line under the name.
  String get held => '${qtyText(quantityMilli)}${unit.isEmpty ? '' : ' $unit'} on hand${reservedMilli > 0 ? ', ${qtyText(reservedMilli)} promised' : ''}';
}

class StockView {
  const StockView({required this.items, this.totalValueMinor});
  final List<StockItem> items;
  final int? totalValueMinor;
  int get lowCount => items.where((i) => i.below).length;
}

StockView? parseStock(int status, Object? body) {
  final b = _map(body), r = _map(b?['result']);
  if (status != 200 || b?['status'] != 'ok' || r == null || r['items'] is! List) return null;
  final items = <StockItem>[];
  for (final raw in r['items'] as List) {
    final m = _map(raw);
    if (m == null || m['id'] is! int || m['name'] is! String || m['quantityMilli'] is! int) continue;
    final places = <StockPlace>[];
    for (final p in m['locations'] is List ? m['locations'] as List : const <Object?>[]) {
      final pm = _map(p);
      if (pm != null && pm['quantityMilli'] is int) places.add(StockPlace(name: _str(pm['locationName'], 'Stock'), quantityMilli: pm['quantityMilli'] as int));
    }
    items.add(StockItem(id: m['id'] as int, sku: _str(m['sku']), name: m['name'] as String, unit: _str(m['unit']), quantityMilli: m['quantityMilli'] as int, reservedMilli: _int(m['reservedMilli']) ?? 0, availableMilli: _int(m['availableMilli']) ?? (m['quantityMilli'] as int), below: m['belowReorder'] == true, places: places, reorderLevelMilli: _int(m['reorderLevelMilli']), reorderQtyMilli: _int(m['reorderQtyMilli']), valueMinor: _int(m['valueMinor']), averageCostMinor: _int(m['averageCostMinor'])));
  }
  return StockView(items: items, totalValueMinor: _int(r['totalValueMinor']));
}

/// The one line over the list.
String stockStory(StockView v) {
  if (v.items.isEmpty) return 'No stock items yet.';
  final n = v.items.length, low = v.lowCount;
  final value = v.totalValueMinor == null ? '' : ' Worth ${randFromMinor(v.totalValueMinor!)} at cost.';
  return '$n item${n == 1 ? '' : 's'}${low == 0 ? ', none low' : ', $low low'}.$value';
}

class StockMove {
  const StockMove({required this.id, required this.kind, required this.quantityMilli, required this.place, required this.on, required this.incoming, this.reason, this.jobRef, this.valueMinor, this.reversed = false});
  final int id;
  final String kind, place, on;
  final int quantityMilli;
  final bool incoming, reversed;
  final String? reason, jobRef;
  final int? valueMinor;

  /// "Received 10 at Main store", the plain sentence for one movement.
  String get story {
    final q = qtyText(quantityMilli.abs());
    final what = switch (kind) {
      'receive' => 'Received $q at $place',
      'issue' => 'Used $q from $place${jobRef == null ? '' : ' for $jobRef'}',
      'transfer_in' => 'Moved in $q to $place',
      'transfer_out' => 'Moved out $q from $place',
      'adjust_in' => 'Added $q at $place (${reason ?? 'adjusted'})',
      'adjust_out' => 'Took off $q at $place (${reason ?? 'adjusted'})',
      'reversal_in' => 'Put back $q at $place (undone)',
      'reversal_out' => 'Took back $q at $place (undone)',
      _ => '${incoming ? 'In' : 'Out'} $q at $place',
    };
    return reversed ? '$what, since undone' : what;
  }
}

class StockHistory {
  const StockHistory({required this.moves, required this.truncated});
  final List<StockMove> moves;
  final bool truncated;
}

StockHistory? parseLedger(int status, Object? body) {
  final b = _map(body), r = _map(b?['result']);
  if (status != 200 || b?['status'] != 'ok' || r == null || r['moves'] is! List) return null;
  final moves = <StockMove>[];
  for (final raw in r['moves'] as List) {
    final m = _map(raw);
    if (m == null || m['id'] is! int || m['quantityMilli'] is! int || m['kind'] is! String) continue;
    moves.add(StockMove(id: m['id'] as int, kind: m['kind'] as String, quantityMilli: m['quantityMilli'] as int, place: _str(m['locationName'], 'Stock'), on: _str(m['occurredOn']), incoming: m['direction'] == 'in', reason: m['reason'] is String ? m['reason'] as String : null, jobRef: m['jobRef'] is String ? m['jobRef'] as String : null, valueMinor: _int(m['valueMinor']), reversed: m['reversedByMoveId'] != null));
  }
  return StockHistory(moves: moves.reversed.toList(), truncated: r['truncated'] == true);
}
