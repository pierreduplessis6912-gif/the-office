// What is waiting behind an ember (Money, Jobs, Inbox): the engine's own needs-attention items for that family, each with the reason it gives. Reading only. The rooms that open a record come in a later slice; until then "Everything" is the way in.
import 'package:flutter/material.dart';

import '../../core/office_theme.dart';
import '../../core/ui/crumb.dart';
import '../../core/ui/drill_sheet.dart';
import '../../core/ui/orb_view.dart';
import '../../engine/assistant_model.dart' show AttentionEntry;
import '../../slice_model.dart' show randFromMinor;
import 'embers.dart';

class ItemsPage extends StatelessWidget {
  const ItemsPage({super.key, required this.kind, required this.items, required this.onEverything});
  final EmberKind kind;
  final List<AttentionEntry> items;
  final VoidCallback onEverything;

  @override
  Widget build(BuildContext context) {
    final name = emberNames[kind]!;
    return Scaffold(
      backgroundColor: OfficeColors.daylight,
      body: SafeArea(
        child: ListView(padding: const EdgeInsets.fromLTRB(20, 12, 20, 28), children: [
          Crumb(path: ['Home', name], onBack: (_) => Navigator.of(context).maybePop()),
          const SizedBox(height: 18),
          if (items.isEmpty) ...[
            const Center(child: OrbView(size: 110)),
            const SizedBox(height: 22),
            DrillStory('Nothing is waiting in $name.'),
          ] else ...[
            DrillStory(items.length == 1 ? 'One thing is waiting in $name.' : '${items.length} things are waiting in $name.'),
            for (final i in items)
              Semantics(
                label: '${i.title}. ${i.detail}',
                excludeSemantics: true,
                child: Container(
                  padding: const EdgeInsets.symmetric(vertical: 12),
                  decoration: const BoxDecoration(border: Border(bottom: BorderSide(color: OfficeColors.line, width: 0.8))),
                  child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      Text(i.title, style: const TextStyle(fontSize: 16, color: OfficeColors.ink)),
                      if (i.detail.isNotEmpty) Padding(padding: const EdgeInsets.only(top: 3), child: Text(i.detail, style: const TextStyle(fontSize: 13, color: OfficeColors.quiet, height: 1.35))),
                    ])),
                    if (i.amountMinor != null) Padding(padding: const EdgeInsets.only(left: 12), child: Text(randFromMinor(i.amountMinor!), style: officeFigure(size: 17))),
                  ]),
                ),
              ),
          ],
          const SizedBox(height: 14),
          DrillAction('Open Everything', onTap: onEverything),
        ]),
      ),
    );
  }
}
