// Approve, then Done. One held item at a time, shown as a sheet: what it is, exactly what would be recorded, and the two choices. Nothing is recorded until Approve; Decline records nothing. The words and the lines are the engine's own (assistant_model.dart formats them), and a refusal is shown as the engine said it. A money approval may ask for a fresh Google sign-in first (lib/data/step_up.dart); that happens inside confirm().
import 'package:flutter/material.dart';

import '../../core/office_theme.dart';
import '../../core/page_scope.dart';
import '../../core/ui/card_lines.dart';
import '../../core/ui/crumb.dart';
import '../../core/ui/drill_sheet.dart';
import '../../core/ui/orb_view.dart';
import '../../data/approvable.dart';
import '../../data/held_card.dart';
import '../../engine/assistant_model.dart';
import '../../engine/engine_api.dart';
import '../../engine/held_context.dart';

class _Item {
  _Item(this.held, this.names, this.draft) : card = held.card ?? HeldCard(heldHeading(held), heldLines(held, names: names, draft: draft));
  final HeldAction held;
  final Map<int, String> names;
  final Map<String, Object?>? draft;

  /// The card as it stands, corrections included.
  HeldCard card;
}

class ApprovalsPage extends StatefulWidget {
  const ApprovalsPage({super.key, required this.api});
  final EngineApi api;

  @override
  State<ApprovalsPage> createState() => _ApprovalsPageState();
}

class _ApprovalsPageState extends State<ApprovalsPage> {
  List<_Item> _items = <_Item>[];
  bool _loading = true;
  bool _failed = false;
  bool _working = false;
  bool _open = false;
  String? _note;
  String? _said;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    final items = <_Item>[];
    var failed = false;
    try {
      final r = await widget.api.pending();
      if (r.status != 200) {
        failed = true;
      } else {
        final all = parseHeldList(r.status, r.body);
        bool yes(HeldAction h) => h.type == 'engine.quotation.accept' && h.transcript.startsWith('[from the customer');
        for (final h in <HeldAction>[...all.where(yes), ...all.where((h) => !yes(h))]) {   // a customer's yes comes first
          final c = await loadHeldContext(widget.api, h);
          items.add(_Item(h, c.names, c.draft));
        }
      }
    } catch (_) {
      failed = true;
    }
    if (!mounted) return;
    setState(() {
      _items = items;
      _failed = failed;
      _loading = false;
    });
  }

  Future<void> _decide({required bool approve}) async {
    if (_working || _items.isEmpty) return;
    final item = _items.first;
    setState(() {
      _working = true;
      _note = null;
    });
    final held = Approvable(widget.api, item.held.id);
    final out = await held.decide(approve: approve, seen: item.card.seen);
    if (!out.ok && approve && item.card.seen != null) item.card = await held.card() ?? item.card;
    if (!mounted) return;
    setState(() {
      _working = false;
      if (out.ok) {
        _open = false;
        _items = _items.skip(1).toList();
        _said = out.message;
      } else {
        _note = out.message;
      }
    });
  }

  Widget _body() {
    if (_loading) return const Center(child: OrbView(size: 90));
    if (_failed) return _centre('The list could not be read. Try again.', action: DrillAction('Try again', onTap: () {
      setState(() {
        _loading = true;
        _failed = false;
      });
      _load();
    }));
    if (_items.isEmpty) return _centre(_said ?? 'Nothing is waiting for your approval.', action: DrillAction('Back home', onTap: () => Navigator.of(context).maybePop()));
    final item = _items.first;
    final h = item.held;
    final said = h.transcript.isEmpty ? null : (h.transcript.startsWith('Added from the ') ? 'Entered on the screen' : h.transcript.startsWith('[from the customer') ? 'The customer pressed this on their quote' : 'You said: “${h.transcript}”');
    return ListView(padding: const EdgeInsets.fromLTRB(20, 8, 20, 24), children: [
      if (_said != null) Padding(padding: const EdgeInsets.only(bottom: 12), child: Text(_said!, key: const Key('approve-said'), style: const TextStyle(color: OfficeColors.quiet))),
      DrillCard(children: [
        DrillStory(item.card.title),
        if (said != null) Padding(padding: const EdgeInsets.only(bottom: 10), child: Text(said, style: const TextStyle(fontSize: 13, color: OfficeColors.quiet))),
        CardLines(key: ValueKey('card-${h.id}'), card: item.card, approvable: Approvable(widget.api, h.id), enabled: !_working, onOpen: (v) => setState(() => _open = v), onCard: (c) => setState(() {
          item.card = c;
          _note = null;
        })),
        if (_note != null) Padding(padding: const EdgeInsets.only(top: 12), child: Text(_note!, key: const Key('approve-note'), style: const TextStyle(color: OfficeColors.care))),
        const SizedBox(height: 18),
        Wrap(spacing: 12, crossAxisAlignment: WrapCrossAlignment.center, children: [
          FilledButton(
            key: const Key('approve'),
            style: FilledButton.styleFrom(backgroundColor: OfficeColors.act, minimumSize: const Size(0, 52), padding: const EdgeInsets.symmetric(horizontal: 28), shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(26))),
            onPressed: _working || _open ? null : () => _decide(approve: true),
            child: Text(_working ? 'One moment…' : 'Approve'),
          ),
          TextButton(key: const Key('decline'), onPressed: _working ? null : () => _decide(approve: false), child: const Text('Decline', style: TextStyle(color: OfficeColors.quiet))),
        ]),
        const SizedBox(height: 10),
        Text(_items.length > 1 ? '${_items.length - 1} more waiting after this one. Nothing is recorded until you approve.' : 'Nothing is recorded until you approve.', style: const TextStyle(fontSize: 12, color: OfficeColors.quiet)),
      ]),
    ]);
  }

  Widget _centre(String text, {required Widget action}) => Padding(
        padding: const EdgeInsets.symmetric(horizontal: 28),
        child: Column(mainAxisAlignment: MainAxisAlignment.center, crossAxisAlignment: CrossAxisAlignment.start, children: [
          const Center(child: OrbView(size: 120)),
          const SizedBox(height: 26),
          DrillStory(text),
          action,
        ]),
      );

  @override
  Widget build(BuildContext context) {
    return PageTag.room('approve', label: 'what waits for you', child: Scaffold(
      backgroundColor: OfficeColors.daylight,
      body: SafeArea(
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Padding(padding: const EdgeInsets.fromLTRB(20, 12, 20, 0), child: Crumb(path: const ['Today', 'Approve'], onBack: (_) => Navigator.of(context).maybePop())),
          Expanded(child: _body()),
        ]),
      ),
    ));
  }
}
