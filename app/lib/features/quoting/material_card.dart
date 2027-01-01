// The material step after a yes: one line for each thing the quote needs, where it comes from and what it costs, and the orders that were made. A line is tapped to change it. The figures are the engine's (material_choice.dart).
import 'package:flutter/material.dart';

import '../../core/office_theme.dart';
import '../../core/ui/order_or_local.dart';
import '../../core/plain_words.dart';
import '../../data/material.dart' show MadeOrder, Need;
import '../../data/stock_line.dart' show amountInFull;
import '../../slice_model.dart' show randFromMinor;
import 'material_choice.dart';

const TextStyle _quiet = TextStyle(fontSize: 14, color: OfficeColors.quiet, height: 1.35);
final ButtonStyle _left = TextButton.styleFrom(padding: const EdgeInsets.only(right: 14));

String _number(int milli) {
  final s = (milli / 1000).toStringAsFixed(2);
  return s.contains('.') ? s.replaceFirst(RegExp(r'\.?0+$'), '') : s;
}

String _many(int n, String name) {
  final low = name.toLowerCase();
  return n == 1 ? '1 $low' : '$n ${RegExp(r'(s|x|ch|sh)$').hasMatch(low) ? '${low}es' : '${low}s'}';
}

/// "17 boxes", or "3 tub" as the unit is written.
/// A unit that is a word is written as one: 3 tubs, but 47.5 m².
String _units(int milli, String unit) => milli % 1000 == 0 && unit != 'each' && RegExp(r'^[A-Za-z]{3,}$').hasMatch(unit) ? _many(milli ~/ 1000, unit) : plain('${_number(milli)} $unit');

String howMuch(Need n) => n.packCount != null ? _many(n.packCount!, n.packName!) : _units(n.quantityMilli ?? 0, n.buyUnit ?? '');

/// Where one thing comes from, in a sentence.
String needWords(Need n) {
  if (n.off) return 'Left out';
  if (n.local && n.lack != null) return '${amountInFull(n.lack!.milli, n.lack!.unit, n.lack!.pack)} to get locally${n.comingMilli > 0 ? '. It is still on order too' : ''}';
  final stock = n.keepMilli > 0 ? '${_units(n.keepMilli, n.unit)} from your stock' : null;
  if (n.asks == 'who') return <String>[if (stock != null) stock, 'Who supplies it?'].join('. ');
  if (n.asks == 'price') return <String>[if (stock != null) stock, 'No supplier has a price for it, so order it by hand'].join('. ');
  final parts = <String>[if (stock != null) stock, if (n.supplier != null) '${howMuch(n)} from ${n.supplier}'];
  if (parts.isNotEmpty) return parts.join(', ');
  return n.comingMilli > 0 ? (n.doneMilli > 0 ? 'Some is here, the rest is ordered' : 'Ordered') : 'Here, kept for this job';
}

class MaterialSteps extends StatefulWidget {
  const MaterialSteps({super.key, required this.choice, required this.now, required this.paid, required this.busy, required this.onOrder, required this.onLook, required this.onSend, required this.onLocal, this.onGot, this.onList});
  final MaterialChoice choice;

  /// It is the step the red button is about.
  final bool now;

  /// The deposit is in, or none was asked for.
  final bool paid, busy;
  final VoidCallback onOrder;
  final ValueChanged<MadeOrder> onLook, onSend;

  /// Get it from a shop close by, or not after all.
  final void Function(Need need, bool on) onLocal;

  /// Somebody has it; null while no job is planned to put it on.
  final ValueChanged<Need>? onGot;

  /// Sends the shopping list.
  final VoidCallback? onList;

  @override
  State<MaterialSteps> createState() => _MaterialStepsState();
}

class _MaterialStepsState extends State<MaterialSteps> {
  int? _open;

  @override
  Widget build(BuildContext context) {
    final c = widget.choice, m = c.now;
    if (m == null) return Row(children: [const Expanded(child: Text('That could not be worked out just now.', style: _quiet)), TextButton(key: const Key('yes-material-again'), onPressed: c.read, child: const Text('Try again'))]);
    final waiting = c.waiting, orders = m.orders;
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      for (final n in m.rows) n.asks == 'who' && n == m.rows.firstWhere((r) => r.asks == 'who') ? KeyedSubtree(key: c.question, child: _row(n)) : _row(n),
      if (c.shopping.isNotEmpty) ...[
        Padding(padding: const EdgeInsets.only(top: 6, bottom: 2), child: OutlinedButton.icon(key: const Key('yes-shopping'), onPressed: widget.busy ? null : widget.onList, icon: const Icon(Icons.shopping_basket_outlined, size: 18), label: const Text('Send the shopping list'))),
        if (widget.onGot == null) const Text('Once the job is planned, you can say here that you got it.', style: _quiet),
      ],
      for (final o in m.made) _made(o),
      if (c.skipped) Row(children: [const Expanded(child: Text('Nothing is ordered from here.', style: _quiet)), TextButton(key: const Key('yes-material-after-all'), onPressed: () => c.skip(false), child: const Text('Order it'))]),
      if (waiting && orders > 0) ...[
        const SizedBox(height: 8),
        if (m.vat == null) ...[
          Text('Does VAT still come on top of these prices?', key: m.rows.any((r) => r.asks == 'who') ? null : c.question, style: _quiet),
          Wrap(spacing: 8, children: [for (final v in [true, false]) ChoiceChip(key: Key('yes-vat-${v ? 'on' : 'off'}'), label: Text(v ? 'Yes, add it' : 'No'), selected: false, onSelected: (_) => c.setVat(v))]),
        ] else
          Row(children: [
            Expanded(child: Text('${randFromMinor(m.netMinor + m.taxMinor)}${m.vat! ? ' with VAT' : ', no VAT added'}${orders > 1 ? ', $orders orders' : ''}', key: const Key('yes-material-total'), style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w600))),
            TextButton(key: const Key('yes-material-vat'), onPressed: () => c.setVat(!m.vat!), child: Text(m.vat! ? 'No VAT' : 'Add VAT')),
          ]),
      ],
      if (waiting && !widget.paid) const Padding(padding: EdgeInsets.only(top: 6), child: Text('It waits until the deposit is paid.', key: Key('yes-material-waits'), style: _quiet)),
      if (waiting)
        Wrap(spacing: 4, children: [
          if (!widget.now) TextButton(key: const Key('yes-material-now'), style: _left, onPressed: widget.busy || c.working || c.missing != null ? null : widget.onOrder, child: Text(c.missing ?? (orders == 0 ? 'Keep it now' : 'Order it now'))),
          TextButton(key: const Key('yes-material-skip'), style: _left, onPressed: () => c.skip(true), child: const Text('Nothing to order')),
        ]),
    ]);
  }

  Widget _row(Need n) {
    final c = widget.choice, open = _open == n.itemId, asks = n.asks == 'who' && !n.off, change = !c.skipped && (n.netMinor != null || n.off || asks || n.keepMilli > 0);
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      Semantics(
        button: change,
        child: InkWell(
          key: Key('yes-need-${n.itemId}'),
          onTap: change ? () => setState(() => _open = open ? null : n.itemId) : null,
          child: Padding(
            padding: const EdgeInsets.symmetric(vertical: 8),
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Expanded(child: Text(plain(n.name), style: TextStyle(fontSize: 16, color: n.off ? OfficeColors.quiet : null))),
                if (n.netMinor != null && !n.off) Padding(padding: const EdgeInsets.only(left: 10), child: Text(randFromMinor(n.netMinor!), style: const TextStyle(fontSize: 16))),
                if (change) Icon(open ? Icons.expand_less : Icons.expand_more, size: 20, color: OfficeColors.quiet),
              ]),
              Text(needWords(n), key: Key('yes-need-words-${n.itemId}'), style: asks ? _quiet.copyWith(color: OfficeColors.care) : _quiet),
              if (n.alike case (final who, final what, final percent) when !n.off) Text('$who has the same sort for $percent% less: $what. Ask the customer before you change it.', key: Key('yes-alike-${n.itemId}'), style: _quiet),
            ]),
          ),
        ),
      ),
      if (n.lack != null && !n.off)
        Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          OrderOrLocal(id: '${n.itemId}', local: n.local, busy: widget.busy || c.working, orders: n.supplier == null ? 'It goes on an order.' : 'From ${n.supplier}.', onPick: (v) => widget.onLocal(n, v)),
          if (n.local && widget.onGot != null) TextButton(key: Key('yes-got-${n.itemId}'), style: _left, onPressed: widget.busy ? null : () => widget.onGot!(n), child: const Text('Got it')),
        ]),
      if ((open || asks) && !n.off && n.from.length > 1)
        Wrap(spacing: 8, runSpacing: 4, children: [for (final f in n.from) ChoiceChip(key: Key('yes-from-${n.itemId}-${f.id}'), label: Text('${f.name}, ${randFromMinor(f.netMinor)}'), selected: f.id == n.supplierId, onSelected: (_) => c.from(n.itemId, f.id))]),
      if (open)
        Wrap(alignment: WrapAlignment.spaceBetween, crossAxisAlignment: WrapCrossAlignment.center, children: [
          if (n.quantityMilli != null && !n.off)
            Row(mainAxisSize: MainAxisSize.min, children: [
              IconButton(key: Key('yes-need-less-${n.itemId}'), tooltip: 'Less', onPressed: () => c.amount(n, -1), icon: const Icon(Icons.remove, color: OfficeColors.act)),
              Text(howMuch(n), key: Key('yes-need-amount-${n.itemId}'), style: const TextStyle(fontSize: 16)),
              IconButton(key: Key('yes-need-more-${n.itemId}'), tooltip: 'More', onPressed: () => c.amount(n, 1), icon: const Icon(Icons.add, color: OfficeColors.act)),
            ]),
          TextButton(key: Key('yes-need-off-${n.itemId}'), onPressed: () => c.leaveOut(n.itemId, !n.off), child: Text(n.off ? 'Put it back' : 'Leave it out')),
        ]),
    ]);
  }

  Widget _made(MadeOrder o) {
    final came = switch (o.status) { 'received' => 'all of it came', 'part_received' => 'some of it came', 'closed' => 'closed', _ => o.sent ? 'sent' : 'not sent yet' };
    return Padding(
      padding: const EdgeInsets.only(top: 8),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text('Order${o.number == null ? '' : ' #${o.number}'} to ${o.supplier}, ${randFromMinor(o.grossMinor)}', style: const TextStyle(fontSize: 16)),
        Text('${came[0].toUpperCase()}${came.substring(1)}', key: Key('yes-order-${o.id}'), style: _quiet),
        Wrap(spacing: 4, children: [
          TextButton(key: Key('yes-order-look-${o.id}'), style: _left, onPressed: () => widget.onLook(o), child: const Text('Look at it')),
          if (o.status == 'open') TextButton(key: Key('yes-order-send-${o.id}'), style: _left, onPressed: () => widget.onSend(o), child: Text(o.sent ? 'Send it again' : 'Send it')),
        ]),
      ]),
    );
  }
}
