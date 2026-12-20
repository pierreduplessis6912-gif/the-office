// The pieces the compare screen is drawn from: a card of figures for one option and one line of an option. They only SHOW what the engine worked out (a figure arrives whole and is only formatted).
import 'package:flutter/material.dart';

import '../../data/quote_compare.dart';
import '../../data/stock.dart' show qtyText;
import '../../slice_model.dart' show randFromMinor;

const Color compareInk = Color(0xFF2A2620);
const Color compareSoft = Color(0xFF6B6256);
const Color compareCard = Color(0xFFFFFFFF);
const Color compareEdge = Color(0xFFE3D6BE);

Widget compareFigure(String label, CompareOption o, {bool strong = false}) {
  final margin = o.marginPercent == null ? '' : ' \u00B7 ${o.marginPercent!.toStringAsFixed(1)}%';
  return Container(
    key: Key('compare-card-${o.scenarioId}'),
    padding: const EdgeInsets.all(12),
    decoration: BoxDecoration(color: strong ? const Color(0xFFFFF8E8) : compareCard, borderRadius: BorderRadius.circular(16), border: Border.all(color: strong ? compareInk : compareEdge, width: 1.5)),
    child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      Text(label, maxLines: 2, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w600, color: compareSoft)),
      const SizedBox(height: 2),
      Text(randFromMinor(o.netMinor), style: const TextStyle(fontSize: 22, fontWeight: FontWeight.w700, color: compareInk)),
      Text('cost ${randFromMinor(o.costMinor)}', style: const TextStyle(fontSize: 12.5, color: compareInk)),
      Text('keeps ${randFromMinor(o.profitMinor)}$margin', style: const TextStyle(fontSize: 12.5, color: compareInk)),
    ]),
  );
}

Widget compareLine(CompareLine line) {
  final qty = line.unit.isEmpty ? qtyText(line.quantityMilli) : '${qtyText(line.quantityMilli)} ${line.unit}';
  final tag = line.source == 'new' ? 'new' : line.source == 'carried' ? 'carried over' : '';
  return Padding(
    padding: const EdgeInsets.symmetric(vertical: 5),
    child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
      Expanded(
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text(line.description, style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w600, color: compareInk)),
          Text(tag.isEmpty ? qty : '$qty \u00B7 $tag', style: const TextStyle(fontSize: 12, color: compareSoft)),
          if (line.why.isNotEmpty) Text(line.why, style: const TextStyle(fontSize: 12, color: Color(0xFF9A4A12))),
        ]),
      ),
      Text(line.netMinor == null ? 'no price' : randFromMinor(line.netMinor!), style: const TextStyle(fontSize: 13, color: compareInk)),
    ]),
  );
}


String signedRand(int minor) => (minor > 0 ? '+' : minor < 0 ? '\u2212' : '') + randFromMinor(minor.abs());

/// What an option does against the original (the engine's own differences), its notes, and its lines.
class OptionDetail extends StatelessWidget {
  final CompareOption option;
  const OptionDetail({super.key, required this.option});

  @override
  Widget build(BuildContext context) {
    return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      const SizedBox(height: 10),
      Text(
        '${signedRand(option.vsNetMinor)} on the quote, profit ${signedRand(option.vsProfitMinor)} against the original',
        key: const Key('compare-delta'),
        textAlign: TextAlign.center,
        style: TextStyle(fontSize: 14, fontWeight: FontWeight.w600, color: option.vsNetMinor >= 0 ? const Color(0xFF1F6B3A) : const Color(0xFF9A3412)),
      ),
      if (option.marginNote.isNotEmpty) Padding(padding: const EdgeInsets.only(top: 6), child: Text(option.marginNote, style: const TextStyle(fontSize: 12.5, color: Color(0xFF9A4A12)))),
      if (option.note.isNotEmpty) Padding(padding: const EdgeInsets.only(top: 6), child: Text(option.note, style: const TextStyle(fontSize: 12.5, color: compareSoft))),
      const SizedBox(height: 12),
      Container(
        padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 6),
        decoration: BoxDecoration(color: compareCard, borderRadius: BorderRadius.circular(16), border: Border.all(color: compareEdge, width: 1.5)),
        child: Column(children: [for (final l in option.lines) compareLine(l)]),
      ),
    ]);
  }
}
