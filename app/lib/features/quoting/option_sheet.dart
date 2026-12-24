// The sheet for making a what-if option: first which product on the quotation to swap out, then which product to try instead. It only chooses; the engine checks the rest (same unit, active, not already tried).
import 'package:flutter/material.dart';

import '../../data/quote_compare.dart';
import '../../data/stock.dart' show StockItem;
import 'compare_parts.dart' show compareInk, compareSoft;

class OptionSwap {
  final int fromItemId;
  final int toItemId;
  const OptionSwap(this.fromItemId, this.toItemId);
}

class OptionSheet extends StatefulWidget {
  final List<CompareLine> lines;
  final List<StockItem> items;
  const OptionSheet({required this.lines, required this.items});

  @override
  State<OptionSheet> createState() => OptionSheetState();
}

class OptionSheetState extends State<OptionSheet> {
  int? _from;
  String _search = '';

  @override
  void initState() {
    super.initState();
    final ids = widget.lines.map((l) => l.itemId).toSet();
    if (ids.length == 1) _from = ids.first;
  }

  @override
  Widget build(BuildContext context) {
    final seen = <int>{};
    final swappable = widget.lines.where((l) => seen.add(l.itemId!)).toList();
    final q = _search.trim().toLowerCase();
    final candidates = widget.items.where((i) => i.id != _from && (q.isEmpty || i.name.toLowerCase().contains(q) || i.sku.toLowerCase().contains(q))).toList();
    return Padding(
      padding: EdgeInsets.only(bottom: MediaQuery.of(context).viewInsets.bottom),
      child: SafeArea(
        child: ConstrainedBox(
          constraints: BoxConstraints(maxHeight: MediaQuery.of(context).size.height * 0.8),
          child: ListView(padding: const EdgeInsets.fromLTRB(16, 16, 16, 88), shrinkWrap: true, children: [
            const Text('Try a different product', style: TextStyle(fontSize: 18, fontWeight: FontWeight.w700, color: compareInk)),
            const SizedBox(height: 10),
            const Text('Swap out', style: TextStyle(fontSize: 12, fontWeight: FontWeight.w600, color: compareSoft)),
            if (swappable.isEmpty) const Padding(padding: EdgeInsets.symmetric(vertical: 8), child: Text('No line on this quotation is for a stock product, so there is nothing to swap.', key: Key('compare-sheet-empty'), style: TextStyle(color: compareSoft))),
            Wrap(spacing: 8, runSpacing: 8, children: [
              for (final l in swappable)
                ChoiceChip(key: Key('compare-from-${l.itemId}'), label: Text(l.description), selected: _from == l.itemId, onSelected: (_) => setState(() => _from = l.itemId)),
            ]),
            if (_from != null) ...[
              const SizedBox(height: 14),
              const Text('Use instead', style: TextStyle(fontSize: 12, fontWeight: FontWeight.w600, color: compareSoft)),
              TextField(key: const Key('compare-search'), decoration: const InputDecoration(hintText: 'Search products'), onChanged: (v) => setState(() => _search = v)),
              if (candidates.isEmpty) const Padding(padding: EdgeInsets.symmetric(vertical: 8), child: Text('No other products found.', style: TextStyle(color: compareSoft))),
              for (final i in candidates)
                ListTile(
                  key: Key('compare-to-${i.id}'),
                  contentPadding: EdgeInsets.zero,
                  title: Text(i.name, style: const TextStyle(fontWeight: FontWeight.w600, color: compareInk)),
                  subtitle: Text(i.unit.isEmpty ? i.sku : '${i.sku.isEmpty ? '' : '${i.sku} \u00B7 '}per ${i.unit}', style: const TextStyle(color: compareSoft)),
                  onTap: () => Navigator.of(context).pop(OptionSwap(_from!, i.id)),
                ),
            ],
          ]),
        ),
      ),
    );
  }
}
