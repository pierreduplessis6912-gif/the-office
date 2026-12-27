// The foot of a quote: what the customer pays, VAT on or off, what is kept, the wheel, and the red button that always says what comes next. It is always in view; while something is typed only the figures stay, so the keyboard leaves room to work.
import 'package:flutter/material.dart';

import '../../core/office_theme.dart';
import '../../data/quote_draft.dart';
import '../../slice_model.dart' show randFromMinor;
import 'maker_keep.dart';
import 'maker_words.dart';
import 'making.dart';
import 'making_next.dart';
import 'margin_wheel.dart';

/// Where the wheel stands before anybody said a margin; it prices nothing until it is turned.
const double startAt = 30;

class MakerDock extends StatelessWidget {
  const MakerDock({super.key, required this.making, required this.typing, required this.forCustomer, required this.onNext, this.onAgain});
  final Making making;

  /// The keyboard is up.
  final bool typing;
  final bool forCustomer;
  final VoidCallback onNext;

  /// Sending it once more, when it was sent already.
  final VoidCallback? onAgain;

  @override
  Widget build(BuildContext context) {
    final m = making, view = m.view;
    return Material(
      color: OfficeColors.paper,
      child: Container(
        decoration: const BoxDecoration(border: Border(top: BorderSide(color: OfficeColors.line))),
        padding: const EdgeInsets.fromLTRB(20, 8, 20, 16),
        child: SafeArea(
          top: false,
          child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            if (view != null) ..._figures(context, view),
            if (m.problem != null)
              Padding(
                padding: const EdgeInsets.only(top: 6),
                child: Row(children: [
                  Expanded(child: Text(m.problem!, key: const Key('maker-problem'), style: const TextStyle(fontSize: 14, color: OfficeColors.orb))),
                  if (m.stale) TextButton(key: const Key('maker-again'), onPressed: m.ask, child: const Text('Try again')),
                ]),
              ),
            if (!typing && !forCustomer)
              Padding(
                // the orb keeps its own place beside the button
                padding: const EdgeInsets.only(top: 10, right: 68),
                child: FilledButton(
                  key: const Key('maker-make'),
                  style: FilledButton.styleFrom(minimumSize: const Size.fromHeight(52), padding: const EdgeInsets.symmetric(horizontal: 14), shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(26))),
                  onPressed: m.asking || m.sending || m.stale || m.loading || m.turning != null ? null : onNext,
                  child: FittedBox(fit: BoxFit.scaleDown, child: Text(m.sending ? 'One moment…' : m.next.words, key: const Key('maker-next'), maxLines: 1, style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w600))),
                ),
              ),
            if (!typing && !forCustomer && onAgain != null) Align(alignment: Alignment.centerLeft, child: TextButton(key: const Key('maker-send-again'), onPressed: onAgain, child: const Text('Send it again'))),
          ]),
        ),
      ),
    );
  }

  List<Widget> _figures(BuildContext context, DraftView view) {
    final m = making, w = view.wheel, turning = m.turning, at = turning == null || w == null ? null : w.step(turning);
    final gross = at == null ? view.grossMinor : w!.grosses?[at], net = at == null ? view.netMinor : w!.nets[at], kept = at == null ? view.profitMinor : w!.profits[at];
    final inHouse = view.costShown && !forCustomer, vat = view.pricesAre != 'no_vat';
    const quiet = TextStyle(fontSize: 14, color: OfficeColors.quiet, height: 1.3);
    final what = gross == null ? 'Total before VAT' : vat ? 'Total with VAT' : 'Total, no VAT';
    final label = view.pricesAre.isEmpty || forCustomer || m.locked
        ? Text(what, style: quiet)
        : Row(mainAxisSize: MainAxisSize.min, children: [
            Flexible(child: Text(what, style: quiet)),
            const SizedBox(width: 2),
            Semantics(label: 'VAT on this quote', child: SizedBox(height: 40, width: 54, child: FittedBox(child: Switch(key: const Key('maker-vat'), value: vat, activeTrackColor: const Color(0xFF2F6B46), onChanged: m.sending ? null : m.setVat)))),
          ]);
    final total = FittedBox(fit: BoxFit.scaleDown, alignment: Alignment.centerLeft, child: Text(randFromMinor(gross ?? net), key: const Key('maker-total'), style: officeFigure(size: 28)));
    final plainly = w == null || typing || m.locked || m.pending != null || view.marginPercent == null;
    final keeps = !inHouse || view.costedLines == 0
        ? null
        : plainly
            ? Column(crossAxisAlignment: CrossAxisAlignment.end, children: [
                Text(view.uncostedNetMinor > 0 ? 'Kept on products' : 'You keep', style: quiet),
                Text(randFromMinor(kept), key: const Key('maker-kept'), style: TextStyle(fontSize: 19, fontWeight: FontWeight.w700, color: kept < 0 ? OfficeColors.orb : const Color(0xFF2F6B46))),
              ])
            : KeepButton(percent: '${(at == null ? view.marginPercent! : w.margins[at] ?? 0).toStringAsFixed(1)}%', kept: randFromMinor(kept), loses: kept < 0, open: m.wheelShown, beat: m.folded, onTap: m.sending ? null : m.wheelShown ? m.shutWheel : m.openWheel);
    // on a narrow phone the words get a line of their own, and with large letters the button does too: the total is never made small for them
    final folded = keeps is KeepButton && !m.wheelShown, large = folded && MediaQuery.textScalerOf(context).scale(14) > 16, narrow = folded && !large && MediaQuery.sizeOf(context).width < 390;
    return <Widget>[
      if (narrow) Align(alignment: Alignment.centerLeft, child: label),
      Row(crossAxisAlignment: narrow ? CrossAxisAlignment.center : CrossAxisAlignment.end, children: [
        Expanded(child: narrow ? total : Column(crossAxisAlignment: CrossAxisAlignment.start, children: [label, total])),
        if (keeps != null && !large) ...[const SizedBox(width: 10), keeps],
      ]),
      if (large) Align(alignment: Alignment.centerRight, child: Padding(padding: const EdgeInsets.only(top: 4), child: keeps)),
      AnimatedSize(
        duration: MediaQuery.disableAnimationsOf(context) ? Duration.zero : const Duration(milliseconds: 200),
        alignment: Alignment.topCenter,
        child: typing || m.pending != null || !inHouse || !m.wheelShown ? const SizedBox(width: double.infinity) : _wheel(m, view),
      ),
    ];
  }

  Widget _wheel(Making m, DraftView view) {
    final percent = m.percent, line = m.about;
    final words = m.wheelNeeded ? 'Turn the wheel to set your margin' : line != null ? 'Only ${shortName(line.description).toLowerCase()}, ${percent?.toStringAsFixed(1) ?? '0.0'}%' : view.uncostedNetMinor > 0 ? 'Every product with a cost' : 'The whole quote';
    return Column(mainAxisSize: MainAxisSize.min, children: [
      ConstrainedBox(
        constraints: const BoxConstraints(minHeight: 44),
        child: Row(children: [
          Expanded(child: Text(words, key: const Key('maker-about'), style: const TextStyle(fontSize: 14, color: OfficeColors.quiet, height: 1.3))),
          if (!m.wheelNeeded) TextButton(key: const Key('maker-wheel-done'), onPressed: m.shutWheel, child: const Text('Done', style: TextStyle(color: OfficeColors.ink, fontWeight: FontWeight.w600))),
        ]),
      ),
      MarginWheel(value: (percent ?? startAt).clamp(0, wheelMax).toDouble(), usual: line?.usualMarginPercent, enabled: !m.stale && !m.sending, showValue: false, onChanged: m.turn, onEnd: m.letGo),
    ]);
  }
}
