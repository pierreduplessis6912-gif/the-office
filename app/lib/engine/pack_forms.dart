// THE PACK FORMS: note a lead, open a service case, register a vehicle or tool. Each fills exactly the payload the assistant would (lead.create, case.open, asset.register) and sends it to be HELD; nothing is recorded until the owner approves it in Pending.
// The engine checks the payload as it checks a sentence and its own reason is shown when it refuses. The app only trims text, turns a typed rand amount into cents (money_input.dart) and refuses what is plainly empty.
import 'package:flutter/material.dart';
import '../core/ui/day_field.dart';

import '../core/ui/approval_here.dart';
import '../core/ui/where.dart';
import '../data/where_choice.dart';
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
    final sent = await sendForm(context, widget.api, widget.capability, built.payload!, 'Added from the ${widget.title} form');
    if (!mounted) return;
    setState(() {
      _sending = false;
      _sent = sent.waiting;
      _problem = sent.problem;
    });
    if (sent.settled) Navigator.of(context).pop(true);
  }

  @override
  Widget build(BuildContext context) {
    final p = widget.keyPrefix;
    return Scaffold(
      appBar: AppBar(title: Text(widget.title)),
      body: SafeArea(
        child: _sent
            ? ListView(padding: const EdgeInsets.fromLTRB(20, 12, 20, 88), children: [
                Text('Sent', key: Key('$p-sent'), style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w600)),
                const Padding(padding: EdgeInsets.symmetric(vertical: 8), child: Text('It is waiting under Approve. Nothing is recorded until you approve it.')),
                FilledButton(key: Key('$p-done'), onPressed: () => Navigator.of(context).pop(true), child: const Text('Done')),
              ])
            : ListView(padding: const EdgeInsets.fromLTRB(20, 12, 20, 88), children: [
                ...widget.fields(() => setState(() => _problem = null)),
                if (_problem != null) Padding(padding: const EdgeInsets.only(top: 8), child: Text(_problem!, key: Key('$p-problem'), style: const TextStyle(color: Color(0xFFB3261E)))),
                Padding(padding: const EdgeInsets.only(top: 12), child: FilledButton(key: Key('$p-send'), onPressed: _sending ? null : _send, child: Text(_sending ? 'One moment…' : 'Continue'))),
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
  final _description = TextEditingController();
  final WhereChoice _site = WhereChoice();
  @override
  void dispose() { _site.dispose(); super.dispose(); }   // the search it may still be waiting for goes with it
  List<PartyEntry> _customers = <PartyEntry>[];
  PartyEntry? _customer;
  bool _loading = true, _failed = false;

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
    } catch (_) {}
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
          isExpanded: true, key: const Key('case-customer'),
          initialValue: _customer?.id,
          decoration: const InputDecoration(labelText: 'Customer', border: OutlineInputBorder()),
          items: [for (final c in _customers) DropdownMenuItem<int>(value: c.id, child: Text(c.name))],
          onChanged: (id) {
            final c = _customer = id == null ? null : _customers.firstWhere((c) => c.id == id), at = c == null ? null : Place(address: c.address, pin: c.mapPin, theirs: true);
            _site.theirs = at == null || at.none ? null : at;
            changed();
          },
        ),
        const SizedBox(height: 10),
        _field('case-description', _description, 'What is wrong', lines: 3),
        WhereField(fieldKey: const Key('case-site'), choice: _site, api: widget.api, label: 'Where (optional)', outlined: true),
      ],
      build: () {
        final c = _customer;
        if (c == null) return (payload: null, missing: 'Choose the customer first.');
        if (_description.text.trim().isEmpty || _site.problem != null) return (payload: null, missing: _site.problem ?? 'Say what is wrong first.');
        return (payload: <String, Object?>{'partyId': c.id, 'description': _description.text.trim(), ..._site.asSite}, missing: null);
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
            isExpanded: true, key: const Key('asset-kind'),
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
          DayField(key: const Key('asset-since'), controller: _since, label: 'Last serviced on', optional: true), const SizedBox(height: 10),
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


// ---- ACTIONS ON ONE RECORD (a menu on a row): each is a small form that sends one held proposal about THAT record. The record's number comes from the row the engine sent; the person supplies only the words or the choice. ----

/// A form of one or two typed fields about one record.
class TextAction extends StatefulWidget {
  final EngineApi api;
  final String keyPrefix;
  final String title;
  final String capability;
  final String idKey;
  final int recordId;
  final String textKey;
  final String textLabel;
  final bool required;
  const TextAction({super.key, required this.api, required this.keyPrefix, required this.title, required this.capability, required this.idKey, required this.recordId, required this.textKey, required this.textLabel, this.required = true});

  @override
  State<TextAction> createState() => _TextActionState();
}

class _TextActionState extends State<TextAction> {
  final _text = TextEditingController();

  @override
  Widget build(BuildContext context) => _FormShell(
        api: widget.api,
        keyPrefix: widget.keyPrefix,
        title: widget.title,
        capability: widget.capability,
        fields: (_) => [_field('${widget.keyPrefix}-text', _text, widget.textLabel, lines: 2)],
        build: () {
          final t = _text.text.trim();
          if (t.isEmpty && widget.required) return (payload: null, missing: 'Type a few words first.');
          return (payload: <String, Object?>{widget.idKey: widget.recordId, if (t.isNotEmpty) widget.textKey: t}, missing: null);
        },
      );
}

/// Moves a lead to the next stage the person picks. The engine decides whether the move is allowed.
class LeadStageAction extends StatefulWidget {
  final EngineApi api;
  final int leadId;
  const LeadStageAction({super.key, required this.api, required this.leadId});

  @override
  State<LeadStageAction> createState() => _LeadStageActionState();
}

class _LeadStageActionState extends State<LeadStageAction> {
  String? _stage;

  @override
  Widget build(BuildContext context) => _FormShell(
        api: widget.api,
        keyPrefix: 'lead-stage',
        title: 'Move a lead along',
        capability: 'lead.advance',
        fields: (changed) => [
          DropdownButtonFormField<String>(
            isExpanded: true, key: const Key('lead-stage-pick'),
            initialValue: _stage,
            decoration: const InputDecoration(labelText: 'Where is it now', border: OutlineInputBorder()),
            items: [for (final x in const <String>['new', 'contacted', 'quoted']) DropdownMenuItem<String>(value: x, child: Text(x))],
            onChanged: (v) {
              _stage = v;
              changed();
            },
          ),
        ],
        build: () => _stage == null ? (payload: null, missing: 'Choose the stage first.') : (payload: <String, Object?>{'leadId': widget.leadId, 'stage': _stage}, missing: null),
      );
}

/// Picks one party of a role (a customer for a won lead, an installer for a case) and sends it with the record's number. With [allowNone] the person may take whoever is on it off.
class PickPartyAction extends StatefulWidget {
  final EngineApi api;
  final String keyPrefix;
  final String title;
  final String capability;
  final String idKey;
  final int recordId;
  final String role;
  final String partyKey;
  final String label;
  final bool allowNone;
  const PickPartyAction({super.key, required this.api, required this.keyPrefix, required this.title, required this.capability, required this.idKey, required this.recordId, required this.role, required this.partyKey, required this.label, this.allowNone = false});

  @override
  State<PickPartyAction> createState() => _PickPartyActionState();
}

class _PickPartyActionState extends State<PickPartyAction> {
  List<PartyEntry> _people = <PartyEntry>[];
  int? _picked;
  bool _none = false;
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
      final r = await widget.api.parties(role: widget.role);
      list = parsePartyList(r.status, r.body);
    } catch (_) {
      list = null;
    }
    if (!mounted) return;
    setState(() {
      _people = (list ?? <PartyEntry>[]).where((x) => x.roles.contains(widget.role)).toList();
      _failed = list == null;
      _loading = false;
    });
  }

  @override
  Widget build(BuildContext context) {
    final p = widget.keyPrefix;
    if (_loading) return Scaffold(appBar: AppBar(title: Text(widget.title)), body: Center(child: CircularProgressIndicator(key: Key('$p-loading'))));
    if (_failed) return Scaffold(appBar: AppBar(title: Text(widget.title)), body: Center(child: Text('That list could not be read. Try again.', key: Key('$p-error'))));
    return _FormShell(
      api: widget.api,
      keyPrefix: p,
      title: widget.title,
      capability: widget.capability,
      fields: (changed) => [
        DropdownButtonFormField<int>(
          isExpanded: true, key: Key('$p-pick'),
          initialValue: _picked,
          decoration: InputDecoration(labelText: widget.label, border: const OutlineInputBorder()),
          items: [for (final x in _people) DropdownMenuItem<int>(value: x.id, child: Text(x.name))],
          onChanged: (v) {
            _picked = v;
            _none = false;
            changed();
          },
        ),
        if (widget.allowNone) TextButton(key: Key('$p-none'), onPressed: () {
          _picked = null;
          _none = true;
          changed();
        }, child: Text(_none ? 'Taking them off (tap Send)' : 'Take whoever is on it off')),
      ],
      build: () {
        if (_picked == null && !_none) return (payload: null, missing: 'Make a choice first.');
        return (payload: <String, Object?>{widget.idKey: widget.recordId, widget.partyKey: _none ? null : _picked}, missing: null);
      },
    );
  }
}

/// Records that a vehicle or tool was serviced on a day, with an optional note.
class AssetServiceAction extends StatefulWidget {
  final EngineApi api;
  final int assetId;
  final DateTime Function()? clock;
  const AssetServiceAction({super.key, required this.api, required this.assetId, this.clock});

  @override
  State<AssetServiceAction> createState() => _AssetServiceActionState();
}

class _AssetServiceActionState extends State<AssetServiceAction> {
  late final TextEditingController _on;
  final _note = TextEditingController();

  @override
  void initState() {
    super.initState();
    final d = (widget.clock ?? DateTime.now)();
    String two(int n) => n.toString().padLeft(2, '0');
    _on = TextEditingController(text: '${d.year.toString().padLeft(4, '0')}-${two(d.month)}-${two(d.day)}');
  }

  @override
  Widget build(BuildContext context) => _FormShell(
        api: widget.api,
        keyPrefix: 'asset-service',
        title: 'Record a service',
        capability: 'asset.service',
        fields: (_) => [DayField(key: const Key('asset-service-on'), controller: _on, label: 'Serviced on'), const SizedBox(height: 10), _field('asset-service-note', _note, 'Note (optional)')],
        build: () {
          final on = _on.text.trim();
          if (!RegExp(r'^\d{4}-\d{2}-\d{2}$').hasMatch(on)) return (payload: null, missing: 'Type the date as 2026-11-30.');
          return (payload: <String, Object?>{'assetId': widget.assetId, 'on': on, if (_opt(_note) != null) 'note': _opt(_note)}, missing: null);
        },
      );
}


// ---- CORRECTING A RECORD: only the boxes filled in are sent (a blank box keeps what is there); the engine checks each as when the record was made and refuses a closed record. ----

class LeadEditAction extends StatefulWidget {
  final EngineApi api;
  final int leadId;
  const LeadEditAction({super.key, required this.api, required this.leadId});
  @override
  State<LeadEditAction> createState() => _LeadEditActionState();
}

class _LeadEditActionState extends State<LeadEditAction> {
  final _name = TextEditingController(), _phone = TextEditingController(), _email = TextEditingController(), _source = TextEditingController(), _description = TextEditingController(), _estimate = TextEditingController();

  @override
  Widget build(BuildContext context) => _FormShell(
        api: widget.api,
        keyPrefix: 'lead-edit',
        title: 'Correct a lead',
        capability: 'lead.edit',
        fields: (_) => [
          const Padding(padding: EdgeInsets.only(bottom: 10), child: Text('Fill in only what is wrong. Anything left empty stays as it is.')),
          _field('lead-edit-name', _name, 'Name'),
          _field('lead-edit-phone', _phone, 'Phone', type: TextInputType.phone),
          _field('lead-edit-email', _email, 'Email', type: TextInputType.emailAddress),
          _field('lead-edit-source', _source, 'Where they came from'),
          _field('lead-edit-description', _description, 'What they want', lines: 2),
          _field('lead-edit-estimate', _estimate, 'Rough value in rand', type: TextInputType.number),
        ],
        build: () {
          int? estimate;
          if (_estimate.text.trim().isNotEmpty) {
            estimate = randToMinor(_estimate.text);
            if (estimate == null) return (payload: null, missing: 'Type the value in rand, for example 4500.');
          }
          final p = <String, Object?>{'leadId': widget.leadId, if (_opt(_name) != null) 'name': _opt(_name), if (_opt(_phone) != null) 'phone': _opt(_phone), if (_opt(_email) != null) 'email': _opt(_email), if (_opt(_source) != null) 'source': _opt(_source), if (_opt(_description) != null) 'description': _opt(_description), if (estimate != null) 'estimateMinor': estimate};
          return p.length == 1 ? (payload: null, missing: 'Fill in what is to change first.') : (payload: p, missing: null);
        },
      );
}

class CaseEditAction extends StatefulWidget {
  final EngineApi api;
  final int caseId;
  const CaseEditAction({super.key, required this.api, required this.caseId});
  @override
  State<CaseEditAction> createState() => _CaseEditActionState();
}

class _CaseEditActionState extends State<CaseEditAction> {
  final _description = TextEditingController();
  final WhereChoice _site = WhereChoice();
  @override
  void dispose() { _site.dispose(); super.dispose(); }   // the search it may still be waiting for goes with it

  @override
  Widget build(BuildContext context) => _FormShell(
        api: widget.api,
        keyPrefix: 'case-edit',
        title: 'Correct a service case',
        capability: 'case.edit',
        fields: (_) => [
          const Padding(padding: EdgeInsets.only(bottom: 10), child: Text('Fill in only what is wrong. Anything left empty stays as it is.')),
          _field('case-edit-description', _description, 'What is wrong', lines: 3),
          WhereField(fieldKey: const Key('case-edit-site'), choice: _site, api: widget.api, outlined: true),
        ],
        build: () {
          if (_site.problem != null) return (payload: null, missing: _site.problem);
          final p = <String, Object?>{'caseId': widget.caseId, if (_opt(_description) != null) 'description': _opt(_description), ..._site.asSite};
          return p.length == 1 ? (payload: null, missing: 'Fill in what is to change first.') : (payload: p, missing: null);
        },
      );
}

class AssetEditAction extends StatefulWidget {
  final EngineApi api;
  final int assetId;
  const AssetEditAction({super.key, required this.api, required this.assetId});
  @override
  State<AssetEditAction> createState() => _AssetEditActionState();
}

class _AssetEditActionState extends State<AssetEditAction> {
  final _name = TextEditingController(), _identifier = TextEditingController(), _every = TextEditingController();
  String? _kind;

  @override
  Widget build(BuildContext context) => _FormShell(
        api: widget.api,
        keyPrefix: 'asset-edit',
        title: 'Correct a vehicle or tool',
        capability: 'asset.edit',
        fields: (changed) => [
          const Padding(padding: EdgeInsets.only(bottom: 10), child: Text('Fill in only what is wrong. Anything left empty stays as it is.')),
          _field('asset-edit-name', _name, 'Name'),
          DropdownButtonFormField<String>(
            isExpanded: true, key: const Key('asset-edit-kind'),
            initialValue: _kind,
            decoration: const InputDecoration(labelText: 'Kind (leave to keep)', border: OutlineInputBorder()),
            items: [for (final k in const <String>['vehicle', 'machine', 'tool', 'other']) DropdownMenuItem<String>(value: k, child: Text(k))],
            onChanged: (k) {
              _kind = k;
              changed();
            },
          ),
          const SizedBox(height: 10),
          _field('asset-edit-identifier', _identifier, 'Registration or serial number'),
          _field('asset-edit-every', _every, 'Service every how many days', type: TextInputType.number),
        ],
        build: () {
          int? every;
          if (_every.text.trim().isNotEmpty) {
            every = int.tryParse(_every.text.trim());
            if (every == null || every < 1 || every > 3650) return (payload: null, missing: 'Type a whole number of days, from 1 to 3650.');
          }
          final p = <String, Object?>{'assetId': widget.assetId, if (_opt(_name) != null) 'name': _opt(_name), if (_kind != null) 'kind': _kind, if (_opt(_identifier) != null) 'identifier': _opt(_identifier), if (every != null) 'serviceEveryDays': every};
          return p.length == 1 ? (payload: null, missing: 'Fill in what is to change first.') : (payload: p, missing: null);
        },
      );
}
