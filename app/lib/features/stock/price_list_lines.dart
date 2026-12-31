// The lines of a price list beside the books: the ones to answer first, then what is new, what changed, what stayed and what cannot be used, with the reason. Any line can be left out.
import 'package:flutter/material.dart';

import '../../core/office_theme.dart';
import '../../core/unit_words.dart';
import '../../data/price_list.dart';
import '../../slice_model.dart' show randFromMinor;

const int _first = 8;

class PriceListLines extends StatefulWidget {
  const PriceListLines({super.key, required this.checked, required this.off, required this.fresh, required this.onToggle, required this.onAll, required this.onNew, required this.onIs});
  final CheckedList checked;
  final Set<int> off, fresh;
  final ValueChanged<CheckedLine> onToggle, onNew;
  final void Function(List<CheckedLine> lines, bool on) onAll;
  final void Function(CheckedLine line, int itemId)? onIs;

  @override
  State<PriceListLines> createState() => _PriceListLinesState();
}

class _PriceListLinesState extends State<PriceListLines> {
  final Set<String> _whole = <String>{};
  static const TextStyle _quiet = TextStyle(fontSize: 14, color: OfficeColors.quiet, height: 1.35);

  Widget _heading(String words, {Widget? beside}) => Padding(
        padding: const EdgeInsets.only(top: 22, bottom: 2),
        child: Row(children: [Expanded(child: Text(words, style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w700))), if (beside != null) beside]),
      );

  String _price(CheckedLine l) => '${randFromMinor(l.costMinor)}${l.per == 'each' ? '' : ' a ${unitWord(l.per).toLowerCase()}'}';

  /// "was R170.00, up 8.8%".
  String _change(CheckedLine l) {
    final old = l.oldCostMinor, p = l.changePercent;
    if (old == null) return 'First price from this supplier';
    return 'Was ${randFromMinor(old)}${p == null || p == 0 ? '' : ', ${p > 0 ? 'up' : 'down'} ${p.abs().toStringAsFixed(1)}%'}';
  }

  List<Widget> _some(String group, List<CheckedLine> lines, Widget Function(CheckedLine) row) => <Widget>[
        for (final l in _whole.contains(group) ? lines : lines.take(_first)) row(l),
        if (lines.length > _first && !_whole.contains(group)) TextButton(key: Key('list-all-$group'), onPressed: () => setState(() => _whole.add(group)), child: Text('Show all ${lines.length}')),
      ];

  Widget _tick(CheckedLine l, String below, {bool warn = false}) => CheckboxListTile(
        key: Key('list-line-${l.n}'),
        contentPadding: EdgeInsets.zero,
        controlAffinity: ListTileControlAffinity.leading,
        value: !widget.off.contains(l.n),
        onChanged: (_) => widget.onToggle(l),
        title: Text(l.itemName ?? l.name),
        subtitle: Text(below, style: warn ? _quiet.copyWith(color: OfficeColors.care) : _quiet),
        secondary: Text(_price(l), style: const TextStyle(fontWeight: FontWeight.w600)),
      );

  Widget _ask(CheckedLine l) {
    final fresh = widget.fresh.contains(l.n);
    return Padding(
      key: Key('list-ask-${l.n}'),
      padding: const EdgeInsets.symmetric(vertical: 8),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text('${l.name}, ${_price(l)}', style: const TextStyle(fontWeight: FontWeight.w600)),
        const Text('Is it one of these?', style: _quiet),
        Wrap(spacing: 8, children: [
          for (final (id, name) in l.maybe) ActionChip(key: Key('list-is-${l.n}-$id'), label: Text(name), onPressed: widget.onIs == null ? null : () => widget.onIs!(l, id)),
          ChoiceChip(key: Key('list-new-${l.n}'), label: const Text('No, it is new'), selected: fresh, onSelected: (_) => widget.onNew(l)),
        ]),
      ]),
    );
  }

  @override
  Widget build(BuildContext context) {
    final c = widget.checked, asks = c.of('similar'), fresh = c.of('new'), known = c.of('known'), same = c.of('same'), bad = c.of('problem');
    final open = asks.where((l) => !widget.fresh.contains(l.n)).length;
    final all = fresh.every((l) => !widget.off.contains(l.n));
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      if (c.costAboveRetail > 0)
        Padding(
          padding: const EdgeInsets.only(top: 16),
          child: Text('On ${c.costAboveRetail} ${c.costAboveRetail == 1 ? 'line' : 'lines'} you would pay more than the price they suggest you sell at. Check above that the right price is chosen.', key: const Key('list-upside-down'), style: const TextStyle(color: OfficeColors.care)),
        ),
      if (asks.isNotEmpty) ...[
        _heading('Do you already have these?'),
        if (open > 0) Text('$open still to answer. What is not answered is left out.', style: _quiet),
        ..._some('asks', asks, _ask),
      ],
      if (fresh.isNotEmpty) ...[
        _heading('${fresh.length} new ${fresh.length == 1 ? 'product' : 'products'}', beside: TextButton(key: const Key('list-new-all'), onPressed: () => widget.onAll(fresh, !all), child: Text(all ? 'Leave all out' : 'Add all'))),
        const Text('They are added to your products, so you can quote them.', style: _quiet),
        ..._some('new', fresh, (l) {
          final pack = l.line?['pack'];
          return _tick(l, pack is Map && pack['factorMicro'] is int ? '${(pack['factorMicro'] as int) / 1000000} ${unitWord('${l.line?['unit']}')} in a ${'${pack['name']}'.toLowerCase()}' : 'New');
        }),
      ],
      if (known.isNotEmpty) ...[
        _heading('${known.length} you have, with a new price'),
        ..._some('known', known, (l) => _tick(l, _change(l), warn: l.bigJump)),
      ],
      if (same.isNotEmpty) Padding(padding: const EdgeInsets.only(top: 16), child: Text('${same.length} you have, at the same price as before.', style: _quiet)),
      if (bad.isNotEmpty) ...[
        _heading('${bad.length} left out'),
        ..._some('problem', bad, (l) => Padding(padding: const EdgeInsets.symmetric(vertical: 3), child: Text('${l.name}: ${l.why ?? 'cannot be used'}', style: _quiet))),
      ],
    ]);
  }
}
