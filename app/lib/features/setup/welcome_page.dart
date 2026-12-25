// The welcome (docs/decisions/engine-onboarding.md, O3): shown once, to the owner of a business that has nothing on record at all. One sentence on what The Office is, one question (the business name), no tour. The name is proposed like everything else and the
// owner's "Yes, that is my business" is the approval, so even the first thing recorded is something a person said yes to. "Not now" leaves without recording anything; the welcome does not come back in the same run of the app, and it ends for good
// once anything is on record (the engine decides: GET /engine/setup says firstRun).
import 'package:flutter/material.dart';

import '../../engine/engine_api.dart';

class WelcomePage extends StatefulWidget {
  const WelcomePage({super.key, required this.api, required this.onDone, this.card});

  /// Offered straight after the name; null where there is none.
  final WidgetBuilder? card;
  final EngineApi api;
  final VoidCallback onDone;

  /// Set when the welcome has been shown or left in this run of the app.
  static bool seen = false;

  @override
  State<WelcomePage> createState() => _WelcomePageState();
}

class _WelcomePageState extends State<WelcomePage> {
  final TextEditingController _name = TextEditingController();
  bool _busy = false;
  int? _actionId;
  String? _proposed;
  String? _failed;

  /// The name is on record: the card is offered.
  bool _named = false;

  Future<void> _makeCard() async {
    await Navigator.of(context).push(MaterialPageRoute<void>(builder: widget.card!));
    if (mounted) widget.onDone();
  }

  @override
  void dispose() {
    _name.dispose();
    super.dispose();
  }

  Future<void> _propose() async {
    final name = _name.text.trim();
    if (name.length < 2 || _busy) return;
    setState(() {
      _busy = true;
      _failed = null;
    });
    int? id;
    String? failed;
    try {
      final r = await widget.api.propose('business.profile.set', <String, Object?>{'legalName': name}, 'My business is $name (the welcome)');
      final b = r.body;
      if (r.status == 200 && b is Map && b['status'] == 'held' && b['actionId'] is int) {
        id = b['actionId'] as int;
      } else {
        failed = b is Map && b['message'] is String ? b['message'] as String : 'I could not take that. Nothing was recorded.';
      }
    } catch (_) {
      failed = 'I could not reach the office. Nothing was recorded.';
    }
    if (!mounted) return;
    setState(() {
      _busy = false;
      _actionId = id;
      _proposed = id == null ? null : name;
      _failed = failed;
    });
  }

  Future<void> _approve() async {
    final id = _actionId;
    if (id == null || _busy) return;
    setState(() {
      _busy = true;
      _failed = null;
    });
    bool ok = false;
    try {
      ok = (await widget.api.confirm(id)).status == 200;
    } catch (_) {
      ok = false;
    }
    if (!mounted) return;
    if (ok) {
      WelcomePage.seen = true;
      if (widget.card == null) return widget.onDone();
      setState(() {
        _busy = false;
        _named = true;
      });
    } else {
      setState(() {
        _busy = false;
        _failed = 'That could not be recorded. You can try again.';
      });
    }
  }

  void _leave() {
    WelcomePage.seen = true;
    widget.onDone();
  }

  @override
  Widget build(BuildContext context) {
    final proposed = _proposed;
    return Padding(
      padding: const EdgeInsets.all(24),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, mainAxisAlignment: MainAxisAlignment.center, children: [
        if (_named) ...[
          Text('$proposed is on record.', key: const Key('welcome-named'), style: const TextStyle(fontSize: 26, fontWeight: FontWeight.w600)),
          const Padding(padding: EdgeInsets.only(top: 12, bottom: 20), child: Text('Want a business card to go with it? It is a small page with your name, logo and numbers, to send on WhatsApp. It takes a minute, or photograph the printed card you already have. You can change it whenever you like.')),
          Row(children: [
            TextButton(key: const Key('welcome-card-later'), onPressed: widget.onDone, child: const Text('Not now')),
            const Spacer(),
            FilledButton(key: const Key('welcome-card'), onPressed: _makeCard, child: const Text('Make my card')),
          ]),
        ] else ...[
        const Text("Hello. I'm The Office.", key: Key('welcome-hello'), style: TextStyle(fontSize: 26, fontWeight: FontWeight.w600)),
        const Padding(padding: EdgeInsets.only(top: 12, bottom: 20), child: Text('I keep track of your business so you do not have to. I only record what you approve.')),
        if (proposed == null) ...[
          const Text('What is your business called?', style: TextStyle(fontWeight: FontWeight.w600)),
          TextField(key: const Key('welcome-name'), controller: _name, enabled: !_busy, textInputAction: TextInputAction.done, onSubmitted: (_) => _propose(), decoration: const InputDecoration(hintText: 'For example, Zulu Interiors')),
          Padding(padding: const EdgeInsets.only(top: 12), child: Row(children: [
            TextButton(key: const Key('welcome-not-now'), onPressed: _busy ? null : _leave, child: const Text('Not now')),
            const Spacer(),
            FilledButton(key: const Key('welcome-continue'), onPressed: _busy ? null : _propose, child: Text(_busy ? 'Working…' : 'Continue')),
          ])),
        ] else ...[
          Text('Your business is called "$proposed". Is that right?', key: const Key('welcome-check'), style: const TextStyle(fontWeight: FontWeight.w600)),
          Padding(padding: const EdgeInsets.only(top: 12), child: Row(children: [
            TextButton(key: const Key('welcome-change'), onPressed: _busy ? null : () => setState(() { _proposed = null; _actionId = null; }), child: const Text('Change it')),
            const Spacer(),
            FilledButton(key: const Key('welcome-yes'), onPressed: _busy ? null : _approve, child: Text(_busy ? 'Working…' : 'Yes, that is my business')),
          ])),
        ],
        if (_failed != null) Padding(padding: const EdgeInsets.only(top: 12), child: Text(_failed!, key: const Key('welcome-failed'))),
        ],
      ]),
    );
  }
}
