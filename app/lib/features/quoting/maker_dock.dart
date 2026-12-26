// The foot of a quote being made: what the customer pays, what is kept, the wheel, and the one button. It is always in view; while something is typed only the figures stay, so the keyboard leaves room to work.
import 'package:flutter/material.dart';

import '../../core/office_theme.dart';
import '../../data/quote_draft.dart';
import '../../slice_model.dart' show randFromMinor;
import 'margin_wheel.dart';

/// Where the wheel stands before anybody said a margin; it prices nothing until it is turned.
const double startAt = 30;

class MakerDock extends StatelessWidget {
  const MakerDock({super.key, required this.view, required this.turning, required this.percent, required this.typing, required this.about, required this.usual, required this.forCustomer, required this.busy, required this.stale, required this.problem, required this.onTurn, required this.onLet, required this.onWhole, required this.onMake, required this.onAgain});
  final DraftView view;

  /// The margin under the thumb, or null while the wheel is still.
  final double? turning;
  /// The margin now; null while nothing with a cost has a price.
  final double? percent;

  /// The keyboard is up.
  final bool typing;

  /// The line the wheel turns, or null for the whole quote.
  final String? about;
  final double? usual;
  final bool forCustomer, busy, stale;
  final String? problem;
  final ValueChanged<double> onTurn, onLet;
  final VoidCallback onWhole, onMake, onAgain;

  @override
  Widget build(BuildContext context) {
    final w = view.wheel, at = turning == null || w == null ? null : w.step(turning!);
    final gross = at == null ? view.grossMinor : w!.grosses?[at], net = at == null ? view.netMinor : w!.nets[at], kept = at == null ? view.profitMinor : w!.profits[at];
    final inHouse = view.costShown && !forCustomer;
    const quiet = TextStyle(fontSize: 14, color: OfficeColors.quiet, height: 1.3);
    return Material(
      color: OfficeColors.paper,
      child: Container(
        decoration: const BoxDecoration(border: Border(top: BorderSide(color: OfficeColors.line))),
        padding: const EdgeInsets.fromLTRB(20, 10, 20, 16),
        child: SafeArea(
          top: false,
          child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            Row(crossAxisAlignment: CrossAxisAlignment.end, children: [
              Expanded(
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text(gross == null ? 'Total before VAT' : view.pricesAre == 'no_vat' ? 'Total, no VAT' : 'Total with VAT', style: quiet),
                  FittedBox(fit: BoxFit.scaleDown, alignment: Alignment.centerLeft, child: Text(randFromMinor(gross ?? net), key: const Key('maker-total'), style: officeFigure(size: 28))),
                ]),
              ),
              if (inHouse && view.costedLines > 0) ...[
                const SizedBox(width: 12),
                Column(crossAxisAlignment: CrossAxisAlignment.end, children: [
                  Text(view.uncostedNetMinor > 0 ? 'Kept on products' : 'You keep', style: quiet),
                  Text(randFromMinor(kept), key: const Key('maker-kept'), style: TextStyle(fontSize: 19, fontWeight: FontWeight.w700, color: kept < 0 ? OfficeColors.orb : const Color(0xFF2F6B46))),
                ]),
              ],
            ]),
            if (!typing && inHouse && w != null) ...[
              SizedBox(
                height: 44,
                child: Row(children: [
                  Expanded(child: Text.rich(TextSpan(children: [if (percent != null) TextSpan(text: '${percent!.toStringAsFixed(1)}%', style: const TextStyle(color: OfficeColors.ink, fontWeight: FontWeight.w700)), TextSpan(text: percent == null ? 'Turn the wheel to set your margin' : ' margin on ${about ?? 'the whole quote'}')]), key: const Key('maker-about'), maxLines: 1, overflow: TextOverflow.ellipsis, style: quiet)),
                  if (about != null) TextButton(key: const Key('maker-whole-quote'), onPressed: onWhole, child: const Text('Whole quote')),
                ]),
              ),
              MarginWheel(value: (percent ?? startAt).clamp(0, wheelMax).toDouble(), usual: usual, enabled: !stale, showValue: false, onChanged: onTurn, onEnd: onLet),
            ],
            if (problem != null)
              Padding(
                padding: const EdgeInsets.only(top: 6),
                child: Row(children: [
                  Expanded(child: Text(problem!, key: const Key('maker-problem'), style: const TextStyle(fontSize: 14, color: OfficeColors.orb))),
                  if (stale) TextButton(key: const Key('maker-again'), onPressed: onAgain, child: const Text('Try again')),
                ]),
              ),
            if (!typing && !forCustomer)
              Padding(
                // the orb keeps its own place beside the button
                padding: const EdgeInsets.only(top: 10, right: 68),
                child: FilledButton(
                  key: const Key('maker-make'),
                  style: FilledButton.styleFrom(minimumSize: const Size.fromHeight(52), shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(26))),
                  onPressed: busy || stale ? null : onMake,
                  child: Text(busy ? 'One moment…' : 'Make the quote', style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w600)),
                ),
              ),
          ]),
        ),
      ),
    );
  }
}
