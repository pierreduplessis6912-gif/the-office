// Change an item's stock card: its name, description, category, brand, barcode, the supplier's code, where it comes from, pack sizes and reorder levels. Starts from what the engine holds and proposes (item.revise) only what the person changed.
// Nothing changes until the proposal is approved.
import 'package:flutter/material.dart';

import '../slice_model.dart' show parseProposal;
import 'assistant_model.dart' show quantityFromMilli;
import 'engine_api.dart';
import 'item_card_fields.dart';
import 'money_input.dart';

class ItemEditPage extends StatefulWidget {
  final EngineApi api;
  final int itemId;
  final Map<String, Object?> item;
  const ItemEditPage({super.key, required this.api, required this.itemId, required this.item});

  @override
  State<ItemEditPage> createState() => _ItemEditPageState();
}

class _ItemEditPageState extends State<ItemEditPage> {
  final _card = CardFields();
  final _name = TextEditingController();
  final _level = TextEditingController();
  final _reorder = TextEditingController();
  bool _sending = false;
  bool _sent = false;
  String? _problem;

  @override
  void initState() {
    super.initState();
    final it = widget.item;
    _card.fill(it['card']);
    _name.text = it['name'] is String ? it['name'] as String : '';
    _level.text = it['reorderLevelMilli'] is int ? quantityFromMilli(it['reorderLevelMilli'] as int) : '';
    _reorder.text = it['reorderQtyMilli'] is int ? quantityFromMilli(it['reorderQtyMilli'] as int) : '';
  }

  @override
  void dispose() {
    _card.dispose();
    _name.dispose();
    _level.dispose();
    _reorder.dispose();
    super.dispose();
  }

  Future<void> _send() async {
    final it = widget.item;
    final payload = <String, Object?>{'itemId': widget.itemId};
    final name = _name.text.trim();
    if (name.isEmpty) return setState(() => _problem = 'An item needs a name.');
    if (name != it['name']) payload['name'] = name;
    if (_level.text.trim().isNotEmpty) {
      final m = quantityToMilli(_level.text);
      if (m == null) return setState(() => _problem = 'Type the reorder level as a number, for example 50.');
      if (m != it['reorderLevelMilli']) payload['reorderLevelMilli'] = m;
    }
    if (_reorder.text.trim().isNotEmpty) {
      final m = quantityToMilli(_reorder.text);
      if (m == null || m < 1) return setState(() => _problem = 'Type how much to reorder as a number above zero, for example 100.');
      if (m != it['reorderQtyMilli']) payload['reorderQtyMilli'] = m;
    }
    final card = _card.payload(revise: true);
    if (card == null) return setState(() => _problem = _card.problem);
    payload.addAll(card);
    if (payload.length == 1) return setState(() => _problem = 'Nothing has changed.');
    setState(() {
      _sending = true;
      _problem = null;
    });
    String? problem;
    var held = false;
    try {
      final r = await widget.api.propose('item.revise', payload, 'Changed from the item page');
      final p = parseProposal(r.status, r.body);
      held = p.held;
      if (!held) problem = p.message ?? 'That could not be sent. Try again.';
    } catch (_) {
      problem = 'That could not be sent. Try again.';
    }
    if (!mounted) return;
    setState(() {
      _sending = false;
      _sent = held;
      _problem = problem;
    });
  }

  @override
  Widget build(BuildContext context) {
    final unit = widget.item['unit'] is String ? widget.item['unit'] as String : '';
    return Scaffold(
      appBar: AppBar(title: const Text('Edit item')),
      body: SafeArea(
        child: _sent
            ? ListView(padding: const EdgeInsets.all(16), children: [
                const Text('Sent for approval', key: Key('item-edit-sent'), style: TextStyle(fontSize: 18, fontWeight: FontWeight.w600)),
                const Padding(padding: EdgeInsets.symmetric(vertical: 8), child: Text('It is waiting under To approve. The item changes once you approve it.')),
              ])
            : ListView(padding: const EdgeInsets.all(16), children: [
                TextField(key: const Key('item-edit-name'), controller: _name, decoration: const InputDecoration(labelText: 'Name')),
                ..._card.build(refresh: () => setState(() {}), unit: unit, keyPrefix: 'item-edit'),
                const SizedBox(height: 8),
                TextField(key: const Key('item-edit-level'), controller: _level, keyboardType: const TextInputType.numberWithOptions(decimal: true), decoration: const InputDecoration(labelText: 'Reorder when it falls to')),
                TextField(key: const Key('item-edit-reorder'), controller: _reorder, keyboardType: const TextInputType.numberWithOptions(decimal: true), decoration: const InputDecoration(labelText: 'Reorder this much')),
                if (_problem != null) Padding(padding: const EdgeInsets.only(top: 8), child: Text(_problem!, key: const Key('item-edit-problem'), style: const TextStyle(color: Color(0xFFB3261E)))),
                const SizedBox(height: 12),
                FilledButton(key: const Key('item-edit-send'), onPressed: _sending ? null : _send, child: Text(_sending ? 'Sending…' : 'Send for approval')),
              ]),
      ),
    );
  }
}
