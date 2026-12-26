// The foot of a quote: what the customer pays, VAT on or off, what is kept, the wheel, and the red button that always says what comes next. It is always in view; while something is typed only the figures stay, so the keyboard leaves room to work.
import 'package:flutter/material.dart';

import '../../core/office_theme.dart';
import '../../core/plain_words.dart';
import '../../data/quote_draft.dart';
import '../../slice_model.dart' show randFromMinor;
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
            if (view != null) ..._figures(view),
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

  List<Widget> _figures(DraftView view) {
    final m = making, w = view.wheel, turning = m.turning, at = turning == null || w == null ? null : w.step(turning);
    final gross = at == null ? view.grossMinor : w!.grosses?[at], net = at == null ? view.netMinor : w!.nets[at], kept = at == null ? view.profitMinor : w!.profits[at];
    final inHouse = view.costShown && !forCustomer, percent = m.percent, vat = view.pricesAre != 'no_vat', open = view.row(m.open);
    const quiet = TextStyle(fontSize: 14, color: OfficeColors.quiet, height: 1.3);
    final what = gross == null ? 'Total before VAT' : vat ? 'Total with VAT' : 'Total, no VAT';
    return <Widget>[
      Row(crossAxisAlignment: CrossAxisAlignment.end, children: [
        Expanded(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            if (view.pricesAre.isEmpty || forCustomer || m.locked)
              Text(what, style: quiet)
            else
              Row(mainAxisSize: MainAxisSize.min, children: [
                Flexible(child: Text(what, style: quiet)),
                const SizedBox(width: 2),
                Semantics(label: 'VAT on this quote', child: SizedBox(height: 40, width: 54, child: FittedBox(child: Switch(key: const Key('maker-vat'), value: vat, activeTrackColor: const Color(0xFF2F6B46), onChanged: m.sending ? null : m.setVat)))),
              ]),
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
      if (!typing && inHouse && w != null && !m.locked) ...[
        const SizedBox(height: 4),
        if (percent == null)
          const SizedBox(height: 44, child: Align(alignment: Alignment.centerLeft, child: Text('Turn the wheel to set your margin', key: Key('maker-about'), style: quiet)))
        else
          SizedBox(
            height: 44,
            child: ListView(scrollDirection: Axis.horizontal, children: [
              _aim('maker-aim-all', 'Whole quote', m.about == null, percent, () => m.aim(line: false)),
              if (open != null && open.costed) const SizedBox(width: 8),
              if (open != null && open.costed) _aim('maker-aim-line', 'Only ${plain(open.description)}', m.about != null, percent, () => m.aim(line: true)),
            ]),
          ),
        MarginWheel(value: (percent ?? startAt).clamp(0, wheelMax).toDouble(), usual: m.about?.usualMarginPercent, enabled: !m.stale && !m.sending, showValue: false, onChanged: m.turn, onEnd: m.letGo),
      ],
    ];
  }

  Widget _aim(String key, String words, bool on, double percent, VoidCallback tap) => Center(child: ChoiceChip(key: Key(key), label: Text(on ? '$words ${percent.toStringAsFixed(1)}%' : words), selected: on, onSelected: (_) => tap()));
}
