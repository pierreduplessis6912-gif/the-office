// One product on the line of stock (docs/decisions/stock-line.md): how much of it stands where, and for whom, with a way to order more. Read from the same place as the Stock page, so the two never disagree.
import 'package:flutter/material.dart';

import '../../core/office_theme.dart';
import '../../core/records_changed.dart';
import '../../core/ui/stock_track.dart';
import '../../data/stock_line.dart';
import '../../engine/engine_api.dart';
import '../../engine/job_page.dart' show openJob;
import '../../engine/record_page.dart' show RecordPage;
import 'order_page.dart';

class ItemLine extends StatefulWidget {
  const ItemLine({super.key, required this.api, required this.itemId, required this.unit});
  final EngineApi api;
  final int itemId;
  final String unit;

  @override
  State<ItemLine> createState() => _ItemLineState();
}

class _ItemLineState extends State<ItemLine> with ReloadOnChange<ItemLine> {
  StockLine? _l;

  @override
  void initState() {
    super.initState();
    _read();
  }

  @override
  void reload() => _read();

  Future<void> _read() async {
    StockLine? l;
    try {
      final r = await widget.api.read('/engine/stock/line');
      l = parseStockLine(r.status, r.body);
    } catch (_) {}
    if (mounted && l != null) setState(() => _l = l);
  }

  Widget _row(String who, String where, LineOf l, VoidCallback? onTap) => InkWell(
        onTap: onTap,
        child: Padding(
          padding: const EdgeInsets.symmetric(vertical: 8),
          child: Row(children: [
            Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [Text(who), Text(where, style: const TextStyle(fontSize: 14, color: OfficeColors.quiet))])),
            const SizedBox(width: 12),
            Text(l.words),
          ]),
        ),
      );

  @override
  Widget build(BuildContext context) {
    final l = _l;
    if (l == null) return const SizedBox.shrink();
    final id = widget.itemId, rows = <Widget>[], sums = <Stage, int>{for (final s in Stage.values) s: 0};
    Pack? pack;
    void add(LineOf x, Stage s) {
      sums[s] = sums[s]! + x.milli;
      pack ??= x.pack;
    }

    for (final j in l.jobs) {
      for (final x in j.lines.where((x) => x.itemId == id && x.stage != Stage.way)) {
        add(x, x.stage);
        rows.add(_row(j.customer, stageWords[x.stage]!, x, j.jobId == null ? null : () => openJob(context, widget.api, j.jobId!)));
      }
    }
    for (final o in l.way) {
      for (final x in o.lines.where((x) => x.itemId == id)) {
        add(x, Stage.way);
        rows.add(_row(x.forWho ?? 'Your shelf', 'On the way from ${o.supplier}${o.number == null ? '' : ', order ${o.number}'}', x, () => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => RecordPage(api: widget.api, kind: 'document', id: o.id)))));
      }
    }
    final short = l.shelf.where((s) => s.itemId == id).firstOrNull;
    if (short != null) sums[Stage.order] = sums[Stage.order]! + short.milli;
    String words(int milli) => milli == 0 ? '0' : amountWords(milli, '', null);
    return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      if (rows.isNotEmpty || short != null) ...[
        StockTrack(at: <Stage, String>{for (final s in Stage.values) s: words(sums[s]!)}),
        ...rows,
      ],
      if (l.mayOrder)
        Padding(
          padding: const EdgeInsets.only(top: 8),
          child: OutlinedButton.icon(key: const Key('item-order'), onPressed: () => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => OrderPage(api: widget.api, quoteIds: const <int>[], shelf: <({int itemId, int milli})>[(itemId: id, milli: short?.milli ?? pack?.holdsMilli ?? 1000)]))), icon: const Icon(Icons.add_shopping_cart, size: 18), label: const Text('Order more')),
        ),
    ]);
  }
}
