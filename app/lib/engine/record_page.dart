// The drill-down pages of the live app. RecordPage opens ONE record the engine can show (GET /engine/records/<kind>/<id>): an invoice, quotation, purchase order, goods receipt, supplier bill, expense, credit note, a customer or a supplier. It shows what the
// engine says and nothing else: the figures with where they came from, the lines, what it connects to (a tap opens that record), and what happened to it. ItemPage (item_page.dart) is the same for a stock item.
import 'package:flutter/material.dart';

import '../slice_model.dart';
import 'assistant_model.dart' show quantityFromMilli;
import 'engine_api.dart';

/// Wraps a list row so a tap opens the record behind it.
Widget openable(BuildContext context, EngineApi api, int id, Widget child, {String kind = 'document'}) {
  return InkWell(
    onTap: () => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => RecordPage(api: api, kind: kind, id: id))),
    child: child,
  );
}

class RecordPage extends StatefulWidget {
  final EngineApi api;
  final String kind;
  final int id;
  const RecordPage({super.key, required this.api, required this.kind, required this.id});

  @override
  State<RecordPage> createState() => _RecordPageState();
}

class _RecordPageState extends State<RecordPage> {
  SliceRecord? _record;
  bool _loading = true;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    SliceRecord? record;
    try {
      final response = await widget.api.record(widget.kind, widget.id);
      record = parseRecord(response.status, response.body);
    } catch (_) {
      record = null;
    }
    if (!mounted) return;
    setState(() {
      _record = record;
      _loading = false;
    });
  }

  String _currency(SliceRecord r) {
    for (final f in r.fields) {
      if (f.key == 'currency' && f.display.isNotEmpty) return f.display;
    }
    return 'ZAR';
  }

  String _cell(String key, Object? value, String currency) {
    if (value == null) return '';
    if (value is int && key.endsWith('Minor')) return randFromMinor(value, currency: currency);
    if (value is int && key.endsWith('Milli')) return quantityFromMilli(value);
    if (value is int && key.endsWith('Bp')) return '${(value / 100).toStringAsFixed(value % 100 == 0 ? 0 : 2)}%';
    if (value is bool) return value ? 'yes' : 'no';
    if (value is String || value is num) return value.toString();
    return '';
  }

  /// One line for a row of a collection: lines read as a document line; anything else reads as its own named figures.
  String _rowText(String collection, Map<String, Object?> row, String currency) {
    if (collection == 'lines') {
      final unit = row['unit'] is String ? ' ${row['unit']}' : '';
      return '${row['description'] ?? ''} · ${_cell('quantityMilli', row['quantityMilli'], currency)}$unit × ${_cell('unitPriceMinor', row['unitPriceMinor'], currency)}';
    }
    final parts = <String>[];
    for (final e in row.entries) {
      final text = _cell(e.key, e.value, currency);
      if (text.isNotEmpty && e.key != 'id') parts.add('${_label(e.key)} $text');
    }
    return parts.isEmpty ? '${row['id'] ?? ''}' : parts.join(' · ');
  }

  String _label(String key) {
    final b = StringBuffer();
    for (final c in key.replaceAll('Minor', '').replaceAll('Milli', '').split('')) {
      if (c.toUpperCase() == c && c.toLowerCase() != c) {
        b.write(' ');
        b.write(c.toLowerCase());
      } else {
        b.write(c);
      }
    }
    final s = b.toString();
    return s.isEmpty ? s : '${s[0].toUpperCase()}${s.substring(1)}';
  }

  SliceRef? _rowRef(Map<String, Object?> row) {
    final doc = row['documentId'];
    if (doc is int) return SliceRef(kind: 'document', id: doc);
    final mv = row['movementId'];
    if (mv is int) return SliceRef(kind: 'movement', id: mv);
    return null;
  }

  void _open(SliceRef ref) {
    Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => RecordPage(api: widget.api, kind: ref.kind, id: ref.id)));
  }

  Widget _heading(String text) => Padding(
        padding: const EdgeInsets.only(top: 20, bottom: 6),
        child: Text(text, style: const TextStyle(fontSize: 12, letterSpacing: 1.2, color: Color(0xFF8A8A90), fontWeight: FontWeight.w600)),
      );

  @override
  Widget build(BuildContext context) {
    final r = _record;
    final Widget body;
    if (_loading) {
      body = const Center(child: Text('Reading…'));
    } else if (r == null) {
      body = const Center(child: Padding(padding: EdgeInsets.all(24), child: Text('That record is not available.', key: Key('record-unavailable'))));
    } else {
      final currency = _currency(r);
      body = ListView(padding: const EdgeInsets.all(16), children: [
        Text(r.title, key: const Key('record-title'), style: const TextStyle(fontSize: 22, fontWeight: FontWeight.w600)),
        const SizedBox(height: 8),
        for (final f in r.fields)
          if (f.display.isNotEmpty && f.key != 'currency')
            Padding(
              padding: const EdgeInsets.symmetric(vertical: 3),
              child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                SizedBox(width: 130, child: Text(f.label, style: const TextStyle(color: Color(0xFF8A8A90)))),
                Expanded(child: Text(f.display, style: const TextStyle(fontWeight: FontWeight.w500))),
              ]),
            ),
        for (final e in r.collections.entries)
          if (e.value.isNotEmpty) ...[
            _heading(_label(e.key).toUpperCase()),
            for (final row in e.value)
              Builder(builder: (context) {
                final ref = _rowRef(row);
                final text = Padding(padding: const EdgeInsets.symmetric(vertical: 6), child: Text(_rowText(e.key, row, currency)));
                return ref == null ? text : InkWell(onTap: () => _open(ref), child: text);
              }),
          ],
        if (r.relations.isNotEmpty) ...[
          _heading('CONNECTED'),
          for (final rel in r.relations)
            ListTile(dense: true, contentPadding: EdgeInsets.zero, title: Text(rel.label), trailing: const Icon(Icons.chevron_right), onTap: () => _open(rel.ref)),
        ],
        if (r.history.isNotEmpty) ...[
          _heading('WHAT HAPPENED'),
          for (final h in r.history)
            Padding(
              padding: const EdgeInsets.symmetric(vertical: 4),
              child: Text('${h.type.replaceAll('_', ' ').replaceAll('.', ' ')} · ${h.at}${h.actor == null ? '' : ' · ${h.actor}'}${h.approvedBy == null ? '' : ' · approved by ${h.approvedBy}'}', style: const TextStyle(fontSize: 13, color: Color(0xFF5F5F66))),
            ),
        ],
      ]);
    }
    return Scaffold(appBar: AppBar(title: Text(r?.title ?? 'Record')), body: SafeArea(child: body));
  }
}
