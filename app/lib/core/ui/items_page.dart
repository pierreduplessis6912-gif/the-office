// What is waiting behind an ember (Money, Jobs, Inbox): the engine's own needs-attention items for that family, each with the reason it gives. Reading only. The rooms that open a record come in a later slice; until then "Everything" is the way in.
import 'package:flutter/material.dart';

import '../../data/reminder_offer.dart';
import '../../engine/assistant_model.dart' show AttentionEntry;
import '../../slice_model.dart' show randFromMinor;
import '../office_theme.dart';
import '../page_scope.dart';
import 'crumb.dart';
import 'drill_sheet.dart';
import 'orb_view.dart';

/// What the button on an item says: where it goes.
String _openWords(AttentionEntry i) => i.kind == 'payment_said' ? 'Is it in your bank?' : i.kind == 'work_show' ? 'See the post' : i.refKind == 'job' ? 'Open the job' : (i.kind.startsWith('bill_') ? 'Open the bill' : i.kind.startsWith('quote_') || i.kind == 'balance_to_invoice' ? 'Open the quote' : 'Open the invoice');

class ItemsPage extends StatefulWidget {
  const ItemsPage({super.key, required this.name, required this.items, required this.onEverything, this.everythingWords = 'Open the rooms', this.onRemind, this.onOpen, this.embedded = false});

  /// What the family is called (Money, Jobs, Inbox).
  final String name;

  /// True when shown inside another page (the gallery): no crumb, no page chrome.
  final bool embedded;
  final List<AttentionEntry> items;
  final VoidCallback onEverything;

  /// What the last button says: the room it opens.
  final String everythingWords;

  /// Opens the record an item is about (its invoice, bill or job). Null where there is nowhere to go (the gallery): no button is shown.
  final void Function(AttentionEntry item)? onOpen;

  /// Adds the reminder the engine offered for an item; true when it was recorded. Null where reminders are not available (no button is shown).
  final Future<bool> Function(ReminderOffer offer)? onRemind;

  @override
  State<ItemsPage> createState() => _ItemsPageState();
}

class _ItemsPageState extends State<ItemsPage> {
  final Set<String> _set = <String>{};
  final Set<String> _busy = <String>{};
  String? _problem;

  List<AttentionEntry> get items => widget.items;

  Future<void> _remind(ReminderOffer o) async {
    final key = o.text;
    if (_busy.contains(key) || _set.contains(key)) return;
    setState(() { _busy.add(key); _problem = null; });
    var ok = false;
    try { ok = await widget.onRemind!(o); } catch (_) { ok = false; }
    if (!mounted) return;
    setState(() { _busy.remove(key); if (ok) { _set.add(key); } else { _problem = 'I could not set that reminder. Nothing has changed.'; } });
  }

  @override
  Widget build(BuildContext context) {
    final name = widget.name;
    final body = <Widget>[
          if (!widget.embedded) ...[
            Crumb(path: ['Today', name], onBack: (_) => Navigator.of(context).maybePop()),
            const SizedBox(height: 18),
          ],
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
                      if (widget.onOpen != null && (i.refKind == 'document' || i.refKind == 'job' || i.refKind == 'after_yes') && i.refId != null) DrillAction(_openWords(i), onTap: () => widget.onOpen!(i)),
                      if (i.offer != null && widget.onRemind != null)
                        _set.contains(i.offer!.text)
                            ? Padding(padding: const EdgeInsets.only(top: 6), child: Text('Reminder set for tomorrow at ${i.offer!.dueTime}.', key: const Key('reminder-set'), style: const TextStyle(fontSize: 13, color: OfficeColors.quiet)))
                            : DrillAction(_busy.contains(i.offer!.text) ? 'Setting it' : 'Remind me tomorrow at ${i.offer!.dueTime}', onTap: () => _remind(i.offer!)),
                    ])),
                    if (i.amountMinor != null) Padding(padding: const EdgeInsets.only(left: 12), child: Text(randFromMinor(i.amountMinor!), style: officeFigure(size: 17))),
                  ]),
                ),
              ),
            if (_problem != null) Padding(padding: const EdgeInsets.only(top: 10), child: Text(_problem!, key: const Key('remind-problem'), style: const TextStyle(fontSize: 13, color: OfficeColors.quiet))),
          ],
          const SizedBox(height: 14),
          DrillAction(widget.everythingWords, onTap: widget.onEverything),
    ];
    if (widget.embedded) return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: body);
    return PageTag.room('attention', label: '${widget.name}: what needs attention', child: Scaffold(
      backgroundColor: OfficeColors.daylight,
      body: SafeArea(child: ListView(padding: const EdgeInsets.fromLTRB(20, 12, 20, 24), children: body)),
    ));
  }
}
