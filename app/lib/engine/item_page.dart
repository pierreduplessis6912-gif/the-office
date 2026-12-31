// One stock item, as the engine knows it: how much is where, what is promised, what is on order, and every movement of it in order (arrived on a goods receipt, moved to the van, issued to a job). It only READS (GET /engine/stock?itemId,
// /engine/stock/ledger?itemId, /engine/stock/reservations?itemId) and formats what comes back. A movement that came from a goods receipt opens that document.
import 'package:flutter/material.dart';

import '../core/page_scope.dart';
import '../core/plain_words.dart';
import '../core/records_changed.dart';
import '../core/ui/goes_with.dart';
import '../slice_model.dart' show randFromMinor;
import '../data/stock_line.dart' show StockLineApi;
import '../features/stock/item_line.dart';
import 'assistant_model.dart' show quantityFromMilli;
import 'engine_api.dart';
import 'item_edit_page.dart';
import 'record_page.dart';
import 'stock_forms.dart';

class ItemPage extends StatefulWidget {
  final EngineApi api;
  final int itemId;
  final String name;
  const ItemPage({super.key, required this.api, required this.itemId, required this.name});

  @override
  State<ItemPage> createState() => _ItemPageState();
}

class _ItemPageState extends State<ItemPage> with ReloadOnChange<ItemPage> {
  @override
  void reload() => _load();

  Map<String, Object?>? _item;
  List<Map<String, Object?>> _moves = <Map<String, Object?>>[];
  List<Map<String, Object?>> _held = <Map<String, Object?>>[];
  List<Map<String, Object?>> _places = <Map<String, Object?>>[];
  bool _loading = true;
  bool _failed = false;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Map<String, Object?>? _result(EngineResponse r) {
    final b = r.body;
    if (r.status != 200 || b is! Map || b['status'] != 'ok') return null;
    final res = b['result'];
    if (res is! Map) return null;
    return Map<String, Object?>.from(res);
  }

  List<Map<String, Object?>> _rows(Object? v) {
    final out = <Map<String, Object?>>[];
    if (v is List) {
      for (final x in v) {
        if (x is Map) out.add(Map<String, Object?>.from(x));
      }
    }
    return out;
  }

  Future<void> _load() async {
    Map<String, Object?>? item;
    var moves = <Map<String, Object?>>[];
    var held = <Map<String, Object?>>[];
    var places = <Map<String, Object?>>[];
    var failed = false;
    try {
      final stock = _result(await widget.api.read('/engine/stock?itemId=${widget.itemId}'));
      final ledger = _result(await widget.api.read('/engine/stock/ledger?itemId=${widget.itemId}'));
      final res = _result(await widget.api.read('/engine/stock/reservations?itemId=${widget.itemId}'));
      final rows = stock == null ? <Map<String, Object?>>[] : _rows(stock['stock']);
      item = rows.isEmpty ? null : rows.first;
      places = stock == null ? places : _rows(stock['locations']);
      moves = ledger == null ? moves : _rows(ledger['moves']);
      held = res == null ? held : _rows(res['reservations']);
      failed = stock == null || item == null;
    } catch (_) {
      failed = true;
    }
    if (!mounted) return;
    setState(() {
      _item = item;
      _moves = moves.reversed.toList();
      _held = held;
      _places = places;
      _failed = failed;
      _loading = false;
    });
  }

  List<StockSpot> _spots(Map<String, Object?> it) => [
        for (final l in _rows(it['locations']))
          if (l['locationId'] is int && l['quantityMilli'] is int) StockSpot(l['locationId'] as int, '${l['locationName'] ?? 'Location'}', l['quantityMilli'] as int),
      ];

  String _q(Object? v) => v is int ? quantityFromMilli(v) : '';
  String _m(Object? v) => v is int ? randFromMinor(v) : '';

  /// The stock card: what the item is, where it comes from and how it is packed, only the parts that have been filled in.
  List<Widget> _card(Map<String, Object?> it) {
    final c = it['card'] is Map ? Map<String, Object?>.from(it['card'] as Map) : <String, Object?>{};
    final unit = it['unit'] is String ? plain(' ${it['unit']}') : '';
    final packs = <String>[
      if (c['packs'] is List)
        for (final p in c['packs'] as List)
          if (p is Map && p['name'] is String && p['unitsMilli'] is int) '${p['name']} · ${_q(p['unitsMilli'])}$unit${p['barcode'] is String ? ' · ${p['barcode']}' : ''}',
    ];
    final lines = <MapEntry<String, String>>[
      if (c['description'] is String) MapEntry('Description', c['description'] as String),
      if (c['category'] is String) MapEntry('Category', c['category'] as String),
      if (c['brand'] is String) MapEntry('Brand', c['brand'] as String),
      if (c['barcode'] is String) MapEntry('Barcode', c['barcode'] as String),
      if (c['supplierCode'] is String) MapEntry('Supplier code', c['supplierCode'] as String),
      if (c['origin'] is String) MapEntry('From', c['origin'] as String),
    ];
    return [
      const SizedBox(height: 8),
      if (lines.isEmpty && packs.isEmpty) const Text('No details yet: add a description, barcode or pack sizes with Edit.', key: Key('item-no-card'), style: TextStyle(color: Color(0xFF6B625B))),
      for (final l in lines) _line(l.key, l.value),
      if (packs.isNotEmpty) _line('Pack sizes', packs.join('\n')),
    ];
  }

  Widget _heading(String text) => Padding(
        padding: const EdgeInsets.only(top: 20, bottom: 6),
        child: Text(text, style: const TextStyle(fontSize: 12, letterSpacing: 1.2, color: Color(0xFF6B625B), fontWeight: FontWeight.w600)),
      );

  String _kindWord(Object? kind, Object? reason) {
    switch (kind) {
      case 'receive':
        return 'Received';
      case 'issue':
        return reason == 'job' ? 'Issued to a job' : 'Issued';
      case 'transfer_in':
        return 'Moved in';
      case 'transfer_out':
        return 'Moved out';
      case 'adjust_in':
        return 'Adjusted up';
      case 'adjust_out':
        return 'Adjusted down';
      default:
        return kind is String ? kind.replaceAll('_', ' ') : 'Movement';
    }
  }

  @override
  Widget build(BuildContext context) {
    final it = _item;
    final unit = it == null || it['unit'] is! String ? '' : plain(' ${it['unit']}');
    final Widget body;
    if (_loading) {
      body = const Center(child: Text('Reading…'));
    } else if (_failed || it == null) {
      body = const Center(child: Padding(padding: EdgeInsets.all(24), child: Text('That item could not be read.', key: Key('item-unavailable'))));
    } else {
      body = ListView(padding: const EdgeInsets.fromLTRB(20, 12, 20, 88), children: [
        Text(widget.name, key: const Key('item-title'), style: const TextStyle(fontSize: 22, fontWeight: FontWeight.w600)),
        if (it['sku'] is String) Text(it['sku'] as String, style: const TextStyle(color: Color(0xFF6B625B))),
        ..._card(it),
        const SizedBox(height: 12),
        _line('On hand', '${_q(it['quantityMilli'])}$unit'),
        if (it['reservedMilli'] is int && (it['reservedMilli'] as int) > 0) _line('Promised to jobs', '${_q(it['reservedMilli'])}$unit'),
        if (it['availableMilli'] is int) _line('Free to use', '${_q(it['availableMilli'])}$unit'),
        if (it['valueMinor'] is int) _line('Value', _m(it['valueMinor'])),
        if (it['averageCostMinor'] is int) _line('Average cost', '${_m(it['averageCostMinor'])} each'),
        if (it['reorderLevelMilli'] is int) _line('Reorder level', '${_q(it['reorderLevelMilli'])}$unit'),
        if (it['belowReorder'] == true) const Padding(padding: EdgeInsets.only(top: 6), child: Text('Below reorder level', style: TextStyle(color: Color(0xFF8A4B08), fontWeight: FontWeight.w600))),
        const SizedBox(height: 8),
        Wrap(spacing: 8, runSpacing: 8, children: [
          OutlinedButton.icon(key: const Key('item-issue'), onPressed: () => showIssueDialog(context, widget.api, itemId: widget.itemId, itemName: widget.name, unit: (it['unit'] as String?) ?? '', spots: _spots(it)), icon: const Icon(Icons.output_outlined), label: const Text('Issue')),
          OutlinedButton.icon(key: const Key('item-move'), onPressed: () => showMoveDialog(context, widget.api, itemId: widget.itemId, itemName: widget.name, unit: (it['unit'] as String?) ?? '', spots: _spots(it), places: [for (final p in _places) if (p['id'] is int) StockSpot(p['id'] as int, '${p['name'] ?? 'Location'}', 0)]), icon: const Icon(Icons.swap_horiz), label: const Text('Move')),
          OutlinedButton.icon(key: const Key('item-edit'), onPressed: () => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => ItemEditPage(api: widget.api, itemId: widget.itemId, item: it))), icon: const Icon(Icons.edit_outlined), label: const Text('Edit')),
          OutlinedButton.icon(key: const Key('item-writedown'), onPressed: () => showWriteDownDialog(context, widget.api, itemId: widget.itemId, itemName: widget.name), icon: const Icon(Icons.trending_down), label: const Text('Write down')),
        ]),
        if (widget.api is StockLineApi) ItemLine(api: widget.api, itemId: widget.itemId, unit: (it['unit'] as String?) ?? ''),
        GoesWith(api: widget.api, itemId: widget.itemId, name: widget.name, unit: (it['unit'] as String?) ?? ''),
        _heading('WHERE IT IS'),
        for (final l in _rows(it['locations'])) _line('${l['locationName'] ?? 'Location'}', '${_q(l['quantityMilli'])}$unit'),
        if (_held.isNotEmpty) ...[
          _heading('PROMISED'),
          for (final h in _held)
            Padding(
              padding: const EdgeInsets.symmetric(vertical: 4),
              child: Text('${_q(h['remainingMilli'])}$unit for ${h['forRef'] ?? 'a document'} · held ${h['reservedOn'] ?? ''}${h['note'] is String ? ' · ${h['note']}' : ''}'),
            ),
        ],
        _heading('EVERY MOVEMENT'),
        if (_moves.isEmpty) const Text('Nothing has moved yet.'),
        for (final mv in _moves) _move(mv, unit),
      ]);
    }
    return PageTag.record('item', widget.itemId, label: widget.name, child: Scaffold(appBar: AppBar(), body: SafeArea(child: body)));
  }

  Widget _line(String label, String value) => Padding(
        padding: const EdgeInsets.symmetric(vertical: 3),
        child: Row(children: [
          SizedBox(width: 140, child: Text(label, style: const TextStyle(color: Color(0xFF6B625B)))),
          Expanded(child: Text(value, style: const TextStyle(fontWeight: FontWeight.w500))),
        ]),
      );

  Widget _move(Map<String, Object?> mv, String unit) {
    final sign = mv['direction'] == 'out' ? '−' : '+';
    final job = mv['jobRef'] is String ? ' · for ${mv['jobRef']}' : '';
    final doc = mv['sourceDocumentId'];
    final text = Padding(
      padding: const EdgeInsets.symmetric(vertical: 6),
      child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Expanded(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text('${_kindWord(mv['kind'], mv['reason'])}$job', style: const TextStyle(fontWeight: FontWeight.w500)),
            Text(plain('${mv['occurredOn'] ?? ''} · ${mv['locationName'] ?? ''}${doc is int ? ' · from a goods receipt (tap to open)' : ''}'), style: const TextStyle(fontSize: 12, color: Color(0xFF6B625B))),
          ]),
        ),
        Column(crossAxisAlignment: CrossAxisAlignment.end, children: [
          Text('$sign${_q(mv['quantityMilli'])}$unit'),
          if (mv['valueMinor'] is int) Text(_m(mv['valueMinor']), style: const TextStyle(fontSize: 12, color: Color(0xFF6B625B))),
        ]),
      ]),
    );
    return doc is int ? openable(context, widget.api, doc, text) : text;
  }
}
