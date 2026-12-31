// One stock item: how much is held and where, what is promised, its reorder level, what it is worth when the person may see money, and every movement of it, newest first, in plain words. Engine figures only.
import 'package:flutter/material.dart';

import '../page_scope.dart';
import '../records_changed.dart';
import '../../data/stock.dart';
import '../../slice_model.dart' show randFromMinor;
import '../office_theme.dart';
import '../plain_words.dart';
import 'crumb.dart';
import 'drill_sheet.dart';
import 'orb_view.dart';

class StockItemPage extends StatefulWidget {
  const StockItemPage({super.key, required this.api, required this.item});
  final StockApi api;
  final StockItem item;

  @override
  State<StockItemPage> createState() => _StockItemPageState();
}

class _StockItemPageState extends State<StockItemPage> with ReloadOnChange<StockItemPage> {
  @override
  void reload() => _load();

  StockHistory? _history;
  bool _loading = true;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    StockHistory? h;
    try {
      final r = await widget.api.stockLedger(widget.item.id);
      h = parseLedger(r.status, r.body);
    } catch (_) {
      h = null;
    }
    if (!mounted) return;
    setState(() {
      _history = h;
      _loading = false;
    });
  }

  Widget _line(String label, String value) => Padding(
        padding: const EdgeInsets.symmetric(vertical: 4),
        child: Row(mainAxisAlignment: MainAxisAlignment.spaceBetween, children: [
          Text(label, style: const TextStyle(fontSize: 14, color: OfficeColors.quiet)),
          Flexible(child: Text(value, textAlign: TextAlign.right, style: const TextStyle(fontSize: 14, color: OfficeColors.ink))),
        ]),
      );

  String _qty(int milli) => plain('${qtyText(milli)}${widget.item.unit.isEmpty ? '' : ' ${widget.item.unit}'}');

  @override
  Widget build(BuildContext context) {
    final i = widget.item, h = _history;
    return PageTag.record('item', widget.item.id, label: widget.item.name, child: Scaffold(
      backgroundColor: OfficeColors.daylight,
      body: SafeArea(
        child: ListView(padding: const EdgeInsets.fromLTRB(20, 12, 20, 88), children: [
          Crumb(path: <String>['Today', 'Stock', i.name], onBack: (_) => Navigator.of(context).maybePop()),
          const SizedBox(height: 18),
          DrillStory(plain(i.below ? '${i.name} is low: ${i.held}.' : '${i.name}: ${i.held}.')),
          _line('Available now', _qty(i.availableMilli)),
          if (i.reorderLevelMilli != null) _line('Reorder at', _qty(i.reorderLevelMilli!)),
          if (i.reorderQtyMilli != null) _line('Usual reorder', _qty(i.reorderQtyMilli!)),
          if (i.averageCostMinor != null) _line('Average cost', randFromMinor(i.averageCostMinor!)),
          if (i.valueMinor != null) _line('Worth at cost', randFromMinor(i.valueMinor!)),
          if (i.sku.isNotEmpty) _line('Code', i.sku),
          if (i.places.isNotEmpty) ...[
            const Padding(padding: EdgeInsets.only(top: 18, bottom: 2), child: Text('WHERE IT IS', style: TextStyle(fontSize: 12, letterSpacing: 1.2, color: OfficeColors.quiet, fontWeight: FontWeight.w600))),
            for (final p in i.places) _line(p.name, _qty(p.quantityMilli)),
          ],
          const Padding(padding: EdgeInsets.only(top: 18, bottom: 2), child: Text('WHAT HAPPENED TO IT', style: TextStyle(fontSize: 12, letterSpacing: 1.2, color: OfficeColors.quiet, fontWeight: FontWeight.w600))),
          if (_loading)
            const Padding(padding: EdgeInsets.only(top: 24), child: Center(child: OrbView(size: 70)))
          else if (h == null)
            const Padding(padding: EdgeInsets.only(top: 8), child: Text('I could not load its history just now.', key: Key('stock-history-failed'), style: TextStyle(fontSize: 14, color: OfficeColors.quiet)))
          else if (h.moves.isEmpty)
            const Padding(padding: EdgeInsets.only(top: 8), child: Text('Nothing has moved yet.', style: TextStyle(fontSize: 14, color: OfficeColors.quiet)))
          else ...[
            for (final m in h.moves)
              Container(
                padding: const EdgeInsets.symmetric(vertical: 9),
                decoration: const BoxDecoration(border: Border(bottom: BorderSide(color: OfficeColors.line, width: 0.8))),
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text(m.story, key: Key('stock-move-${m.id}'), style: const TextStyle(fontSize: 15, color: OfficeColors.ink)),
                  Text(m.on, style: const TextStyle(fontSize: 12, color: OfficeColors.quiet)),
                ]),
              ),
            if (h.truncated) const Padding(padding: EdgeInsets.only(top: 8), child: Text('Only the latest 200 movements are shown.', style: TextStyle(fontSize: 12, color: OfficeColors.quiet))),
          ],
        ]),
      ),
    ));
  }
}
