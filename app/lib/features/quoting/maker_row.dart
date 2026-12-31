// One line of a quote being made: what it is, what must be bought, what it sells at and what it keeps. Tapped, it opens in place: how much, a price of one's own, whole boxes, or away with it.
import 'dart:async';

import 'package:flutter/material.dart';

import '../../core/office_theme.dart';
import '../../core/plain_words.dart';
import '../../data/quote_draft.dart';
import '../../data/stock.dart' show qtyText;
import '../../engine/money_input.dart';
import '../../slice_model.dart' show randFromMinor;
import 'maker_words.dart';

const Color _good = Color(0xFF2F6B46);

class MakerRow extends StatelessWidget {
  const MakerRow({super.key, required this.row, required this.open, required this.forCustomer, required this.costShown, required this.onTap, required this.unitPriceMinor, required this.netMinor, required this.marginPercent, this.tools, this.below, this.onKeeps, this.turning = false});
  final DraftRow row;
  final bool open, forCustomer, costShown;
  final VoidCallback? onTap;

  /// As the wheel stands now.
  final int? unitPriceMinor;
  final int netMinor;
  final double? marginPercent;
  final Widget? tools;

  /// Turns the wheel for this line alone; and it is being turned.
  final VoidCallback? onKeeps;
  final bool turning;

  /// Under the line without opening it: which product was meant, or another one beside it.
  final Widget? below;

  @override
  Widget build(BuildContext context) {
    const quiet = TextStyle(fontSize: 14, color: OfficeColors.quiet, height: 1.35), strong = TextStyle(fontSize: 16, fontWeight: FontWeight.w600, color: OfficeColors.ink, height: 1.3);
    final priced = unitPriceMinor != null, m = marginPercent;
    final kept = !costShown || forCustomer ? '' : !row.costed ? 'no cost' : priced ? percentWords(m) : '';
    return Container(
      key: Key('maker-row-${row.key}'),
      decoration: BoxDecoration(color: open || turning ? OfficeColors.paper : null, border: const Border(bottom: BorderSide(color: OfficeColors.line))),
      padding: EdgeInsets.fromLTRB(row.of == null || forCustomer ? 20 : 36, 0, 20, 0),
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Semantics(
          button: onTap != null,
          expanded: onTap == null ? null : open,
          child: InkWell(
            onTap: onTap,
            child: Padding(
              padding: const EdgeInsets.symmetric(vertical: 11),
              child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Expanded(child: Text(plain(row.description), style: strong)),
                  const SizedBox(width: 12),
                  Text(priced ? randFromMinor(netMinor) : '', style: strong),
                ]),
                Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Expanded(child: Text(priced ? '${howMuch(row.quantityMilli, row.unit)} at ${randFromMinor(unitPriceMinor!)}' : '${howMuch(row.quantityMilli, row.unit)}, no price yet', style: priced ? quiet : quiet.copyWith(color: OfficeColors.care))),
                  if (kept.isNotEmpty)
                    if (onKeeps == null || !row.costed || m == null)
                      Text(kept, style: quiet.copyWith(color: !row.costed || m == null ? OfficeColors.quiet : m < 0 ? OfficeColors.care : _good))
                    else
                      Semantics(
                        button: true,
                        label: '$kept. Change the margin of ${plain(row.description)}',
                        excludeSemantics: true,
                        child: InkWell(
                          key: Key('maker-keeps-${row.key}'),
                          onTap: () {
                            onKeeps!();
                            // the wheel opens under the lines: the one it is about stays in view above it
                            Timer(const Duration(milliseconds: 260), () {
                              if (context.mounted) Scrollable.ensureVisible(context, duration: const Duration(milliseconds: 200), alignmentPolicy: ScrollPositionAlignmentPolicy.keepVisibleAtEnd);
                            });
                          },
                          child: Padding(
                            padding: const EdgeInsets.only(left: 24, bottom: 8),
                            child: Text(kept, style: quiet.copyWith(color: turning || m < 0 ? OfficeColors.care : _good, fontWeight: turning ? FontWeight.w600 : null, decoration: TextDecoration.underline, decorationStyle: TextDecorationStyle.dotted)),
                          ),
                        ),
                      ),
                ]),
                if (!forCustomer && cutWords(row).isNotEmpty) Text(cutWords(row), style: quiet),
                if (costShown && !forCustomer && row.itemId != null) Text(costWords(row, randFromMinor), style: quiet),
              ]),
            ),
          ),
        ),
        if (below != null) below!,
        if (open && tools != null) Padding(padding: const EdgeInsets.only(bottom: 14), child: tools),
      ]),
    );
  }
}

/// What can be changed about a line. What was typed is sent on after a short breath; the figures come back from the engine.
class MakerTools extends StatefulWidget {
  const MakerTools({super.key, required this.row, required this.unitPriceMinor, required this.onQuantity, required this.onPrice, required this.onRemove, required this.onDone, this.onWhole, this.onUnit, this.onGoesWith, this.onMargin});
  final DraftRow row;
  final int? unitPriceMinor;
  final ValueChanged<int> onQuantity;
  final ValueChanged<int> onPrice;
  final VoidCallback onRemove, onDone;

  /// Whole boxes or rolls, for a product that comes in them.
  final ValueChanged<bool>? onWhole;

  /// What it is counted in, for a line in the person's own words.
  final ValueChanged<String>? onUnit;

  /// Say once what this product always needs with it.
  final VoidCallback? onGoesWith;

  /// Opens the wheel for this line, where what it costs is known.
  final VoidCallback? onMargin;

  @override
  State<MakerTools> createState() => _MakerToolsState();
}

class _MakerToolsState extends State<MakerTools> {
  late int _milli = _asked;
  late final TextEditingController _quantity = TextEditingController(text: qtyText(_asked)), _price = TextEditingController(text: _rand), _unit = TextEditingController(text: widget.row.unit ?? '');
  final FocusNode _quantityAt = FocusNode(), _priceAt = FocusNode();

  /// A product is measured before wastage; what goes with it is counted as it is bought.
  int get _asked => widget.row.of == null ? widget.row.askedMilli : widget.row.quantityMilli;
  String get _rand => widget.unitPriceMinor == null ? '' : (widget.unitPriceMinor! / 100).toStringAsFixed(2);

  /// What was opened is brought into view, all of it, above the foot of the page.
  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted) Scrollable.ensureVisible(context, duration: const Duration(milliseconds: 200), alignmentPolicy: ScrollPositionAlignmentPolicy.keepVisibleAtEnd);
    });
  }

  @override
  void didUpdateWidget(MakerTools old) {
    super.didUpdateWidget(old);
    if (!_quantityAt.hasFocus && _asked != _milli) _quantity.text = qtyText(_milli = _asked);
    if (!_priceAt.hasFocus && _price.text != _rand) _price.text = _rand;
  }

  @override
  void dispose() {
    for (final c in <TextEditingController>[_quantity, _price, _unit]) {
      c.dispose();
    }
    _quantityAt.dispose();
    _priceAt.dispose();
    super.dispose();
  }

  void _set(int milli) {
    if (milli < 1) return;
    _milli = milli;
    widget.onQuantity(milli);
  }

  void _by(int step) {
    final next = _milli + step;
    if (next < 1) return;
    _quantity.text = qtyText(next);
    _set(next);
  }

  @override
  Widget build(BuildContext context) {
    final r = widget.row, unit = r.unit == null ? '' : unitWord(r.unit!);
    InputDecoration box(String label) => InputDecoration(labelText: label, isDense: true);
    const digits = TextInputType.numberWithOptions(decimal: true);
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      Row(crossAxisAlignment: CrossAxisAlignment.end, children: [
        IconButton(key: const Key('maker-less'), tooltip: 'One less', onPressed: _milli > 1000 ? () => _by(-1000) : null, icon: const Icon(Icons.remove)),
        Expanded(
          flex: 4,
          child: TextField(key: const Key('maker-quantity'), controller: _quantity, focusNode: _quantityAt, keyboardType: digits, textAlign: TextAlign.center, decoration: box(unit.isEmpty ? 'How many' : unit == 'm²' && r.of == null ? 'm² measured' : unit), onTap: () => _quantity.selection = TextSelection(baseOffset: 0, extentOffset: _quantity.text.length), onChanged: (t) {
            final q = quantityToMilli(t);
            if (q != null) _set(q);
          }),
        ),
        IconButton(key: const Key('maker-more'), tooltip: 'One more', onPressed: () => _by(1000), icon: const Icon(Icons.add)),
        const SizedBox(width: 8),
        Expanded(
          flex: 5,
          child: TextField(key: const Key('maker-price'), controller: _price, focusNode: _priceAt, keyboardType: digits, decoration: box(unit.isEmpty || unit == 'each' ? 'Price, rand' : 'Rand a ${many(unit, 1000)}'), onTap: () => _price.selection = TextSelection(baseOffset: 0, extentOffset: _price.text.length), onChanged: (t) {
            final p = randToMinor(t);
            if (p != null && p > 0) widget.onPrice(p);
          }),
        ),
      ]),
      if (widget.onUnit != null) TextField(key: const Key('maker-unit'), controller: _unit, maxLength: 20, decoration: box('Counted in (m², hours), if anything').copyWith(counterText: ''), onChanged: (t) => widget.onUnit!(t.trim())),
      const SizedBox(height: 6),
      Wrap(spacing: 8, crossAxisAlignment: WrapCrossAlignment.center, children: [
        if (widget.onWhole != null && r.packUnit != null) FilterChip(key: const Key('maker-whole'), label: Text('Whole ${many(r.packUnit!, 2000)}'), selected: r.packsWhole, onSelected: widget.onWhole),
        if (widget.onMargin != null) TextButton(key: const Key('maker-line-margin'), onPressed: widget.onMargin, child: const Text('Change its margin')),
        if (widget.onGoesWith != null) TextButton(key: const Key('maker-goes-with'), onPressed: widget.onGoesWith, child: const Text('What goes with it')),
        TextButton(key: const Key('maker-remove'), onPressed: widget.onRemove, child: Text(r.of == null ? 'Remove' : 'Leave it out')),
      ]),
      Align(alignment: Alignment.centerRight, child: FilledButton(key: const Key('maker-done'), style: FilledButton.styleFrom(backgroundColor: OfficeColors.ink, minimumSize: const Size(96, 48)), onPressed: widget.onDone, child: const Text('Done'))),
    ]);
  }
}

/// "Which vinyl?": what was said could be more than one product.
class MakerWhich extends StatelessWidget {
  const MakerWhich({super.key, required this.name, required this.which, required this.onChoose});
  final String name;
  final List<DraftWhich> which;

  /// Null leaves the line in the person's own words.
  final ValueChanged<DraftWhich?> onChoose;

  @override
  Widget build(BuildContext context) => Padding(
        key: const Key('maker-which'),
        padding: const EdgeInsets.only(bottom: 12),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text(which.length == 1 ? 'Did you mean this one?' : 'Which ${name.toLowerCase()}?', style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w600, color: OfficeColors.act)),
          Wrap(spacing: 8, children: [
            for (final w in which) ActionChip(key: Key('which-${w.itemId}'), label: Text(shortest(w.name, which)), onPressed: () => onChoose(w)),
            ActionChip(key: const Key('which-as-said'), label: const Text('Leave it as I said it'), onPressed: () => onChoose(null)),
          ]),
        ]),
      );

  /// The name up to its first comma, unless another of them would then read the same.
  static String shortest(String name, List<DraftWhich> all) => all.where((w) => shortName(w.name) == shortName(name)).length > 1 ? plain(name) : shortName(name);
}
