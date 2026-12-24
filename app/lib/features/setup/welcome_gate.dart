// What happens once when the app opens on a business: the welcome, to the owner of a business with nothing on record (the engine says so), and the morning note's first line as an ember on the orb. If the engine cannot be read, home simply opens.
import 'package:flutter/material.dart';

import '../../core/office_theme.dart';
import '../../core/unprompted.dart';
import '../../data/setup_next.dart' show parseFirstRun;
import '../../engine/daily_summary.dart' show morningNoteWait, parseMorningNote;
import '../../engine/engine_api.dart';
import 'welcome_page.dart';

class WelcomeGate extends StatefulWidget {
  const WelcomeGate({super.key, required this.api, required this.child, this.card});
  final EngineApi api;
  final Widget child;

  /// The business card's screen, offered once the business has a name (docs/decisions/business-card.md).
  final WidgetBuilder? card;

  @override
  State<WelcomeGate> createState() => _WelcomeGateState();
}

class _WelcomeGateState extends State<WelcomeGate> {
  bool _welcome = false;

  @override
  void initState() {
    super.initState();
    _first();
    _note();
  }

  Future<void> _first() async {
    if (WelcomePage.seen) return;
    var first = false;
    try {
      final r = await widget.api.read('/engine/setup');
      first = parseFirstRun(r.status, r.body);
    } catch (_) {}
    if (mounted && first && !WelcomePage.seen) setState(() => _welcome = true);
  }

  Future<void> _note() async {
    try {
      final r = await widget.api.read('/engine/reports/morning-note').timeout(morningNoteWait);
      final note = parseMorningNote(r.status, r.body);
      if (note.isNotEmpty) EmberHub.instance.offer(Ember(kind: 'morning_note', evidence: note.first));
    } catch (_) {}
  }

  @override
  Widget build(BuildContext context) => _welcome
      ? Scaffold(backgroundColor: OfficeColors.daylight, body: SafeArea(child: WelcomePage(key: const Key('welcome-live'), api: widget.api, card: widget.card, onDone: () => setState(() => _welcome = false))))
      : widget.child;
}
