// A supplier's price list on its way in (docs/decisions/price-list-load.md): what the engine found in the file, what the person said about it, and how each line stands beside the books. The app decides nothing about a line: it shows
// what the engine made of it and sends back the engine's own lines.
import '../engine/engine_api.dart';

abstract class PriceListApi {
  /// POST /engine/price-lists/read: the lines and price columns of a file. The file is not kept.
  Future<EngineResponse> readPriceList(List<int> bytes, String filename);

  /// POST /engine/price-lists/check: the lines beside the books. Nothing is recorded.
  Future<EngineResponse> checkPriceList(Map<String, Object?> list);
}

Map<String, Object?> _map(Object? v) => v is Map ? v.cast<String, Object?>() : const <String, Object?>{};
List<Object?> _list(Object? v) => v is List ? v : const <Object?>[];
int? _int(Object? v) => v is int ? v : null;
double? _num(Object? v) => v is num ? v.toDouble() : null;
String? _text(Object? v) => v is String && v.trim().isNotEmpty ? v : null;

class ListLine {
  const ListLine({required this.name, required this.code, required this.unit, required this.packMicro, required this.packOf, required this.prices});
  final String name;
  final String? code, unit, packOf;
  final int? packMicro;
  final Map<String, int> prices;
}

class PriceColumn {
  const PriceColumn(this.name, this.kind, this.count);
  final String name;

  /// cost, retail, or null when the list does not say.
  final String? kind;
  final int count;
}

class ReadList {
  const ReadList({required this.lines, required this.columns, required this.unit, required this.date, required this.vat, required this.truncated, required this.problem});
  final List<ListLine> lines;
  final List<PriceColumn> columns;
  final String? unit, date, vat, problem;
  final bool truncated;

  int get withoutUnit => lines.where((l) => l.unit == null).length;
}

ReadList? parseReadList(int status, Object? body) {
  final m = _map(_map(body)['result']);
  if (status != 200 || m['lines'] is! List) return null;
  return ReadList(
    lines: <ListLine>[
      for (final l in _list(m['lines']).map(_map))
        if (_text(l['name']) != null)
          ListLine(name: _text(l['name'])!, code: _text(l['code']), unit: _text(l['unit']), packMicro: _int(l['packMicro']), packOf: _text(l['packOf']), prices: <String, int>{for (final e in _map(l['prices']).entries) if (e.value is int) e.key: e.value! as int}),
    ],
    columns: <PriceColumn>[for (final p in _list(m['priceNames']).map(_map)) if (_text(p['name']) != null) PriceColumn(_text(p['name'])!, _text(p['is']), _int(p['count']) ?? 0)],
    unit: _text(m['unit']),
    date: _text(m['date']),
    vat: _text(m['vat']),
    truncated: m['truncated'] == true,
    problem: _text(m['problem']),
  );
}

/// What the person says about the list. Null is not said yet; nothing goes further until it is.
class ListAnswers {
  final Set<String> paid = <String>{};
  String? suggested, unit;
  bool? vatIncluded;

  /// Lines a person said are a product they already have.
  final Map<int, int> isItem = <int, int>{};

  void start(ReadList list) {
    paid
      ..clear()
      ..addAll(list.columns.where((c) => c.kind == 'cost').map((c) => c.name));
    suggested = list.columns.where((c) => c.kind == 'retail').map((c) => c.name).firstOrNull;
    vatIncluded = list.vat == null ? null : list.vat == 'included';
    unit = null;
    isItem.clear();
  }

  int? costOf(ListLine l) => paid.map((p) => l.prices[p]).whereType<int>().firstOrNull;

  /// The first thing still to be said, or null.
  String? missing(ReadList list) {
    if (paid.isEmpty) return 'Choose the price you pay.';
    if (vatIncluded == null) return 'Say whether VAT is in these prices.';
    if (list.withoutUnit > 0 && unit == null) return 'Say what the prices are for.';
    return null;
  }

  Map<String, Object?> ask(int supplierId, ReadList list) => <String, Object?>{
        'supplierId': supplierId,
        'vatIncluded': vatIncluded,
        'unit': unit ?? list.unit ?? 'each',
        'lines': <Object?>[
          for (final (i, l) in list.lines.indexed)
            <String, Object?>{
              'name': l.name,
              if (isItem[i] != null) 'itemId': isItem[i],
              if (l.code != null) 'code': l.code,
              if (l.unit != null) 'unit': l.unit,
              if (l.packMicro != null) 'packMicro': l.packMicro,
              if (l.packOf != null) 'packOf': l.packOf,
              if (costOf(l) != null) 'costMinor': costOf(l),
              if (suggested != null && l.prices[suggested] != null) 'retailMinor': l.prices[suggested],
            },
        ],
      };
}

class CheckedLine {
  const CheckedLine({required this.n, required this.name, required this.status, required this.line, required this.itemName, required this.oldCostMinor, required this.changePercent, required this.bigJump, required this.maybe, required this.why});
  final int n;
  final String name, status;

  /// The engine's own line, sent back as it came.
  final Map<String, Object?>? line;
  final String? itemName, why;
  final int? oldCostMinor;
  final double? changePercent;
  final bool bigJump;

  /// The products it could be.
  final List<(int, String)> maybe;

  int get costMinor => _int(line?['costMinor']) ?? 0;
  String get per => _text(line?['pricedPer']) ?? _text(line?['unit']) ?? 'each';
}

class CheckedList {
  const CheckedList(this.lines, this.costAboveRetail);
  final List<CheckedLine> lines;
  final int costAboveRetail;

  List<CheckedLine> of(String status) => lines.where((l) => l.status == status).toList();
}

CheckedList? parseCheckedList(int status, Object? body) {
  final m = _map(_map(body)['result']);
  if (status != 200 || m['lines'] is! List) return null;
  return CheckedList(<CheckedLine>[
    for (final l in _list(m['lines']).map(_map))
      if (_int(l['n']) != null)
        CheckedLine(n: _int(l['n'])!, name: _text(l['name']) ?? '', status: _text(l['status']) ?? 'problem', line: l['line'] is Map ? _map(l['line']) : null, itemName: _text(l['itemName']), oldCostMinor: _int(l['oldCostMinor']), changePercent: _num(l['changePercent']), bigJump: l['bigJump'] == true,
            maybe: <(int, String)>[for (final s in _list(l['suggestions']).map(_map)) if (_int(s['itemId']) != null) (_int(s['itemId'])!, _text(s['name']) ?? '')], why: _text(l['why'])),
  ], _int(_map(m['summary'])['costAboveRetail']) ?? 0);
}
