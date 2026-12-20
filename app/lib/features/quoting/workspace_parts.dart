// The top of the quote workspace: the quotation itself as the owner works it. The price, what it costs, what it keeps, and every line with its own cost and margin when the engine has a listed cost for it. It only SHOWS what the engine worked
// out (POST /engine/quotes/compare, the original column); nothing is computed here. IN-HOUSE only: cost and margin are never for a customer.
import 'package:flutter/material.dart';

import '../../data/quote_compare.dart';
import '../../data/stock.dart' show qtyText;
import '../../slice_model.dart' show randFromMinor;
import 'compare_parts.dart';

/// One line of the quote as it stands: what it is, how many, the price, and (when the engine has a listed cost) the cost and the part of the price kept.
Widget workspaceLine(CompareLine line) {
  final qty = line.unit.isEmpty ? qtyText(line.quantityMilli) : '${qtyText(line.quantityMilli)} ${line.unit}';
  final net = line.netMinor;
  final cost = line.costMinor;
  String? costWords;
  if (net != null && cost != null && cost > 0) {
    final kept = net - cost;
    final pct = net > 0 ? ' \u00B7 ${(kept * 100 / net).toStringAsFixed(1)}%' : '';
    costWords = 'cost ${randFromMinor(cost)} \u00B7 keeps ${randFromMinor(kept)}$pct';
  }
  return Padding(
    padding: const EdgeInsets.symmetric(vertical: 5),
    child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
      Expanded(
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text(line.description, style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w600, color: compareInk)),
          Text(qty, style: const TextStyle(fontSize: 12, color: compareSoft)),
          if (costWords != null) Text(costWords, style: const TextStyle(fontSize: 12, color: compareSoft)),
        ]),
      ),
      Text(net == null ? 'no price' : randFromMinor(net), style: const TextStyle(fontSize: 13, color: compareInk)),
    ]),
  );
}

/// The quote itself: a headline price with its cost and what it keeps, then the lines, then a way to the customer's copy (send, PDF, accept).
class QuoteSection extends StatelessWidget {
  final CompareOption original;
  final VoidCallback? onCustomerCopy;
  const QuoteSection({super.key, required this.original, this.onCustomerCopy});

  @override
  Widget build(BuildContext context) {
    final margin = original.marginPercent == null || original.costMinor == 0 ? '' : ' \u00B7 ${original.marginPercent!.toStringAsFixed(1)}%';
    return Column(key: const Key('workspace-quote'), crossAxisAlignment: CrossAxisAlignment.start, children: [
      Text(randFromMinor(original.netMinor), key: const Key('workspace-price'), style: const TextStyle(fontSize: 26, fontWeight: FontWeight.w700, color: compareInk)),
      Text(original.costMinor == 0 ? 'before tax' : 'before tax \u00B7 cost ${randFromMinor(original.costMinor)} \u00B7 keeps ${randFromMinor(original.profitMinor)}$margin', style: const TextStyle(fontSize: 12.5, color: compareSoft)),
      const SizedBox(height: 10),
      Container(
        padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 6),
        decoration: BoxDecoration(color: compareCard, borderRadius: BorderRadius.circular(16), border: Border.all(color: compareEdge, width: 1.5)),
        child: Column(children: [for (final l in original.lines) workspaceLine(l)]),
      ),
      if (onCustomerCopy != null)
        Align(
          alignment: Alignment.centerRight,
          child: TextButton.icon(key: const Key('workspace-customer-copy'), onPressed: onCustomerCopy, icon: const Icon(Icons.description_outlined, size: 18), label: const Text('Customer copy: send, PDF, accept')),
        ),
    ]);
  }
}
