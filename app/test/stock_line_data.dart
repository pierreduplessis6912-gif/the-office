// A made-up business for the line of stock: the answers of /engine/stock/line and /engine/stock/order-plan as the engine writes them (tools/engine-stock-line.test.js pins the engine's side). Used by the tests and by the pictures.
import 'package:the_office/data/stock_line.dart';
import 'package:the_office/engine/engine_api.dart';
import 'package:the_office/engine/engine_fixtures.dart';

const Map<String, Object?> _box = <String, Object?>{'name': 'Box', 'holdsMilli': 2400}, _roll = <String, Object?>{'name': 'Roll', 'holdsMilli': 15000};
Map<String, Object?> lineOf(int item, String name, String unit, int milli, {String? stage, Object? pack, String? forWho, int? quote}) => <String, Object?>{'itemId': item, 'name': name, 'unit': unit, 'quantityMilli': milli, 'pack': pack, if (stage != null) 'stage': stage, 'forWho': forWho, 'quotationId': quote};

final Map<String, Object?> stockLineBody = <String, Object?>{
  'status': 'ok',
  'result': <String, Object?>{
    'measure': 'stock_line',
    'counts': <String, Object?>{'order': 3, 'way': 3, 'here': 5, 'out': 2},
    'toOrder': <String, Object?>{
      'quotes': <Object?>[<String, Object?>{'quotationId': 9, 'number': 9, 'customer': 'Mrs Ward', 'paid': true, 'rows': <Object?>[]}],
      'maybe': <Object?>[<String, Object?>{'quotationId': 12, 'number': 12, 'customer': 'Mr Pillay', 'paid': false, 'rows': <Object?>[]}],
      'shelf': <Object?>[<String, Object?>{...lineOf(3, 'Foam underlay, 3 mm', 'm2', 60000, pack: _roll), 'leftMilli': 30000, 'levelMilli': 45000}],
    },
    'way': <Object?>[
      <String, Object?>{'orderId': 41, 'number': 41, 'supplier': 'Midland Supplies', 'orderedOn': '2026-12-21', 'expectedOn': '2026-12-29', 'sent': true, 'due': 'today', 'lines': <Object?>[lineOf(2, 'Laminate 8 mm, light ash', 'm2', 33600, pack: _box, forWho: 'Mr Dube', quote: 8), lineOf(4, 'Aluminium trim, 2.7 m', 'length', 3000, forWho: 'Mr Dube', quote: 8)], 'forWho': <Object?>['Mr Dube'], 'shelf': false},
      <String, Object?>{'orderId': 42, 'number': 42, 'supplier': 'Tides Flooring', 'orderedOn': '2026-12-28', 'expectedOn': null, 'sent': true, 'due': 'unknown', 'lines': <Object?>[lineOf(5, 'Flooring adhesive, 5 litre', 'tub', 6000)], 'forWho': <Object?>[], 'shelf': true},
    ],
    'jobs': <Object?>[
      <String, Object?>{'jobId': 1, 'quotationId': 7, 'customer': 'Mrs Naidoo', 'what': 'Kitchen floor', 'from': '2026-12-30', 'to': '2026-12-30', 'done': false, 'stands': 'here', 'lines': <Object?>[lineOf(6, 'Stick-down vinyl, grey ash', 'm2', 21600, stage: 'here', pack: _box), lineOf(5, 'Flooring adhesive, 5 litre', 'tub', 1000, stage: 'here'), lineOf(4, 'Aluminium trim, 2.7 m', 'length', 2000, stage: 'here')]},
      <String, Object?>{'jobId': 2, 'quotationId': 8, 'customer': 'Mr Dube', 'what': 'Passage laminate', 'from': '2027-01-04', 'to': '2027-01-05', 'done': false, 'stands': 'way', 'lines': <Object?>[lineOf(2, 'Laminate 8 mm, light ash', 'm2', 33600, stage: 'way', pack: _box), lineOf(4, 'Aluminium trim, 2.7 m', 'length', 3000, stage: 'way'), lineOf(3, 'Foam underlay, 3 mm', 'm2', 30000, stage: 'here', pack: _roll)]},
      <String, Object?>{'jobId': null, 'quotationId': 9, 'customer': 'Mrs Ward', 'what': 'No job planned yet', 'from': null, 'to': null, 'done': false, 'stands': 'order', 'lines': <Object?>[lineOf(1, 'Click vinyl, weathered oak', 'm2', 48000, stage: 'order', pack: _box), lineOf(3, 'Foam underlay, 3 mm', 'm2', 48000, stage: 'order', pack: _roll), lineOf(4, 'Aluminium trim, 2.7 m', 'length', 2000, stage: 'here')]},
      <String, Object?>{'jobId': 4, 'quotationId': 6, 'customer': 'Mr Botha', 'what': 'Bedroom floor', 'from': '2026-12-28', 'to': '2026-12-29', 'done': true, 'stands': 'out', 'lines': <Object?>[lineOf(6, 'Stick-down vinyl, grey ash', 'm2', 19000, stage: 'out', pack: _box), lineOf(5, 'Flooring adhesive, 5 litre', 'tub', 2000, stage: 'out')]},
    ],
    'short': <Object?>[
      <String, Object?>{'jobId': 1, 'quotationId': 7, 'customer': 'Mrs Naidoo', 'what': 'Kitchen floor', 'from': '2026-12-30', 'started': false, 'lines': <Object?>[
        <String, Object?>{...lineOf(5, 'Flooring adhesive, 5 litre', 'tub', 1000), 'why': 'order', 'supplier': 'Tides Flooring', 'number': null, 'expectedOn': null, 'local': true},
        <String, Object?>{...lineOf(6, 'Stick-down vinyl, grey ash', 'm2', 4800, pack: _box), 'why': 'way', 'supplier': 'Midland Supplies', 'number': 41, 'expectedOn': '2026-12-29', 'local': false},
      ]},
    ],
    'tasks': <Object?>[
      <String, Object?>{'kind': 'short', 'jobId': 1, 'customer': 'Mrs Naidoo', 'what': 'Kitchen floor', 'from': '2026-12-30', 'things': 2, 'local': 1, 'names': <Object?>['Flooring adhesive, 5 litre', 'Stick-down vinyl, grey ash']},
      <String, Object?>{'kind': 'arrived', 'orderId': 41, 'number': 41, 'supplier': 'Midland Supplies', 'due': 'today', 'expectedOn': '2026-12-29', 'forWho': <Object?>['Mr Dube'], 'shelf': false},
      <String, Object?>{'kind': 'order', 'things': 3, 'forWho': <Object?>['Mrs Ward'], 'shelf': true},
      <String, Object?>{'kind': 'back', 'jobId': 4, 'customer': 'Mr Botha', 'what': 'Bedroom floor'},
    ],
    'may': <String, Object?>{'order': true, 'receive': true, 'move': true, 'source': true},
  },
};

/// Works an order out as the engine would, for the few products above.
Map<String, Object?> planBody(Map<String, Object?> ask) {
  final rows = <Map<String, Object?>>[], sums = <int, int>{}, vat = ask['vat'];
  void row(int item, String name, int? quote, String? who, int want, int holds, int price, int left, int keep, Map<Object?, Object?>? say) {
    final off = say?['off'] == true, sup = item == 3 ? (say?['supplierId'] as int?) : 1, n = say?['quantityMilli'] is int ? ((say!['quantityMilli']! as int) / holds).ceil() : (want / holds).ceil(), net = n * price;
    if (!off && sup != null) sums[sup] = (sums[sup] ?? 0) + net;
    rows.add(<String, Object?>{'itemId': item, 'quotationId': quote, 'customer': who, 'paid': true, 'name': name, 'unit': 'm2', 'stockMilli': off ? 0 : want, 'keepMilli': keep, 'leftMilli': left, 'off': off, 'asks': !off && sup == null ? 'who' : null,
      'from': item == 3 && !off ? <Object?>[for (final (id, s) in const [(1, 'Tides Flooring'), (2, 'Midland Supplies')]) <String, Object?>{'supplierId': id, 'supplier': s, 'netMinor': net + id * 100}] : <Object?>[],
      'buy': off || sup == null ? null : <String, Object?>{'supplierId': sup, 'supplier': sup == 1 ? 'Tides Flooring' : 'Midland Supplies', 'unit': 'm2', 'quantityMilli': n * holds, 'pack': <String, Object?>{'name': holds == 2400 ? 'Box' : 'Roll', 'count': n, 'holdsMilli': holds}, 'unitPriceMinor': 1, 'netMinor': net}});
  }

  for (final q in ask['quotes']! as List) {
    final m = q as Map, choose = <Object?, Map<Object?, Object?>>{for (final c in m['choose'] as List? ?? const <Object?>[]) (c as Map)['itemId']: c};
    row(1, 'Click vinyl, weathered oak', m['quotationId'] as int, m['quotationId'] == 9 ? 'Mrs Ward' : 'Mr Pillay', 48000, 2400, 58400, 4800, 4800, choose[1]);
  }
  for (final s in ask['shelf']! as List) {
    row((s as Map)['itemId'] as int, 'Foam underlay, 3 mm', null, null, s['stockMilli'] as int, 15000, 21000, 30000, 0, s);
    if (s['invoiceId'] != null) rows.last.addAll(<String, Object?>{'invoiceId': s['invoiceId'], 'customer': 'Mrs Naidoo'});
  }
  return <String, Object?>{'status': 'ok', 'result': <String, Object?>{'measure': 'stock_order_plan', 'rows': rows, 'vat': vat, 'orders': <Object?>[for (final e in sums.entries) <String, Object?>{'supplierId': e.key, 'supplier': e.key == 1 ? 'Tides Flooring' : 'Midland Supplies', 'netMinor': e.value, 'taxMinor': vat == true ? e.value * 15 ~/ 100 : 0, 'grossMinor': vat == true ? e.value * 115 ~/ 100 : e.value}]}};
}

/// The same business with a straight invoice: some of it is here to hand over, some is still to be ordered (tools/engine-sale-stock.test.js pins the engine's side).
Map<String, Object?> saleLineBody() {
  final r = <String, Object?>{...stockLineBody['result']! as Map<String, Object?>};
  r['toOrder'] = <String, Object?>{'quotes': <Object?>[], 'maybe': <Object?>[], 'shelf': <Object?>[], 'sales': <Object?>[<String, Object?>{...lineOf(3, 'Foam underlay, 3 mm', 'm2', 30000, pack: _roll), 'invoiceId': 77, 'number': 58, 'customer': 'Mrs Naidoo'}]};
  r['short'] = <Object?>[];
  r['tasks'] = <Object?>[
    <String, Object?>{'kind': 'hand', 'invoiceId': 77, 'number': 58, 'customer': 'Mrs Naidoo', 'names': <Object?>['Stick-down vinyl, grey ash'], 'all': false},
    <String, Object?>{'kind': 'order', 'things': 1, 'forWho': <Object?>['Mrs Naidoo'], 'shelf': false},
  ];
  r['jobs'] = <Object?>[<String, Object?>{'jobId': null, 'quotationId': null, 'invoiceId': 77, 'customer': 'Mrs Naidoo', 'what': 'Invoice #58', 'from': null, 'to': null, 'done': false, 'stands': 'order', 'lines': <Object?>[lineOf(3, 'Foam underlay, 3 mm', 'm2', 30000, stage: 'order', pack: _roll), lineOf(6, 'Stick-down vinyl, grey ash', 'm2', 9600, stage: 'here', pack: _box)]}];
  return <String, Object?>{'status': 'ok', 'result': r};
}

class SaleLineFixture extends StockLineFixture {
  @override
  Future<EngineResponse> read(String path) async => path == '/engine/stock/line' ? EngineResponse(200, saleLineBody()) : await super.read(path);
}

class StockLineFixture extends FixtureEngineApi implements StockLineApi {
  StockLineFixture() : super(const <String, EngineResponse>{});
  final List<(String, Map<String, Object?>)> sent = <(String, Map<String, Object?>)>[];
  final List<Map<String, Object?>> asked = <Map<String, Object?>>[];

  /// What nobody has said anything about for the job; emptied by a delivery that came.
  List<Object?> unsaid = <Object?>[
    <String, Object?>{...lineOf(2, 'Laminate 8 mm, light ash', 'm2', 33600, pack: _box), 'why': 'way', 'supplier': 'Midland Supplies', 'orderId': 41, 'number': 41, 'expectedOn': '2026-12-29', 'local': false},
    <String, Object?>{...lineOf(4, 'Aluminium trim, 2.7 m', 'length', 3000), 'why': 'way', 'supplier': 'Midland Supplies', 'orderId': 41, 'number': 41, 'expectedOn': '2026-12-29', 'local': false},
    <String, Object?>{...lineOf(5, 'Flooring adhesive, 5 litre', 'tub', 1000), 'why': 'order', 'supplier': 'Tides Flooring', 'orderId': null, 'number': null, 'expectedOn': null, 'local': true},
  ];

  @override
  Future<EngineResponse> read(String path) async => path.startsWith('/engine/stock/line?job=') ? EngineResponse(200, <String, Object?>{'status': 'ok', 'result': <String, Object?>{'measure': 'stock_line_said', 'unsaid': unsaid, 'jobs': <Object?>[], 'may': <String, Object?>{'receive': true, 'source': true}}}) : path == '/engine/stock/line' ? EngineResponse(200, stockLineBody) : await super.read(path);
  @override
  Future<EngineResponse> stockOrderPlan(Map<String, Object?> ask) async {
    asked.add(ask);
    return EngineResponse(200, planBody(ask));
  }

  @override
  Future<EngineResponse> propose(String capability, Map<String, Object?> payload, String transcript) async {
    sent.add((capability, payload));
    if (capability == 'job.complete' && payload['without'] == null && unsaid.isNotEmpty) return const EngineResponse(409, <String, Object?>{'error': 'material_open', 'message': 'Nobody has said that this got to the job.'});
    return const EngineResponse(200, <String, Object?>{'status': 'held', 'actionId': 9, 'message': 'Waiting for approval.'});
  }
}
