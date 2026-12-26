// A line that was just chosen and waits to hear how much. It asks, instead of putting down an amount nobody said; the measure of the room is offered when it is known already.
import 'package:flutter/material.dart';

import '../../core/office_theme.dart';
import '../../data/quote_draft.dart';
import '../../data/stock.dart' show qtyText;
import '../../engine/money_input.dart';
import '../../slice_model.dart' show randFromMinor;
import 'maker_words.dart';
import 'making.dart';

class MakerFresh extends StatefulWidget {
  const MakerFresh({super.key, required this.pending, required this.same, required this.onAdd, required this.onNotNow});
  final Pending pending;

  /// Something on the quote already, sold by the same measure.
  final DraftRow? same;
  final void Function(int milli, {int? priceMinor, String? unit}) onAdd;
  final VoidCallback onNotNow;

  @override
  State<MakerFresh> createState() => MakerFreshState();
}

class MakerFreshState extends State<MakerFresh> {
  final TextEditingController _much = TextEditingController(), _price = TextEditingController(), _unit = TextEditingController();
  final FocusNode _muchAt = FocusNode(), _priceAt = FocusNode();
  String? _missing;

  DraftProduct? get _p => widget.pending.product;

  @override
  void initState() {
    super.initState();
    if (_p == null) _much.text = '1';
    WidgetsBinding.instance.addPostFrameCallback((_) => show());
  }

  @override
  void dispose() {
    for (final c in <TextEditingController>[_much, _price, _unit]) {
      c.dispose();
    }
    _muchAt.dispose();
    _priceAt.dispose();
    super.dispose();
  }

  /// Brings the question into view with the keyboard under it.
  void show() {
    if (!mounted) return;
    (_p == null ? _priceAt : _muchAt).requestFocus();
    Scrollable.ensureVisible(context, duration: const Duration(milliseconds: 200), alignment: 0.1);
  }

  void _done([int? milli]) {
    final much = milli ?? quantityToMilli(_much.text), price = randToMinor(_price.text);
    if (much == null || much < 1) return setState(() => _missing = 'Type how much, for example 40.');
    if (_p == null && (price == null || price < 1)) return setState(() => _missing = 'Type what you charge for it, for example 450.');
    FocusManager.instance.primaryFocus?.unfocus();
    widget.onAdd(much, priceMinor: price != null && price > 0 ? price : null, unit: _unit.text.trim().isEmpty ? null : _unit.text.trim());
  }

  @override
  Widget build(BuildContext context) {
    final p = _p, unit = p == null || p.unit == 'each' ? '' : unitWord(p.unit), same = widget.same;
    InputDecoration box(String label, {String? hint}) => InputDecoration(labelText: label, hintText: hint, isDense: true, floatingLabelBehavior: FloatingLabelBehavior.always);
    const digits = TextInputType.numberWithOptions(decimal: true);
    final each = unit.isEmpty ? 'Price, rand' : 'Rand a ${many(unit, 1000)}';
    return Container(
      key: const Key('maker-fresh'),
      color: OfficeColors.paper,
      padding: const EdgeInsets.fromLTRB(20, 14, 20, 12),
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Text(widget.pending.name, style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w600, height: 1.3)),
        const SizedBox(height: 10),
        Row(crossAxisAlignment: CrossAxisAlignment.end, children: [
          Expanded(child: TextField(key: const Key('fresh-much'), controller: _much, focusNode: _muchAt, keyboardType: digits, style: const TextStyle(fontSize: 18), decoration: box(unit == 'm²' ? 'm² you measured' : unit.isEmpty ? 'How many' : 'How many ${many(unit, 2000)}'), onTap: () => _much.selection = TextSelection(baseOffset: 0, extentOffset: _much.text.length), onSubmitted: (_) => _done())),
          const SizedBox(width: 16),
          Expanded(child: TextField(key: const Key('fresh-price'), controller: _price, focusNode: _priceAt, keyboardType: digits, style: const TextStyle(fontSize: 18), decoration: box(each, hint: p?.unitPriceMinor == null ? null : (p!.unitPriceMinor! / 100).toStringAsFixed(2)), onSubmitted: (_) => _done())),
        ]),
        if (p == null) TextField(key: const Key('fresh-unit'), controller: _unit, maxLength: 20, decoration: box('Counted in (m², hours), if anything').copyWith(counterText: '')),
        if (_missing != null) Padding(padding: const EdgeInsets.only(top: 8), child: Text(_missing!, key: const Key('fresh-missing'), style: const TextStyle(fontSize: 14, color: OfficeColors.orb))),
        if (same != null)
          Padding(
            padding: const EdgeInsets.only(top: 8),
            child: Align(alignment: Alignment.centerLeft, child: ActionChip(key: const Key('fresh-same'), label: Text('${howMuch(same.askedMilli, same.unit)}, like the line above'), onPressed: () => _done(same.askedMilli))),
          ),
        const SizedBox(height: 8),
        Row(children: [
          TextButton(key: const Key('fresh-not-now'), onPressed: widget.onNotNow, child: const Text('Not now', style: TextStyle(color: OfficeColors.quiet))),
          const Spacer(),
          FilledButton(key: const Key('fresh-done'), style: FilledButton.styleFrom(backgroundColor: OfficeColors.ink, minimumSize: const Size(96, 48)), onPressed: _done, child: const Text('Done')),
        ]),
        if (p != null && p.costMinor != null) Padding(padding: const EdgeInsets.only(top: 4), child: Text('Costs ${randFromMinor(p.costMinor!)}${p.supplierName == null ? '' : ', ${p.supplierName}'}${p.goesWith.isEmpty ? '' : '. Brings ${p.goesWith.map((g) => g.toLowerCase()).join(', ')}'}', style: const TextStyle(fontSize: 14, color: OfficeColors.quiet))),
      ]),
    );
  }
}
