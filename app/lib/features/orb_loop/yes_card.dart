// The one thing that may stand on Home beside the orb: a customer said yes (docs/decisions/after-the-yes.md). Pierre, 2026-12-27: it "should go somewhere more prominent so its not forgotten or hidden in approval". One card however many there are; it goes away by itself when the yes is approved and
// something was made of it, and it cannot be waved away before that.
import 'package:flutter/material.dart';

import '../../accessibility.dart';
import '../../core/office_theme.dart';
import '../../core/plain_words.dart';
import '../../engine/assistant_model.dart' show AttentionEntry, HeldAction;

/// What the card is about: the yeses still waiting for approval, then the approved ones nothing was made of. [held] is what waits for approval, or null when that could not be read: a yes somebody declined is no longer news.
List<AttentionEntry> yesesFrom(List<AttentionEntry> attention, List<HeldAction>? held) => <AttentionEntry>[
      for (final a in attention)
        if (a.kind == 'payment_said') a,
      for (final a in attention)
        if (a.kind == 'quote_chosen' && (held == null || held.any((h) => h.type == 'engine.quotation.accept' && h.payload['quotationId'] == a.refId))) a,
      for (final a in attention)
        if (a.kind == 'quote_won') a,
    ];

class HomeYesCard extends StatelessWidget {
  const HomeYesCard({super.key, required this.items, required this.onTap});
  final List<AttentionEntry> items;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final one = items.length == 1 ? items.first : null;
    final title = one == null ? '${items.length} things need a next step' : one.title.replaceFirst(', and nothing is planned yet', '');
    final under = one == null ? items.map((i) => i.title.split(' said yes').first.split(' says they paid').first.split(': ').first).toSet().join(', ') : one.kind == 'payment_said' ? 'Look in your bank, then tap here.' : one.kind == 'quote_won' ? 'Tap for the next step.' : 'Tap to approve it.';
    return A11yButton(
      label: '$title. $under',
      onTap: onTap,
      child: Material(
        color: OfficeColors.paper,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(18), side: const BorderSide(color: OfficeColors.good, width: 1.5)),
        child: InkWell(
          key: const Key('home-yes'),
          borderRadius: BorderRadius.circular(18),
          onTap: onTap,
          child: Padding(
            padding: const EdgeInsets.fromLTRB(16, 13, 10, 13),
            child: Row(children: [
              Expanded(
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text(plain(title), key: const Key('home-yes-title'), maxLines: 2, overflow: TextOverflow.ellipsis, style: officeFigure(size: 19)),
                  const SizedBox(height: 2),
                  Text(plain(under), maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 14, color: OfficeColors.quiet)),
                ]),
              ),
              const Icon(Icons.chevron_right, color: OfficeColors.act),
            ]),
          ),
        ),
      ),
    );
  }
}
