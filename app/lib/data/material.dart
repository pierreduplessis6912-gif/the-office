// What an accepted quote needs (docs/decisions/order-from-quote.md), as the engine works it out: from stock, from which supplier, and what was already ordered for it. Every figure is the engine's; this only carries what a person chose.
import '../engine/engine_api.dart';
import 'stock_line.dart' show LineOf, packOf;

abstract class MaterialApi {
  /// POST /engine/quotes/material: [say] holds vat and choose, as they are sent with the order too.
  Future<EngineResponse> quoteMaterial(int quotationId, Map<String, Object?> say);

  /// POST /engine/quotes/local: somebody gets it from a shop close by, or not after all. Kept at once.
  Future<EngineResponse> quoteLocal(int quotationId, int itemId, bool local);
}

class NeedFrom {
  const NeedFrom({required this.id, required this.name, required this.netMinor});
  final int id, netMinor;
  final String name;
}

class Need {
  const Need({this.local = false, this.lack, required this.itemId, required this.name, required this.unit, required this.neededMilli, required this.doneMilli, required this.comingMilli, required this.keepMilli, required this.off, required this.supplier, required this.supplierId, required this.quantityMilli, required this.buyUnit, required this.packName, required this.packCount, required this.packHoldsMilli, required this.netMinor, required this.asks, required this.from, this.alike});
  final int itemId, neededMilli, keepMilli, comingMilli;

  /// Taken by the job or kept for it.
  final int doneMilli;
  final String name, unit;
  final bool off;

  /// What would be ordered; null when nothing is, or when it is not known from whom.
  final String? supplier, buyUnit, packName;
  final int? supplierId, quantityMilli, packCount, packHoldsMilli, netMinor;

  /// 'who': several supply it and none was chosen. 'price': nobody has a price for it.
  final String? asks;
  final List<NeedFrom> from;

  /// Somebody chose to get it from a shop close by.
  final bool local;

  /// What is not here yet, in whole boxes; null when nothing is missing.
  final LineOf? lack;

  /// Another supplier has the same sort for less: who, what, and by how many percent. Only said.
  final (String, String, int)? alike;
}

class MadeOrder {
  const MadeOrder({required this.id, required this.number, required this.supplier, required this.status, required this.grossMinor, required this.sent});
  final int id, grossMinor;
  final int? number;
  final String supplier, status;
  final bool sent;
}

class Material {
  const Material({required this.rows, required this.vat, required this.orders, required this.netMinor, required this.taxMinor, required this.made, required this.ready, required this.may});
  final List<Need> rows;

  /// Whether VAT comes on top of the prices; null while nobody ever said.
  final bool? vat;
  final int orders, netMinor, taxMinor;
  final List<MadeOrder> made;
  final bool ready, may;
}

Material? parseMaterial(int status, Object? body) {
  final r = status == 200 && body is Map ? body['result'] : null;
  if (r is! Map || r['rows'] is! List) return null;
  int? whole(Object? v) => v is int ? v : null;
  String text(Object? v) => v is String ? v : '';
  final rows = <Need>[], orders = r['orders'], made = r['made'];
  for (final n in r['rows'] as List) {
    if (n is! Map || n['itemId'] is! int) return null;
    final b = n['buy'], p = b is Map ? b['pack'] : null, from = n['from'], like = n['alike'];
    rows.add(Need(
      itemId: n['itemId'] as int,
      name: text(n['name']),
      unit: text(n['unit']),
      neededMilli: whole(n['neededMilli']) ?? 0,
      doneMilli: (whole(n['usedMilli']) ?? 0) + (whole(n['keptMilli']) ?? 0),
      comingMilli: whole(n['comingMilli']) ?? 0,
      keepMilli: whole(n['keepMilli']) ?? 0,
      off: n['off'] == true,
      local: n['local'] == true,
      lack: n['lack'] is Map && (n['lack'] as Map)['quantityMilli'] is int ? LineOf(itemId: n['itemId'] as int, name: text(n['name']), unit: text(n['unit']), milli: (n['lack'] as Map)['quantityMilli'] as int, pack: packOf((n['lack'] as Map)['pack'])) : null,
      supplier: b is Map ? text(b['supplier']) : null,
      supplierId: b is Map ? whole(b['supplierId']) : null,
      quantityMilli: b is Map ? whole(b['quantityMilli']) : null,
      buyUnit: b is Map ? text(b['unit']) : null,
      packName: p is Map ? text(p['name']) : null,
      packCount: p is Map ? whole(p['count']) : null,
      packHoldsMilli: p is Map ? whole(p['holdsMilli']) : null,
      netMinor: b is Map ? whole(b['netMinor']) : null,
      asks: n['asks'] is String ? n['asks'] as String : null,
      from: <NeedFrom>[if (from is List) for (final f in from) if (f is Map && f['supplierId'] is int) NeedFrom(id: f['supplierId'] as int, name: text(f['supplier']), netMinor: whole(f['netMinor']) ?? 0)],
      alike: like is Map && like['percent'] is int ? (text(like['supplier']), text(like['name']), like['percent'] as int) : null,
    ));
  }
  int sum(String k) => orders is List ? orders.fold<int>(0, (t, o) => t + (o is Map ? whole(o[k]) ?? 0 : 0)) : 0;
  return Material(
    rows: rows,
    vat: r['vat'] is bool ? r['vat'] as bool : null,
    orders: orders is List ? orders.length : 0,
    netMinor: sum('netMinor'),
    taxMinor: sum('taxMinor'),
    made: <MadeOrder>[if (made is List) for (final o in made) if (o is Map && o['id'] is int) MadeOrder(id: o['id'] as int, number: whole(o['number']), supplier: text(o['supplier']), status: text(o['status']), grossMinor: whole(o['grossMinor']) ?? 0, sent: o['sent'] == true)],
    ready: r['ready'] == true,
    may: r['may'] == true,
  );
}
