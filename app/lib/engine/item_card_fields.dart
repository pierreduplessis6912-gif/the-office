// The "stock card" part of an item that the new-item form and the edit page share: description, category, brand, barcode, the supplier's own code, where it comes from, and the pack sizes it is bought or sold in (a box of 2.6 m²).
// It only collects what was typed and shapes it into the engine's fields; the engine validates, refuses a barcode already on another item, and nothing changes until the proposal is approved.
import 'package:flutter/material.dart';

import 'assistant_model.dart' show quantityFromMilli;
import 'engine_api.dart';
import 'money_input.dart';

class _PackRow {
  final name = TextEditingController();
  final units = TextEditingController();
  final barcode = TextEditingController();
  void dispose() {
    name.dispose();
    units.dispose();
    barcode.dispose();
  }
}

class CardFields {
  static const textKeys = <String, String>{
    'description': 'Description',
    'category': 'Category (for example Flooring)',
    'brand': 'Brand',
    'barcode': 'Barcode',
    'supplierCode': "Supplier's own code",
    'origin': 'Where it comes from (country)',
  };
  final Map<String, TextEditingController> _text = {for (final k in textKeys.keys) k: TextEditingController()};
  final List<_PackRow> _packs = <_PackRow>[];
  Map<String, Object?> _before = const <String, Object?>{};
  String? problem;

  /// Starts from what the engine already holds for the item (the `card` of its stock row), so an edit can send only what changed.
  void fill(Object? card) {
    final c = card is Map ? Map<String, Object?>.from(card) : <String, Object?>{};
    _before = c;
    for (final k in textKeys.keys) {
      _text[k]!.text = c[k] is String ? c[k] as String : '';
    }
    for (final p in _packs) {
      p.dispose();
    }
    _packs.clear();
    if (c['packs'] is List) {
      for (final x in c['packs'] as List) {
        if (x is Map && x['name'] is String && x['unitsMilli'] is int) {
          final row = _PackRow();
          row.name.text = x['name'] as String;
          row.units.text = quantityFromMilli(x['unitsMilli'] as int);
          row.barcode.text = x['barcode'] is String ? x['barcode'] as String : '';
          _packs.add(row);
        }
      }
    }
  }

  void dispose() {
    for (final c in _text.values) {
      c.dispose();
    }
    for (final p in _packs) {
      p.dispose();
    }
  }

  List<Map<String, Object?>>? _packList() {
    final out = <Map<String, Object?>>[];
    for (final p in _packs) {
      final name = p.name.text.trim();
      final unitsText = p.units.text.trim();
      if (name.isEmpty && unitsText.isEmpty && p.barcode.text.trim().isEmpty) continue;
      final units = quantityToMilli(unitsText);
      if (name.isEmpty || units == null || units < 1) {
        problem = 'Each pack needs a name (Box) and how many it holds, as a number above zero.';
        return null;
      }
      final b = p.barcode.text.trim();
      out.add(<String, Object?>{'name': name, 'unitsMilli': units, if (b.isNotEmpty) 'barcode': b});
    }
    return out;
  }

  /// The engine fields to send. For a NEW item (revise false) only what was typed. For an edit, only what differs from [fill]: a field that was emptied is sent as null, and the pack list is sent whole when it changed. Null means a pack was typed wrongly ([problem] says how).
  Map<String, Object?>? payload({required bool revise}) {
    problem = null;
    final out = <String, Object?>{};
    for (final k in textKeys.keys) {
      final now = _text[k]!.text.trim();
      final was = _before[k] is String ? _before[k] as String : '';
      if (revise) {
        if (now != was) out[k] = now.isEmpty ? null : now;
      } else if (now.isNotEmpty) {
        out[k] = now;
      }
    }
    final packs = _packList();
    if (packs == null) return null;
    final wasPacks = _before['packs'] is List ? (_before['packs'] as List).whereType<Map>().map((m) => '${m['name']}|${m['unitsMilli']}|${m['barcode'] ?? ''}').join(';') : '';
    final nowPacks = packs.map((m) => '${m['name']}|${m['unitsMilli']}|${m['barcode'] ?? ''}').join(';');
    if (revise ? nowPacks != wasPacks : packs.isNotEmpty) out['packs'] = packs;
    return out;
  }

  /// The fields, ready to put in a list. [refresh] rebuilds the page when a pack row is added or removed.
  List<Widget> build({required VoidCallback refresh, required String unit, String keyPrefix = 'card'}) {
    return [
      for (final e in textKeys.entries)
        TextField(key: Key('$keyPrefix-${e.key}'), controller: _text[e.key], maxLines: e.key == 'description' ? 2 : 1, decoration: InputDecoration(labelText: e.value)),
      const Padding(padding: EdgeInsets.only(top: 16, bottom: 4), child: Text('PACK SIZES', style: TextStyle(fontSize: 12, letterSpacing: 1.2, color: Color(0xFF8A8A90), fontWeight: FontWeight.w600))),
      if (_packs.isEmpty) const Text('For example a Box that holds 2.6 m², or a Pallet that holds 78 m².', style: TextStyle(color: Color(0xFF8A8A90))),
      for (var i = 0; i < _packs.length; i++)
        Padding(
          padding: const EdgeInsets.only(top: 6),
          child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Expanded(flex: 3, child: TextField(key: Key('$keyPrefix-pack-$i-name'), controller: _packs[i].name, decoration: const InputDecoration(labelText: 'Pack (Box)'))),
            const SizedBox(width: 8),
            Expanded(flex: 3, child: TextField(key: Key('$keyPrefix-pack-$i-units'), controller: _packs[i].units, keyboardType: const TextInputType.numberWithOptions(decimal: true), decoration: InputDecoration(labelText: 'Holds${unit.isEmpty ? '' : ' ($unit)'}'))),
            const SizedBox(width: 8),
            Expanded(flex: 3, child: TextField(key: Key('$keyPrefix-pack-$i-barcode'), controller: _packs[i].barcode, decoration: const InputDecoration(labelText: 'Barcode'))),
            IconButton(
              key: Key('$keyPrefix-pack-$i-remove'),
              icon: const Icon(Icons.close),
              onPressed: () {
                _packs.removeAt(i).dispose();
                refresh();
              },
            ),
          ]),
        ),
      if (_packs.length < 6)
        Align(
          alignment: Alignment.centerLeft,
          child: TextButton.icon(
            key: Key('$keyPrefix-add-pack'),
            onPressed: () {
              _packs.add(_PackRow());
              refresh();
            },
            icon: const Icon(Icons.add),
            label: const Text('Add a pack size'),
          ),
        ),
    ];
  }
}
