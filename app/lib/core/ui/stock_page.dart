// The stock room: every item with what is on hand, what is promised and whether it is low, as the engine reports it. Tapping an item opens where it is and every movement of it. The page shows engine figures and works out nothing; it only changes stock by asking for a count elsewhere (the Count page).
import 'package:flutter/material.dart';

import '../page_scope.dart';
import '../records_changed.dart';
import '../../data/stock.dart';
import '../office_theme.dart';
import '../plain_words.dart';
import 'crumb.dart';
import 'drill_sheet.dart';
import 'orb_view.dart';
import 'stock_item_page.dart';

class StockPage extends StatefulWidget {
  const StockPage({super.key, required this.api, this.embedded = false, this.onCount, this.itemPage});
  final StockApi api;

  /// True when shown inside another page (the gallery): no crumb, no page chrome.
  final bool embedded;

  /// The page of one item, when the app has one that can also change it; otherwise the reading page.
  final Widget Function(StockItem item)? itemPage;

  /// Opens the daily count, when the app has one.
  final VoidCallback? onCount;

  @override
  State<StockPage> createState() => _StockPageState();
}

class _StockPageState extends State<StockPage> with ReloadOnChange<StockPage> {
  @override
  void reload() => _load();

  StockView? _view;
  bool _loading = true, _lowOnly = false;
  String _find = '';

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    StockView? v;
    try {
      final r = await widget.api.stockItems();
      v = parseStock(r.status, r.body);
    } catch (_) {
      v = null;
    }
    if (!mounted) return;
    setState(() {
      _view = v;
      _loading = false;
    });
  }

  void _open(StockItem i) => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => widget.itemPage?.call(i) ?? StockItemPage(api: widget.api, item: i)));

  Widget _row(StockItem i) => InkWell(
        key: Key('stock-item-${i.id}'),
        onTap: () => _open(i),
        child: Container(
          padding: const EdgeInsets.symmetric(vertical: 12),
          decoration: const BoxDecoration(border: Border(bottom: BorderSide(color: OfficeColors.line, width: 0.8))),
          child: Row(children: [
            Expanded(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(i.name, style: const TextStyle(fontSize: 16, color: OfficeColors.ink)),
                Padding(padding: const EdgeInsets.only(top: 2), child: Text(plain(i.held), style: const TextStyle(fontSize: 13, color: OfficeColors.quiet))),
              ]),
            ),
            if (i.below) const Text('Low', key: Key('stock-low'), style: TextStyle(fontSize: 13, color: OfficeColors.care, fontWeight: FontWeight.w600)),
          ]),
        ),
      );

  @override
  Widget build(BuildContext context) {
    final v = _view;
    final shown = (v?.items ?? const <StockItem>[]).where((i) => (!_lowOnly || i.below) && (_find.isEmpty || i.name.toLowerCase().contains(_find.toLowerCase()) || i.sku.toLowerCase() == _find.toLowerCase())).toList();
    final body = <Widget>[
      if (!widget.embedded) ...[
        Crumb(path: const <String>['Today', 'Stock'], onBack: (_) => Navigator.of(context).maybePop()),
        const SizedBox(height: 18),
      ],
      if (_loading)
        const Padding(padding: EdgeInsets.only(top: 40), child: Center(child: OrbView(size: 90)))
      else if (v == null)
        const DrillStory('I could not load the stock just now. Nothing has changed.')
      else ...[
        DrillStory(stockStory(v)),
        if (v.items.length > 6) Padding(padding: const EdgeInsets.only(bottom: 6), child: TextField(key: const Key('stock-find'), onChanged: (t) => setState(() => _find = t.trim()), decoration: const InputDecoration(hintText: 'Find an item', isDense: true))),
        Wrap(spacing: 8, children: [
          FilterChip(key: const Key('stock-low-only'), label: const Text('Low only'), selected: _lowOnly, onSelected: (s) => setState(() => _lowOnly = s)),
        ]),
        if (shown.isEmpty) const Padding(padding: EdgeInsets.only(top: 16), child: Text('Nothing matches.', style: TextStyle(fontSize: 14, color: OfficeColors.quiet))),
        for (final i in shown) _row(i),
        if (widget.onCount != null) DrillAction("Count today's items", onTap: widget.onCount!),
      ],
    ];
    if (widget.embedded) return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: body);
    return PageTag.room('items', label: 'the stock', child: Scaffold(backgroundColor: OfficeColors.daylight, body: SafeArea(child: ListView(padding: const EdgeInsets.fromLTRB(20, 12, 20, 24), children: body))));
  }
}
