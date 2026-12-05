// THE PACK FORMS: note a lead, open a service case, register a vehicle or tool. Each fills exactly the payload the assistant would (lead.create, case.open, asset.register) and sends it to be HELD; nothing is recorded until the owner approves it in Pending.
// The engine checks the payload as it checks a sentence and its own reason is shown when it refuses. The app only trims text, turns a typed rand amount into cents (money_input.dart) and refuses what is plainly empty.
import 'package:flutter/material.dart';

import '../slice_model.dart' show parseProposal;
import 'assistant_model.dart' show PartyEntry, parsePartyList;
import 'engine_api.dart';
import 'money_input.dart';

/// Sends one payload to be held and shows the outcome: sent for approval, or the engine's own reason. [build] makes the payload from what was typed, or says what is missing (a plain mistake is never sent).
class _FormShell extends StatefulWidget {
  final EngineApi api;
  final String keyPrefix;
  final String title;
  final String capability;
  final List<Widget> Function(void Function() changed) fields;
  final ({Map<String, Object?>? payload, String? missing}) Function() build;
  const _FormShell({required this.api, required this.keyPrefix, required this.title, required this.capability, required this.fields, required this.build});

  @override
  State<_FormShell> createState() => _FormShellState();
}

class _FormShellState extends State<_FormShell> {
  bool _sending = false;
  bool _sent = false;
  String? _problem;

  Future<void> _send() async {
    final built = widget.build();
    if (built.payload == null) return setState(() => _problem = built.missing ?? 'Something is missing.');
    setState(() {
      _sending = true;
      _problem = null;
    });
    String? problem;
    var held = false;
    try {
      final r = await widget.api.propose(widget.capability, built.payload!, 'Added from the ${widget.title} form');
      final p = parseProposal(r.status, r.body);
      held = p.held;
      if (!held) problem = p.message ?? 'That could not be sent. Try again.';
    } catch (_) {
      problem = 'That could not be sent. Try again.';
    }
    if (!mounted) return;
    setState(() {
      _sending = false;
      _sent = held;
      _problem = problem;
    });
  }

  @override
  Widget build(BuildContext context) {
    final p = widget.keyPrefix;
    return Scaffold(
      appBar: AppBar(title: Text(widget.title)),
      body: SafeArea(
        child: _sent
            ? ListView(padding: const EdgeInsets.all(12), children: [
                Text('Sent for approval', key: Key('$p-sent'), style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w600)),
                const Padding(padding: EdgeInsets.symmetric(vertical: 8), child: Text('It is waiting in Pending. Nothing is recorded until you approve it.')),
                FilledButton(key: Key('$p-done'), onPressed: () => Navigator.of(context).pop(true), child: const Text('Done')),
              ])
            : ListView(padding: const EdgeInsets.all(12), children: [
                ...widget.fields(() => setState(() => _problem = null)),
                if (_problem != null) Padding(padding: const EdgeInsets.only(top: 8), child: Text(_problem!, key: Key('$p-problem'), style: const TextStyle(color: Color(0xFFB3261E)))),
                Padding(padding: const EdgeInsets.only(top: 12), child: FilledButton(key: Key('$p-send'), onPressed: _sending ? null : _send, child: Text(_sending ? 'Sending…' : 'Send for approval'))),
              ]),
      ),
    );
  }
}

Widget _field(String key, TextEditingController c, String label, {TextInputType? type, int lines = 1}) =>
    Padding(padding: const EdgeInsets.only(bottom: 10), child: TextField(key: Key(key), controller: c, keyboardType: type, minLines: lines, maxLines: lines, decoration: InputDecoration(labelText: label, border: const OutlineInputBorder())));

String? _opt(TextEditingController c) => c.text.trim().isEmpty ? null : c.text.trim();

class LeadForm extends StatefulWidget {
  final EngineApi api;
  const LeadForm({super.key, required this.api});
  @override
  State<LeadForm> createState() => _LeadFormState();
}

class _LeadFormState extends State<LeadForm> {
  final _name = TextEditingController(), _phone = TextEditingController(), _email = TextEditingController(), _source = TextEditingController(), _description = TextEditingController(), _estimate = TextEditingController();

  @override
  Widget build(BuildContext context) => _FormShell(
        api: widget.api,
        keyPrefix: 'lead-form',
        title: 'Note a lead',
        capability: 'lead.create',
        fields: (_) => [
          _field('lead-name', _name, 'Their name'),
          _field('lead-phone', _phone, 'Phone (optional)', type: TextInputType.phone),
          _field('lead-email', _email, 'Email (optional)', type: TextInputType.emailAddress),
          _field('lead-source', _source, 'Where they came from (optional)'),
          _field('lead-description', _description, 'What they want (optional)', lines: 2),
          _field('lead-estimate', _estimate, 'Rough value in rand (optional)', type: TextInputType.number),
        ],
        build: () {
          final name = _name.text.trim();
          if (name.isEmpty) return (payload: null, missing: 'Type the person\'s name first.');
          int? estimate;
          if (_estimate.text.trim().isNotEmpty) {
            estimate = randToMinor(_estimate.text);
            if (estimate == null) return (payload: null, missing: 'Type the value in rand, for example 4500.');
          }
          return (
            payload: <String, Object?>{'name': name, if (_opt(_phone) != null) 'phone': _opt(_phone), if (_opt(_email) != null) 'email': _opt(_email), if (_opt(_source) != null) 'source': _opt(_source), if (_opt(_description) != null) 'description': _opt(_description), if (estimate != null) 'estimateMinor': estimate},
            missing: null
          );
        },
      );
}

class CaseForm extends StatefulWidget {
  final EngineApi api;
  const CaseForm({super.key, required this.api});
  @override
  State<CaseForm> createState() => _CaseFormState();
}

class _CaseFormState extends State<CaseForm> {
  final _description = TextEditingController(), _site = TextEditingController();
  List<PartyEntry> _customers = <PartyEntry>[];
  PartyEntry? _customer;
  bool _loading = true;
  bool _failed = false;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    List<PartyEntry>? list;
    try {
      final r = await widget.api.parties(role: 'customer');
      list = parsePartyList(r.status, r.body);
    } catch (_) {
      list = null;
    }
    if (!mounted) return;
    setState(() {
      _customers = (list ?? <PartyEntry>[]).where((x) => x.isCustomer).toList();
      _failed = list == null;
      _loading = false;
    });
  }

  @override
  Widget build(BuildContext context) {
    if (_loading) return Scaffold(appBar: AppBar(title: const Text('Open a service case')), body: const Center(child: CircularProgressIndicator(key: Key('case-form-loading'))));
    if (_failed) return Scaffold(appBar: AppBar(title: const Text('Open a service case')), body: const Center(child: Text('The customers could not be read. Try again.', key: Key('case-form-error'))));
    return _FormShell(
      api: widget.api,
      keyPrefix: 'case-form',
      title: 'Open a service case',
      capability: 'case.open',
      fields: (changed) => [
        DropdownButtonFormField<int>(
          key: const Key('case-customer'),
          initialValue: _customer?.id,
          decoration: const InputDecoration(labelText: 'Customer', border: OutlineInputBorder()),
          items: [for (final c in _customers) DropdownMenuItem<int>(value: c.id, child: Text(c.name))],
          onChanged: (id) {
            _customer = id == null ? null : _customers.firstWhere((c) => c.id == id);
            changed();
          },
        ),
        const SizedBox(height: 10),
        _field('case-description', _description, 'What is wrong', lines: 3),
        _field('case-site', _site, 'Site address (optional)'),
      ],
      build: () {
        final c = _customer;
        if (c == null) return (payload: null, missing: 'Choose the customer first.');
        if (_description.text.trim().isEmpty) return (payload: null, missing: 'Say what is wrong first.');
        return (payload: <String, Object?>{'partyId': c.id, 'description': _description.text.trim(), if (_opt(_site) != null) 'siteAddress': _opt(_site)}, missing: null);
      },
    );
  }
}

class AssetForm extends StatefulWidget {
  final EngineApi api;
  const AssetForm({super.key, required this.api});
  @override
  State<AssetForm> createState() => _AssetFormState();
}

class _AssetFormState extends State<AssetForm> {
  static const _kinds = <String>['vehicle', 'machine', 'tool', 'other'];
  final _name = TextEditingController(), _identifier = TextEditingController(), _every = TextEditingController(), _since = TextEditingController();
  String _kind = 'vehicle';

  @override
  Widget build(BuildContext context) => _FormShell(
        api: widget.api,
        keyPrefix: 'asset-form',
        title: 'Register a vehicle or tool',
        capability: 'asset.register',
        fields: (changed) => [
          _field('asset-name', _name, 'Name, for example the Hilux'),
          DropdownButtonFormField<String>(
            key: const Key('asset-kind'),
            initialValue: _kind,
            decoration: const InputDecoration(labelText: 'Kind', border: OutlineInputBorder()),
            items: [for (final k in _kinds) DropdownMenuItem<String>(value: k, child: Text(k))],
            onChanged: (k) {
              _kind = k ?? _kind;
              changed();
            },
          ),
          const SizedBox(height: 10),
          _field('asset-identifier', _identifier, 'Registration or serial number (optional)'),
          _field('asset-every', _every, 'Service every how many days (optional)', type: TextInputType.number),
          _field('asset-since', _since, 'Last serviced on, as 2026-11-30 (optional)'),
        ],
        build: () {
          final name = _name.text.trim();
          if (name.isEmpty) return (payload: null, missing: 'Type its name first.');
          int? every;
          if (_every.text.trim().isNotEmpty) {
            every = int.tryParse(_every.text.trim());
            if (every == null || every < 1 || every > 3650) return (payload: null, missing: 'Type a whole number of days, from 1 to 3650.');
          }
          final since = _since.text.trim();
          if (since.isNotEmpty && !RegExp(r'^\d{4}-\d{2}-\d{2}$').hasMatch(since)) return (payload: null, missing: 'Type the date as 2026-11-30.');
          return (payload: <String, Object?>{'name': name, 'kind': _kind, if (_opt(_identifier) != null) 'identifier': _opt(_identifier), if (every != null) 'serviceEveryDays': every, if (since.isNotEmpty) 'since': since}, missing: null);
        },
      );
}
