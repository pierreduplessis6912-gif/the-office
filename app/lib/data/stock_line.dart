// The line material moves along (docs/decisions/stock-line.md): to order, on the way, here, on the job, as the engine sent it, and what needs doing now. Every figure is the engine's. No widgets.
import '../core/plain_words.dart';
import '../engine/engine_api.dart';
import 'stock.dart' show qtyText;

abstract class StockLineApi {
  /// POST /engine/stock/order-plan: what ordering this would come to. Nothing is recorded.
  Future<EngineResponse> stockOrderPlan(Map<String, Object?> ask);
}

enum Stage { order, way, here, out }

const Map<Stage, String> stageWords = <Stage, String>{Stage.order: 'To order', Stage.way: 'On the way', Stage.here: 'Here', Stage.out: 'On the job'};

typedef Pack = ({String name, int holdsMilli});

String _many(String s) => RegExp(r'(s|x|ch|sh)$').hasMatch(s) ? '${s}es' : '${s}s';

/// "21 boxes" when it is only sold whole and comes out whole, else "50.4 m²".
String amountWords(int milli, String unit, Pack? pack) {
  if (pack != null && pack.holdsMilli > 0) {
    final n = milli / pack.holdsMilli, r = n.round();
    if ((n - r).abs() < 0.002) return '$r ${r == 1 ? pack.name.toLowerCase() : _many(pack.name.toLowerCase())}';
  }
  final u = switch (unit) { 'm2' => 'm²', 'm3' => 'm³', _ => plain(unit) }, one = milli == 1000 || !RegExp(r'^[a-z]{3,}$').hasMatch(u) || u == 'each';
  return '${qtyText(milli)}${u.isEmpty || u == 'each' ? '' : ' ${one ? u : _many(u)}'}';
}

/// The same with the metres behind the boxes: "21 boxes, 50.4 m²".
String amountInFull(int milli, String unit, Pack? pack) {
  final short = amountWords(milli, unit, pack), own = amountWords(milli, unit, null);
  return pack == null || short == own || pack.holdsMilli == 1000 ? short : '$short, $own';
}

class LineOf {
  const LineOf({required this.itemId, required this.name, required this.unit, required this.milli, this.pack, this.stage = Stage.way, this.orderId, this.forWho, this.assumed = false});
  final int itemId, milli;
  final String name, unit;
  final Pack? pack;
  final Stage stage;
  final int? orderId;

  /// Taken to be on the job since its first day; nobody said so.
  final bool assumed;

  /// Whose it is, on an order; null for the shelf.
  final String? forWho;
  String get words => amountWords(milli, unit, pack);
}

class JobMaterial {
  const JobMaterial({required this.jobId, required this.quotationId, required this.customer, required this.what, required this.from, required this.to, required this.done, required this.lines, required this.stands, this.invoiceId, this.snagId});
  final int? jobId, quotationId;

  /// A straight invoice that still owes something.
  final int? invoiceId;

  /// What a snag on that job needs, apart from the job's own.
  final int? snagId;
  final String customer, what;
  final String? from, to;
  final bool done;
  final List<LineOf> lines;
  final Stage stands;
  Iterable<LineOf> at(Stage s) => lines.where((l) => l.stage == s);
}

/// Something a job that starts soon still lacks. [local]: it cannot come in time, so it is got from a shop close by.
class ShortLine {
  const ShortLine({required this.of, required this.ordered, required this.local, this.chosen = false, this.supplier, this.number, this.expectedOn, this.key});
  final LineOf of;

  /// Which need of a snag it is; null for the job's own material.
  final String? key;
  final bool ordered, local;

  /// Somebody chose it, however far off the job is.
  final bool chosen;
  final String? supplier, expectedOn;
  final int? number;
}

class ShortJob {
  const ShortJob({required this.jobId, required this.customer, required this.what, required this.from, required this.started, required this.lines, this.snagId});
  final int? snagId;
  final int jobId;
  final String customer, what, from;
  final bool started;
  final List<ShortLine> lines;
}

/// The list to send to whoever fetches it: only what is to be got locally, by job.
String shoppingWords(List<ShortJob> jobs) => <String>[
      for (final j in jobs)
        if (j.lines.any((l) => l.local)) <String>['For ${j.customer}, ${plain(j.what)}:', for (final l in j.lines) if (l.local) '- ${plain(l.of.name)}: ${amountInFull(l.of.milli, l.of.unit, l.of.pack)}'].join('\n'),
    ].join('\n\n');

class WayOrder {
  const WayOrder({required this.id, required this.number, required this.supplier, required this.orderedOn, required this.expectedOn, required this.sent, required this.due, required this.lines, required this.forWho, required this.shelf});
  final int id;
  final int? number;
  final String supplier, orderedOn, due;
  final String? expectedOn;
  final bool sent, shelf;
  final List<LineOf> lines;
  final List<String> forWho;
}

/// One thing that needs doing. [kind]: short, send, arrived, hand, order or back.
class StockTask {
  const StockTask({required this.kind, this.id, this.number, this.supplier = '', this.customer = '', this.what = '', this.due = '', this.on, this.things = 0, this.local = 0, this.forWho = const <String>[], this.shelf = false});
  final String kind, supplier, customer, what, due;
  final int? id, number;
  final String? on;
  final int things, local;
  final List<String> forWho;
  final bool shelf;
}

/// What a straight invoice owes, or a snag needs, and nobody has ordered: one of the two numbers says for what.
typedef SaleNeed = ({int? invoiceId, int? snagId, int itemId, int milli});

class StockLine {
  const StockLine({required this.counts, required this.jobs, this.short = const <ShortJob>[], this.maySource = false, required this.way, required this.tasks, required this.quoteIds, required this.maybe, required this.shelf, this.sales = const <SaleNeed>[], required this.mayOrder, required this.mayReceive, required this.mayMove});
  final Map<Stage, int> counts;
  final List<JobMaterial> jobs;
  final List<ShortJob> short;
  final List<WayOrder> way;
  final List<StockTask> tasks;

  /// What is to be ordered: accepted quotes, and what the shelf runs short of ([itemId], how much).
  final List<int> quoteIds;
  final List<({int itemId, int milli})> shelf;

  /// What straight invoices owe and nobody has ordered.
  final List<SaleNeed> sales;

  /// A yes whose deposit is not in: offered, never put on by itself.
  final List<({int id, String customer, int number})> maybe;
  final bool mayOrder, mayReceive, mayMove, maySource;
  bool get empty => jobs.isEmpty && way.isEmpty && tasks.isEmpty && maybe.isEmpty;
}

/// What nobody has said anything about for one job (GET /engine/stock/line?job=N), what this person may say, and whether anything is out on it.
({List<ShortLine> lines, bool mayReceive, bool maySource, bool out})? parseUnsaid(int status, Object? body) {
  final r = status == 200 && body is Map ? body['result'] : null, may = r is Map ? r['may'] : null;
  if (r is! Map || r['unsaid'] is! List) return null;
  return (lines: _short(r['unsaid']), mayReceive: may is Map && may['receive'] == true, maySource: may is Map && may['source'] == true, out: _list(r['jobs']).any((j) => j is Map && _lines(j['lines']).any((l) => l.stage == Stage.out)));
}

List<Object?> _list(Object? v) => v is List ? v : const <Object?>[];
int? _int(Object? v) => v is int ? v : null;
String _s(Object? v) => v is String ? v : '';
Pack? packOf(Object? v) => v is Map && v['name'] is String && v['holdsMilli'] is int ? (name: v['name'] as String, holdsMilli: v['holdsMilli'] as int) : null;
Stage? _stage(Object? v) => Stage.values.where((s) => s.name == v).firstOrNull;
List<LineOf> _lines(Object? v) => <LineOf>[
      for (final l in _list(v))
        if (l is Map && l['name'] is String && l['quantityMilli'] is int) LineOf(itemId: _int(l['itemId']) ?? 0, name: l['name'] as String, unit: _s(l['unit']), milli: l['quantityMilli'] as int, pack: packOf(l['pack']), stage: _stage(l['stage']) ?? Stage.way, orderId: _int(l['orderId']), forWho: l['forWho'] is String ? l['forWho'] as String : null, assumed: l['assumed'] == true),
    ];
List<ShortLine> _short(Object? v) => <ShortLine>[
      for (final l in _list(v))
        if (l is Map) for (final of in _lines(<Object?>[l])) ShortLine(of: of, ordered: l['why'] == 'way', local: l['local'] == true, chosen: l['chosen'] == true, key: l['key'] is String ? l['key'] as String : null, supplier: l['supplier'] is String ? l['supplier'] as String : null, number: _int(l['number']), expectedOn: l['expectedOn'] is String ? l['expectedOn'] as String : null),
    ];
List<String> _names(Object? v) => _list(v).whereType<String>().toList();

StockLine? parseStockLine(int status, Object? body) {
  final r = status == 200 && body is Map ? body['result'] : null, c = r is Map ? r['counts'] : null, need = r is Map ? r['toOrder'] : null, may = r is Map ? r['may'] : null;
  if (r is! Map || c is! Map || need is! Map) return null;
  return StockLine(
    counts: <Stage, int>{for (final s in Stage.values) s: _int(c[s.name]) ?? 0},
    jobs: <JobMaterial>[
      for (final j in _list(r['jobs']))
        if (j is Map) JobMaterial(jobId: _int(j['jobId']), quotationId: _int(j['quotationId']), customer: _s(j['customer']), what: _s(j['what']), from: j['from'] is String ? j['from'] as String : null, to: j['to'] is String ? j['to'] as String : null, done: j['done'] == true, lines: _lines(j['lines']), stands: _stage(j['stands']) ?? Stage.out, invoiceId: _int(j['invoiceId']), snagId: _int(j['snagId'])),
    ],
    short: <ShortJob>[
      for (final j in _list(r['short']))
        if (j is Map && j['jobId'] is int)
          ShortJob(jobId: j['jobId'] as int, customer: _s(j['customer']), what: _s(j['what']), from: _s(j['from']), started: j['started'] == true, lines: _short(j['lines']), snagId: _int(j['snagId'])),
    ],
    way: <WayOrder>[
      for (final o in _list(r['way']))
        if (o is Map && o['orderId'] is int) WayOrder(id: o['orderId'] as int, number: _int(o['number']), supplier: _s(o['supplier']), orderedOn: _s(o['orderedOn']), expectedOn: o['expectedOn'] is String ? o['expectedOn'] as String : null, sent: o['sent'] == true, due: _s(o['due']), lines: _lines(o['lines']), forWho: _names(o['forWho']), shelf: o['shelf'] == true),
    ],
    tasks: <StockTask>[
      for (final t in _list(r['tasks']))
        if (t is Map && const <String>{'short', 'send', 'arrived', 'hand', 'order', 'back'}.contains(t['kind']))
          StockTask(kind: t['kind'] as String, id: _int(t['orderId']) ?? _int(t['jobId']) ?? _int(t['invoiceId']), number: _int(t['number']), supplier: _s(t['supplier']), customer: _s(t['customer']), what: _s(t['what']), due: _s(t['due']), on: t['expectedOn'] is String ? t['expectedOn'] as String : (t['from'] is String ? t['from'] as String : null), things: _int(t['things']) ?? 0, local: _int(t['local']) ?? 0, forWho: _names(t['kind'] == 'short' || t['kind'] == 'hand' ? t['names'] : t['forWho']), shelf: t['shelf'] == true),
    ],
    quoteIds: <int>[for (final q in _list(need['quotes'])) if (q is Map && q['quotationId'] is int) q['quotationId'] as int],
    maybe: <({int id, String customer, int number})>[for (final q in _list(need['maybe'])) if (q is Map && q['quotationId'] is int) (id: q['quotationId'] as int, customer: _s(q['customer']), number: _int(q['number']) ?? q['quotationId'] as int)],
    shelf: <({int itemId, int milli})>[for (final s in _list(need['shelf'])) if (s is Map && s['itemId'] is int && s['quantityMilli'] is int) (itemId: s['itemId'] as int, milli: s['quantityMilli'] as int)],
    sales: <SaleNeed>[for (final s in _list(need['sales'])) if (s is Map && s['invoiceId'] is int && s['itemId'] is int && s['quantityMilli'] is int) (invoiceId: s['invoiceId'] as int, snagId: null, itemId: s['itemId'] as int, milli: s['quantityMilli'] as int), for (final s in _list(need['snags'])) if (s is Map && s['snagId'] is int && s['itemId'] is int && s['quantityMilli'] is int) (invoiceId: null, snagId: s['snagId'] as int, itemId: s['itemId'] as int, milli: s['quantityMilli'] as int)],
    mayOrder: may is Map && may['order'] == true,
    mayReceive: may is Map && may['receive'] == true,
    mayMove: may is Map && may['move'] == true,
    maySource: may is Map && may['source'] == true,
  );
}

/// One line of what would be ordered.
class PlanRow {
  const PlanRow({required this.itemId, required this.quotationId, required this.customer, required this.name, required this.unit, required this.wantMilli, required this.keepMilli, required this.leftMilli, required this.off, required this.asks, required this.from, this.supplierId, this.supplier = '', this.buyMilli = 0, this.buyUnit = '', this.pack, this.packCount, this.netMinor, this.invoiceId, this.snagId});
  final int itemId, wantMilli, keepMilli, leftMilli, buyMilli;
  final int? quotationId, invoiceId, snagId, supplierId, packCount, netMinor;
  final String? customer, asks;
  final String name, unit, supplier, buyUnit;
  final bool off;
  final Pack? pack;
  final List<({int id, String name, int netMinor})> from;
}

class OrderPlan {
  const OrderPlan({required this.rows, required this.vat, required this.orders});
  final List<PlanRow> rows;
  final bool? vat;
  final List<({int supplierId, String supplier, int netMinor, int grossMinor})> orders;
  int get grossMinor => orders.fold(0, (t, o) => t + o.grossMinor);
}

OrderPlan? parseOrderPlan(int status, Object? body) {
  final r = status == 200 && body is Map ? body['result'] : null;
  if (r is! Map || r['rows'] is! List) return null;
  return OrderPlan(
    vat: r['vat'] is bool ? r['vat'] as bool : null,
    orders: <({int supplierId, String supplier, int netMinor, int grossMinor})>[for (final o in _list(r['orders'])) if (o is Map && o['supplierId'] is int) (supplierId: o['supplierId'] as int, supplier: _s(o['supplier']), netMinor: _int(o['netMinor']) ?? 0, grossMinor: _int(o['grossMinor']) ?? 0)],
    rows: <PlanRow>[
      for (final x in _list(r['rows']))
        if (x is Map && x['itemId'] is int)
          () {
            final b = x['buy'] is Map ? x['buy'] as Map : null, p = b?['pack'];
            return PlanRow(
              itemId: x['itemId'] as int, quotationId: _int(x['quotationId']), invoiceId: _int(x['invoiceId']), snagId: _int(x['snagId']), customer: x['customer'] is String ? x['customer'] as String : null, name: _s(x['name']), unit: _s(x['unit']), wantMilli: _int(x['stockMilli']) ?? 0, keepMilli: _int(x['keepMilli']) ?? 0, leftMilli: _int(x['leftMilli']) ?? 0, off: x['off'] == true, asks: x['asks'] is String ? x['asks'] as String : null,
              from: <({int id, String name, int netMinor})>[for (final f in _list(x['from'])) if (f is Map && f['supplierId'] is int) (id: f['supplierId'] as int, name: _s(f['supplier']), netMinor: _int(f['netMinor']) ?? 0)],
              supplierId: _int(b?['supplierId']), supplier: _s(b?['supplier']), buyMilli: _int(b?['quantityMilli']) ?? 0, buyUnit: _s(b?['unit']), pack: packOf(p), packCount: p is Map ? _int(p['count']) : null, netMinor: _int(b?['netMinor']),
            );
          }(),
    ],
  );
}
