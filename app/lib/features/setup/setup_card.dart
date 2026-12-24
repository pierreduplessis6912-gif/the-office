// One setup item, offered as a card (docs/decisions/engine-onboarding.md, O3): what the engine says is next, a box to answer it in one sentence, and "Not now". The sentence goes to the same interpreter the orb uses; whatever it proposes is HELD
// for approval and the answer says so. "Not now" only hides the card on this device for this run of the app: it is not a record, and the item comes back when the person asks what is left to set up.
import 'package:flutter/material.dart';

import '../../core/orb_answer.dart';
import '../../data/orb_asker.dart';
import '../../data/setup_next.dart';
import '../../engine/engine_api.dart';

class SetupCard extends StatefulWidget {
  const SetupCard({super.key, required this.api, required this.next, this.onImport, this.onCard});
  final EngineApi api;
  final SetupNext next;

  /// Opens the screen for adding a list; offered for the items a list can fill (customers, suppliers, products).
  final VoidCallback? onImport;

  /// Opens the business card's own screen; offered for that item.
  final VoidCallback? onCard;

  static final Set<String> _notNow = <String>{};

  @override
  State<SetupCard> createState() => _SetupCardState();
}

class _SetupCardState extends State<SetupCard> {
  final TextEditingController _text = TextEditingController();
  bool _busy = false;
  OrbAnswer? _answer;

  @override
  void dispose() {
    _text.dispose();
    super.dispose();
  }

  Future<void> _send() async {
    final sentence = _text.text.trim();
    if (sentence.isEmpty || _busy) return;
    setState(() => _busy = true);
    OrbAnswer? a;
    try {
      a = await OrbAsker.forBusiness(widget.api).ask(sentence, null);
    } catch (_) {
      a = null;
    }
    if (!mounted) return;
    setState(() {
      _busy = false;
      _answer = a;
      if (a != null) _text.clear();
    });
  }

  @override
  Widget build(BuildContext context) {
    if (SetupCard._notNow.contains(widget.next.id)) return const SizedBox.shrink();
    final a = _answer;
    return Card(
      key: const Key('setup-card'),
      child: Padding(
        padding: const EdgeInsets.all(12),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text(widget.next.title, key: const Key('setup-title'), style: const TextStyle(fontWeight: FontWeight.w600)),
          Padding(padding: const EdgeInsets.only(top: 6), child: Text(widget.next.ask)),
          if (widget.next.evidence.isNotEmpty) Padding(padding: const EdgeInsets.only(top: 4), child: Text(widget.next.evidence, style: const TextStyle(fontSize: 12, color: Color(0xFF8A8A90)))),
          if (widget.onCard != null && widget.next.id == 'card') Padding(padding: const EdgeInsets.only(top: 10, bottom: 4), child: FilledButton(key: const Key('setup-make-card'), onPressed: widget.onCard, child: const Text('Make my card'))),
          TextField(key: const Key('setup-input'), controller: _text, enabled: !_busy, minLines: 1, maxLines: 3, textInputAction: TextInputAction.send, onSubmitted: (_) => _send(), decoration: InputDecoration(hintText: widget.next.example)),
          Row(children: [
            if (widget.onImport != null && const <String>{'customers', 'suppliers', 'products'}.contains(widget.next.id)) TextButton(key: const Key('setup-import'), onPressed: widget.onImport, child: const Text('Add a list')),
            TextButton(key: const Key('setup-not-now'), onPressed: () => setState(() => SetupCard._notNow.add(widget.next.id)), child: const Text('Not now')),
            const Spacer(),
            FilledButton(key: const Key('setup-send'), onPressed: _busy ? null : _send, child: Text(_busy ? 'Working…' : 'Send')),
          ]),
          if (a != null) ...[
            const Divider(),
            Text(a.title, key: const Key('setup-answer-title'), style: const TextStyle(fontWeight: FontWeight.w600)),
            for (final n in a.notes) Padding(padding: const EdgeInsets.only(top: 4), child: Text(n)),
          ],
        ]),
      ),
    );
  }
}
