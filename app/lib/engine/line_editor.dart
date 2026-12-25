// The line editor the quotation form (and later the invoice draft form) uses: rows of description, quantity, unit, unit price in rand and whether the line has VAT (15%). It only reads what was typed into
// the engine's own line shape ({description, quantityMilli, unit, unitPriceMinor, taxBp}); nothing is totalled here, the engine works the totals out and shows them on approval.
import 'package:flutter/material.dart';

import 'assistant_model.dart' show quantityFromMilli;
import 'engine_api.dart';
import 'money_input.dart';
import 'pack_units.dart';

/// A stock item a line can be for: choosing one ties the line to the stock (so a delivery can go into stock, stock can be issued against it, and the reorder counts what is on order).
class StockPick {
  final int id;
  final String name;
  final String unit;
  final List<PackSize> packs;
  const StockPick(this.id, this.name, this.unit, [this.packs = const <PackSize>[]]);
}

/// The active stock items, for the line pickers (GET /engine/items). An unreadable answer is an empty list: the lines then simply have no picker.
Future<List<StockPick>> loadStockPicks(EngineApi api) async {
  try {
    final r = await api.read('/engine/items');
    final b = r.body;
    if (r.status != 200 || b is! Map || b['status'] != 'ok' || b['result'] is! Map) return const <StockPick>[];
    final rows = (b['result'] as Map)['items'];
    if (rows is! List) return const <StockPick>[];
    final out = <StockPick>[];
    for (final x in rows) {
      if (x is Map && x['id'] is int && x['name'] is String && x['active'] != false) out.add(StockPick(x['id'] as int, x['name'] as String, x['unit'] is String ? x['unit'] as String : '', parsePacks(x['packs'])));
    }
    return out;
  } catch (_) {
    return const <StockPick>[];
  }
}

class _LineRow {
  int? itemId;
  PackSize? pack;
  final description = TextEditingController();
  final quantity = TextEditingController(text: '1');
  final unit = TextEditingController();
  final price = TextEditingController();
  bool vat = true;
  void dispose() {
    description.dispose();
    quantity.dispose();
    unit.dispose();
    price.dispose();
  }
}

class LineEditorController extends ChangeNotifier {
  final List<_LineRow> _rows = <_LineRow>[_LineRow()];
  int get count => _rows.length;

  List<StockPick> _items = const <StockPick>[];
  List<StockPick> get items => _items;
  void setItems(List<StockPick> items) {
    _items = items;
    notifyListeners();
  }

  /// Ties a line to a stock item (or clears it). The line takes the item's name and unit if they were left blank.
  void pickItem(int i, int? id) {
    final r = _rows[i];
    r.itemId = id;
    r.pack = null;
    if (id != null) {
      final it = _items.firstWhere((x) => x.id == id, orElse: () => const StockPick(0, '', ''));
      if (it.id != 0) {
        if (r.description.text.trim().isEmpty) r.description.text = it.name;
        if (r.unit.text.trim().isEmpty) r.unit.text = it.unit;
      }
    }
    notifyListeners();
  }

  /// The item each line names, for the lines that name one: [{lineNo, itemId}] (line numbers start at 1, as the engine's do).
  List<Map<String, Object?>> lineItems() => <Map<String, Object?>>[
        for (var i = 0; i < _rows.length; i++)
          if (_rows[i].itemId != null) <String, Object?>{'lineNo': i + 1, 'itemId': _rows[i].itemId},
      ];

  /// The packs the item of line [i] comes in (none when it is not a stock item or has no packs).
  List<PackSize> packsOf(int i) {
    final id = _rows[i].itemId;
    if (id == null) return const <PackSize>[];
    return _items.firstWhere((x) => x.id == id, orElse: () => const StockPick(0, '', '')).packs;
  }

  void choosePack(int i, PackSize? pack) {
    _rows[i].pack = pack;
    notifyListeners();
  }

  /// The item of line [i] (0-based), or null.
  int? itemOf(int i) => _rows[i].itemId;

  void add() {
    _rows.add(_LineRow());
    notifyListeners();
  }

  void remove(int i) {
    if (_rows.length <= 1) return;
    _rows.removeAt(i).dispose();
    notifyListeners();
  }

  void toggleVat(int i, bool v) {
    _rows[i].vat = v;
    notifyListeners();
  }

  /// The lines in the engine's shape, or null with [problem] saying which line is unclear. Nothing is guessed.
  List<Map<String, Object?>>? read(void Function(String problem) problem) {
    final out = <Map<String, Object?>>[];
    for (var i = 0; i < _rows.length; i++) {
      final r = _rows[i];
      final at = 'Line ${i + 1}';
      final what = r.description.text.trim();
      if (what.isEmpty) {
        problem('$at needs a description.');
        return null;
      }
      final q = r.pack == null ? quantityToMilli(r.quantity.text) : unitsMilliOf(r.quantity.text, r.pack);
      if (q == null) {
        problem('$at: type the quantity as a number, for example 2 or 2.5.');
        return null;
      }
      final p = randToMinor(r.price.text);
      if (p == null) {
        problem('$at: type the price in rand, for example 450.00.');
        return null;
      }
      final unit = r.unit.text.trim();
      out.add(<String, Object?>{'description': what, 'quantityMilli': q, 'unit': unit.isEmpty ? null : unit, 'unitPriceMinor': p, 'taxBp': r.vat ? 1500 : 0});
    }
    return out;
  }

  @override
  void dispose() {
    for (final r in _rows) {
      r.dispose();
    }
    super.dispose();
  }
}

class LineEditor extends StatelessWidget {
  final LineEditorController controller;
  final String keyPrefix;
  const LineEditor({super.key, required this.controller, required this.keyPrefix});

  @override
  Widget build(BuildContext context) {
    return ListenableBuilder(
      listenable: controller,
      builder: (context, _) => Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        for (var i = 0; i < controller.count; i++) _row(i),
        TextButton.icon(key: Key('$keyPrefix-add-line'), onPressed: controller.add, icon: const Icon(Icons.add), label: const Text('Add a line')),
      ]),
    );
  }

  Widget _row(int i) {
    final r = controller._rows[i];
    return Card(
      key: Key('$keyPrefix-line-$i'),
      child: Padding(
        padding: const EdgeInsets.all(8),
        child: Column(children: [
          if (controller.items.isNotEmpty)
            DropdownButtonFormField<int?>(
              isExpanded: true, key: ValueKey<String>('$keyPrefix-line-$i-item-${r.itemId}'),
              decoration: const InputDecoration(labelText: 'Stock item (optional)'),
              initialValue: r.itemId,
              items: [
                const DropdownMenuItem<int?>(value: null, child: Text('Not a stock item')),
                for (final it in controller.items) DropdownMenuItem<int?>(value: it.id, child: Text(it.name)),
              ],
              onChanged: (id) => controller.pickItem(i, id),
            ),
          Row(children: [
            Expanded(child: TextField(key: Key('$keyPrefix-line-$i-description'), controller: r.description, decoration: InputDecoration(labelText: 'Line ${i + 1}: what is it'))),
            if (controller.count > 1) IconButton(key: Key('$keyPrefix-line-$i-remove'), tooltip: 'Remove this line', icon: const Icon(Icons.close), onPressed: () => controller.remove(i)),
          ]),
          Row(children: [
            Expanded(child: TextField(key: Key('$keyPrefix-line-$i-quantity'), controller: r.quantity, keyboardType: const TextInputType.numberWithOptions(decimal: true), decoration: const InputDecoration(labelText: 'Quantity'))),
            const SizedBox(width: 8),
            Expanded(child: TextField(key: Key('$keyPrefix-line-$i-unit'), controller: r.unit, decoration: const InputDecoration(labelText: 'Unit (m², each)'))),
            const SizedBox(width: 8),
            Expanded(child: TextField(key: Key('$keyPrefix-line-$i-price'), controller: r.price, keyboardType: const TextInputType.numberWithOptions(decimal: true), decoration: const InputDecoration(labelText: 'Price (rand)'))),
          ]),
          if (controller.packsOf(i).isNotEmpty)
            Padding(
              padding: const EdgeInsets.only(top: 4),
              child: Row(children: [
                Expanded(
                  child: DropdownButtonFormField<PackSize?>(
                    isExpanded: true, key: ValueKey<String>('$keyPrefix-line-$i-pack-${r.pack?.name}'),
                    decoration: const InputDecoration(labelText: 'Quantity is in'),
                    initialValue: r.pack,
                    items: [
                      DropdownMenuItem<PackSize?>(value: null, child: Text(r.unit.text.trim().isEmpty ? 'Units' : r.unit.text.trim())),
                      for (final p in controller.packsOf(i)) DropdownMenuItem<PackSize?>(value: p, child: Text('${p.name} (${quantityFromMilli(p.unitsMilli)} ${r.unit.text.trim()})')),
                    ],
                    onChanged: (p) => controller.choosePack(i, p),
                  ),
                ),
                const SizedBox(width: 12),
                ListenableBuilder(listenable: r.quantity, builder: (_, __) => Text(packHint(r.quantity.text, r.pack, r.unit.text.trim()), key: Key('$keyPrefix-line-$i-pack-hint'))),
              ]),
            ),
          SwitchListTile(key: Key('$keyPrefix-line-$i-vat'), contentPadding: EdgeInsets.zero, dense: true, title: const Text('Add VAT (15%)'), value: r.vat, onChanged: (v) => controller.toggleVat(i, v)),
        ]),
      ),
    );
  }
}
