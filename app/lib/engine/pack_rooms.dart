// THE PACK ROOMS: the inbox, leads, service cases, vehicles and tools, and who is off. Each only READS what the engine works out (GET /engine/inbox, /leads, /cases, /assets, /capacity) and shows it in the engine's own order with the engine's own words;
// nothing here computes a stage, a due date or a clash, and nothing here changes anything (every change is a held action, made by voice or from a form and approved in Pending). A room says plainly when it is empty and when it could not be read.
import 'dart:typed_data';

import 'package:flutter/material.dart';

import '../slice_model.dart' show randFromMinor;
import 'assistant_model.dart' show PartyEntry, parsePartyList;
import 'engine_api.dart';
import 'pack_forms.dart';
import 'voice_player.dart';

class PackFile {
  final String name, mime;
  final int size;
  const PackFile(this.name, this.mime, this.size);
  bool get isImage => mime.startsWith('image/');
  String get sizeText => size >= 1000000 ? '${(size / 1000000).toStringAsFixed(1)} MB' : '${(size / 1000).ceil()} KB';
}

class PackRow {
  final String title;
  final String detail;
  final String tag;
  final bool warn;
  /// The customer this row belongs to, when the engine says so: tapping the row opens how that customer is doing.
  final int? partyId;
  /// An inbound message nobody has matched: tapping it asks which customer it belongs to.
  final int? matchMessageId;
  /// The record's own number, for the actions in its menu.
  final int? recordId;
  /// What a kept file is, when the message has one: 'photo' or 'voice'.
  final String? fileKind;
  /// What came attached to an email and was kept (name, type, size), in order: attachment number k is `files[k]`.
  final List<PackFile> files;
  const PackRow(this.title, this.detail, {this.tag = '', this.warn = false, this.partyId, this.matchMessageId, this.recordId, this.fileKind, this.files = const <PackFile>[]});
}

class PackView {
  final List<PackRow> rows;
  final String summary;
  final bool truncated;
  const PackView(this.rows, {this.summary = '', this.truncated = false});
}

Map<String, Object?>? _result(int status, Object? body) {
  if (status != 200 || body is! Map || body['status'] != 'ok') return null;
  final result = body['result'];
  if (result is! Map) return null;
  return Map<String, Object?>.from(result);
}

List<Map<String, Object?>> _maps(Object? v) {
  if (v is! List) return <Map<String, Object?>>[];
  final out = <Map<String, Object?>>[];
  for (final item in v) {
    if (item is Map) out.add(Map<String, Object?>.from(item));
  }
  return out;
}

String _s(Object? v) => v is String ? v.trim() : '';
int? _i(Object? v) => v is int ? v : (v is num && v == v.roundToDouble() ? v.toInt() : null);
String _cut(String text, int max) => text.length <= max ? text : '${text.substring(0, max - 1)}…';
String _join(List<String> parts) => parts.where((p) => p.isNotEmpty).join(' · ');

/// The inbox: what came in, newest first as the engine sends it; a message nobody has matched says so.
PackView? parseInbox(int status, Object? body) {
  final r = _result(status, body);
  if (r == null) return null;
  final rows = <PackRow>[];
  for (final m in _maps(r['messages'])) {
    final text = _s(m['body']);
    if (text.isEmpty) continue;
    final who = _s(m['fromName']).isNotEmpty ? _s(m['fromName']) : (_s(m['fromAddress']).isNotEmpty ? _s(m['fromAddress']) : 'Someone');
    final matched = m['match'] is Map;
    final incoming = _s(m['direction']) != 'out';
    rows.add(PackRow(who, _cut(text, 160), tag: matched ? _s(m['channel']) : (incoming ? 'Waiting for you' : _s(m['channel'])), warn: !matched && incoming, partyId: matched ? _i((m['match'] as Map)['partyId']) : null, recordId: ((_s(m['channel']) == 'photo' || _s(m['channel']) == 'voice') && _i(m['captureId']) != null) || _files(m['files']).isNotEmpty ? _i(m['id']) : null, files: _files(m['files']), fileKind: _i(m['captureId']) == null ? null : (_s(m['channel']) == 'photo' ? 'photo' : (_s(m['channel']) == 'voice' ? 'voice' : null)), matchMessageId: !matched && incoming ? _i(m['id']) : null));
  }
  final waiting = _i(r['unmatchedCount']) ?? 0;
  return PackView(rows, summary: waiting > 0 ? '$waiting waiting to be matched to a customer' : '', truncated: r['truncated'] == true);
}

/// Open leads and where the pipeline stands.
PackView? parseLeads(int status, Object? body) {
  final r = _result(status, body);
  if (r == null) return null;
  final rows = <PackRow>[];
  for (final l in _maps(r['leads'])) {
    final name = _s(l['name']);
    if (name.isEmpty) continue;
    final estimate = _i(l['estimateMinor']);
    rows.add(PackRow(name, _join([_s(l['description']), _s(l['source']), estimate == null ? '' : randFromMinor(estimate)]), tag: _s(l['stage']), recordId: _i(l['id'])));
  }
  final pipeline = r['pipeline'];
  var summary = '';
  if (pipeline is Map) {
    final parts = <String>[];
    for (final stage in const ['new', 'contacted', 'quoted']) {
      final p = pipeline[stage];
      if (p is Map) parts.add('$stage ${_i(p['count']) ?? 0}');
    }
    summary = parts.join(' · ');
  }
  return PackView(rows, summary: summary, truncated: r['truncated'] == true);
}

/// Open service cases, the oldest first as the engine sends them; one with nobody on it is marked.
PackView? parseCases(int status, Object? body) {
  final r = _result(status, body);
  if (r == null) return null;
  final rows = <PackRow>[];
  for (final c in _maps(r['cases'])) {
    final description = _s(c['description']);
    if (description.isEmpty) continue;
    final assignee = _s(c['assigneeName']);
    final days = _i(c['daysOpen']);
    rows.add(PackRow(_s(c['partyName']).isEmpty ? 'A customer' : _s(c['partyName']), _join([_cut(description, 120), assignee.isEmpty ? 'nobody is on it' : assignee, days == null ? '' : '$days days open']), tag: 'open', warn: assignee.isEmpty, partyId: _i(c['partyId']), recordId: _i(c['id'])));
  }
  return PackView(rows, truncated: r['truncated'] == true);
}

/// Vehicles, machines and tools with their next service as the engine worked it out.
PackView? parseAssets(int status, Object? body) {
  final r = _result(status, body);
  if (r == null) return null;
  final rows = <PackRow>[];
  for (final a in _maps(r['assets'])) {
    final name = _s(a['name']);
    if (name.isEmpty) continue;
    final state = _s(a['serviceState']);
    final due = _s(a['nextServiceDue']);
    final days = _i(a['daysToService']);
    final String when = switch (state) {
      'overdue' => due.isEmpty ? 'Service overdue' : 'Service was due $due',
      'due_soon' => due.isEmpty ? 'Service due soon' : 'Service due $due${days == null ? '' : ' (in $days days)'}',
      'ok' => due.isEmpty ? '' : 'Next service $due',
      _ => 'No service schedule',
    };
    rows.add(PackRow(name, _join([_s(a['identifier']), when]), tag: _s(a['kind']), warn: state == 'overdue' || state == 'due_soon', recordId: _i(a['id'])));
  }
  return PackView(rows, truncated: r['truncated'] == true);
}

/// Who is off and what clashes in the days ahead: a clash is shown, never fixed.
PackView? parseCapacity(int status, Object? body) {
  final r = _result(status, body);
  if (r == null) return null;
  final rows = <PackRow>[];
  final conflicts = _maps(r['conflicts']);
  for (final c in conflicts) {
    final kind = _s(c['kind']);
    rows.add(PackRow('${_s(c['installer'])} on ${_s(c['date'])}', kind == 'off_but_booked' ? 'Booked on a day off' : 'Two jobs on one day', tag: 'clash', warn: true));
  }
  for (final p in _maps(r['installers'])) {
    for (final t in _maps(p['timeOff'])) {
      final from = _s(t['from']);
      final to = _s(t['to']);
      rows.add(PackRow(_s(p['name']), _join([from == to ? 'Off on $from' : 'Off $from to $to', _s(t['note'])]), tag: 'off'));
    }
  }
  final unassigned = _maps(r['unassigned']).length;
  return PackView(rows, summary: _join([conflicts.isEmpty ? '' : '${conflicts.length} clash${conflicts.length == 1 ? '' : 'es'}', unassigned == 0 ? '' : '$unassigned dated job${unassigned == 1 ? '' : 's'} with nobody on them']));
}

/// One thing the person can do about a row: a label and the small form it opens (which only sends a proposal to be held).
class PackAction {
  final String label;
  final Widget Function(EngineApi api, PackRow row) form;
  const PackAction(this.label, this.form);
}

class PackRoom extends StatefulWidget {
  final EngineApi api;
  final String keyPrefix;
  final String path;
  final PackView? Function(int status, Object? body) parse;
  final String emptyText;
  final String failedText;
  /// An add form this room offers (a lead, a case, a vehicle): the form only sends a proposal to be held.
  final String? addLabel;
  final Widget Function(EngineApi api)? addForm;
  /// What can be done about one row (its menu); empty or null for none.
  final List<PackAction> Function(PackRow row)? actions;
  const PackRoom({super.key, required this.api, required this.keyPrefix, required this.path, required this.parse, required this.emptyText, required this.failedText, this.addLabel, this.addForm, this.actions});

  @override
  State<PackRoom> createState() => _PackRoomState();
}

class _PackRoomState extends State<PackRoom> {
  PackView? _view;
  bool _loading = true;
  bool _failed = false;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _failed = false;
    });
    PackView? parsed;
    try {
      final response = await widget.api.read(widget.path);
      parsed = widget.parse(response.status, response.body);
    } catch (_) {
      parsed = null;
    }
    if (!mounted) return;
    setState(() {
      _view = parsed;
      _failed = parsed == null;
      _loading = false;
    });
  }

  /// The person says whose message this is. Nothing is guessed: the choice is theirs, and the engine records it as made by a person.
  Future<void> _match(int messageId) async {
    var customers = <PartyEntry>[];
    try {
      final r = await widget.api.parties(role: 'customer');
      customers = (parsePartyList(r.status, r.body) ?? <PartyEntry>[]).where((x) => x.isCustomer).toList();
    } catch (_) {
      customers = <PartyEntry>[];
    }
    if (!mounted) return;
    final chosen = await showDialog<int>(context: context, builder: (c) => SimpleDialog(title: const Text('Whose message is this?'), children: [
      if (customers.isEmpty) const Padding(padding: EdgeInsets.all(16), child: Text('There are no customers to choose from yet.', key: Key('match-none'))),
      for (final x in customers) SimpleDialogOption(key: Key('match-customer-${x.id}'), onPressed: () => Navigator.pop(c, x.id), child: Text(x.name)),
    ]));
    if (chosen == null || !mounted) return;
    String? problem;
    try {
      final r = await widget.api.matchMessage(messageId: messageId, partyId: chosen);
      if (r.status != 200) problem = (r.body is Map && (r.body as Map)['message'] is String) ? (r.body as Map)['message'] as String : 'That could not be matched.';
    } catch (_) {
      problem = 'That could not be matched.';
    }
    if (!mounted) return;
    if (problem != null) ScaffoldMessenger.of(context).showSnackBar(SnackBar(key: const Key('match-problem'), content: Text(problem)));
    await _load();
  }

  Future<void> _act(PackRow row, PackAction a) async {
    final done = await Navigator.of(context).push<bool>(MaterialPageRoute<bool>(builder: (_) => a.form(widget.api, row)));
    if (done == true && mounted) await _load();
  }

  Widget? _trailing(PackRow row, int i) {
    final tag = row.tag.isEmpty ? null : Text(row.tag, style: const TextStyle(fontSize: 12, color: Color(0xFF8A8A90)));
    final list = widget.actions == null || row.recordId == null ? const <PackAction>[] : widget.actions!(row);
    if (list.isEmpty) return tag;
    return Row(mainAxisSize: MainAxisSize.min, children: [
      if (tag != null) tag,
      PopupMenuButton<int>(
        key: Key('${widget.keyPrefix}-menu-$i'),
        onSelected: (k) => _act(row, list[k]),
        itemBuilder: (_) => [for (var k = 0; k < list.length; k++) PopupMenuItem<int>(key: Key('${widget.keyPrefix}-action-$i-$k'), value: k, child: Text(list[k].label))],
      ),
    ]);
  }

  Widget _addButton() => Padding(
        padding: const EdgeInsets.fromLTRB(12, 8, 12, 0),
        child: Align(alignment: Alignment.centerLeft, child: OutlinedButton.icon(key: Key('${widget.keyPrefix}-add'), onPressed: () => Navigator.of(context).push(MaterialPageRoute<bool>(builder: (_) => widget.addForm!(widget.api))), icon: const Icon(Icons.add), label: Text(widget.addLabel!))),
      );

  @override
  Widget build(BuildContext context) {
    if (widget.addForm == null || widget.addLabel == null) return _body(context);
    return Column(children: [_addButton(), Expanded(child: _body(context))]);
  }

  Widget _body(BuildContext context) {
    final p = widget.keyPrefix;
    if (_loading) return Center(child: CircularProgressIndicator(key: Key('$p-loading')));
    final view = _view;
    if (_failed || view == null) {
      return Center(
        child: Column(mainAxisSize: MainAxisSize.min, children: [
          Text(widget.failedText, key: Key('$p-failed')),
          TextButton(key: Key('$p-retry'), onPressed: _load, child: const Text('Try again')),
        ]),
      );
    }
    if (view.rows.isEmpty) return Center(child: Text(widget.emptyText, key: Key('$p-empty')));
    return RefreshIndicator(
      onRefresh: _load,
      child: ListView(padding: const EdgeInsets.all(12), children: [
        if (view.summary.isNotEmpty) Padding(padding: const EdgeInsets.only(bottom: 8), child: Text(view.summary, key: Key('$p-summary'), style: const TextStyle(fontSize: 13, color: Color(0xFF8A8A90)))),
        for (var i = 0; i < view.rows.length; i++)
          Card(
            key: Key('$p-row-$i'),
            child: ListTile(
              leading: Icon(view.rows[i].warn ? Icons.error_outline : Icons.circle_outlined, color: view.rows[i].warn ? const Color(0xFFB3261E) : const Color(0xFF8A8A90)),
              title: Text(view.rows[i].title, style: const TextStyle(fontWeight: FontWeight.w600)),
              subtitle: view.rows[i].detail.isEmpty ? null : Text(view.rows[i].detail),
              trailing: _trailing(view.rows[i], i),
              onTap: view.rows[i].matchMessageId != null ? () => _match(view.rows[i].matchMessageId!) : view.rows[i].partyId == null ? null : () => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => PartyOverviewPage(api: widget.api, partyId: view.rows[i].partyId!, name: view.rows[i].title))),
            ),
          ),
        if (view.truncated) Padding(padding: const EdgeInsets.all(8), child: Text('Showing the first part of the list.', key: Key('$p-truncated'), style: const TextStyle(fontSize: 12, color: Color(0xFF8A8A90)))),
      ]),
    );
  }
}

class InboxRoom extends StatelessWidget {
  final EngineApi api;
  const InboxRoom({super.key, required this.api});
  @override
  Widget build(BuildContext context) => PackRoom(api: api, keyPrefix: 'inbox', path: '/engine/inbox', parse: parseInbox, emptyText: 'No messages yet.', failedText: 'I could not read the inbox.', actions: (row) => [for (final (k, f) in row.files.indexed) PackAction(f.isImage ? 'See ${f.name}' : '${f.name} (${f.sizeText})', (api, r) => f.isImage ? MessageFilePage(api: api, messageId: r.recordId!, title: f.name, file: k) : MessageAttachmentPage(file: f)), if (row.files.isEmpty) row.fileKind == 'voice' ? PackAction('Play the voice note', (api, r) => MessageVoicePage(api: api, messageId: r.recordId!, title: r.title)) : PackAction('See the photo', (api, r) => MessageFilePage(api: api, messageId: r.recordId!, title: r.title))]);
}

class LeadsRoom extends StatelessWidget {
  final EngineApi api;
  const LeadsRoom({super.key, required this.api});
  @override
  Widget build(BuildContext context) => PackRoom(api: api, keyPrefix: 'leads', path: '/engine/leads?status=open', parse: parseLeads, emptyText: 'No open leads.', failedText: 'I could not read the leads.', addLabel: 'Note a lead', addForm: (a) => LeadForm(api: a), actions: (r) => [
        PackAction('History', (a, row) => HistoryPage(api: a, kind: 'lead', id: row.recordId!, name: row.title)),
        PackAction('Correct details', (a, row) => LeadEditAction(api: a, leadId: row.recordId!)),
        PackAction('Move along', (a, row) => LeadStageAction(api: a, leadId: row.recordId!)),
        PackAction('Won: became a customer', (a, row) => PickPartyAction(api: a, keyPrefix: 'lead-win', title: 'A lead became a customer', capability: 'lead.win', idKey: 'leadId', recordId: row.recordId!, role: 'customer', partyKey: 'partyId', label: 'Which customer')),
        PackAction('Did not go ahead', (a, row) => TextAction(api: a, keyPrefix: 'lead-lose', title: 'A lead did not go ahead', capability: 'lead.lose', idKey: 'leadId', recordId: row.recordId!, textKey: 'reason', textLabel: 'Why not')),
      ]);
}

class CasesRoom extends StatelessWidget {
  final EngineApi api;
  const CasesRoom({super.key, required this.api});
  @override
  Widget build(BuildContext context) => PackRoom(api: api, keyPrefix: 'cases', path: '/engine/cases?status=open', parse: parseCases, emptyText: 'No open service cases.', failedText: 'I could not read the service cases.', addLabel: 'Open a service case', addForm: (a) => CaseForm(api: a), actions: (r) => [
        PackAction('History', (a, row) => HistoryPage(api: a, kind: 'case', id: row.recordId!, name: row.title)),
        PackAction('Correct details', (a, row) => CaseEditAction(api: a, caseId: row.recordId!)),
        PackAction('Put someone on it', (a, row) => PickPartyAction(api: a, keyPrefix: 'case-assign', title: 'Put someone on a case', capability: 'case.assign', idKey: 'caseId', recordId: row.recordId!, role: 'installer', partyKey: 'assigneeId', label: 'Who', allowNone: true)),
        PackAction('Resolve', (a, row) => TextAction(api: a, keyPrefix: 'case-resolve', title: 'Resolve a service case', capability: 'case.resolve', idKey: 'caseId', recordId: row.recordId!, textKey: 'resolution', textLabel: 'What was done')),
      ]);
}

class AssetsRoom extends StatelessWidget {
  final EngineApi api;
  const AssetsRoom({super.key, required this.api});
  @override
  Widget build(BuildContext context) => PackRoom(api: api, keyPrefix: 'assets', path: '/engine/assets', parse: parseAssets, emptyText: 'No vehicles or tools registered.', failedText: 'I could not read the vehicles and tools.', addLabel: 'Register a vehicle or tool', addForm: (a) => AssetForm(api: a), actions: (r) => [
        PackAction('History', (a, row) => HistoryPage(api: a, kind: 'asset', id: row.recordId!, name: row.title)),
        PackAction('Correct details', (a, row) => AssetEditAction(api: a, assetId: row.recordId!)),
        PackAction('Record a service', (a, row) => AssetServiceAction(api: a, assetId: row.recordId!)),
        PackAction('Retire', (a, row) => TextAction(api: a, keyPrefix: 'asset-retire', title: 'Retire a vehicle or tool', capability: 'asset.retire', idKey: 'assetId', recordId: row.recordId!, textKey: 'reason', textLabel: 'Why')),
      ]);
}

class CapacityRoom extends StatelessWidget {
  final EngineApi api;
  const CapacityRoom({super.key, required this.api});
  @override
  Widget build(BuildContext context) => PackRoom(api: api, keyPrefix: 'capacity', path: '/engine/capacity', parse: parseCapacity, emptyText: 'Nobody is off and nothing clashes in the next two weeks.', failedText: 'I could not read who is off.');
}


/// How one customer is doing, as the engine worked it out in ONE answer (GET /engine/overview?party=ID): what they owe, open quotations, open jobs and cases, the latest messages. Only what the engine sent is shown, and a section the person may not read is simply absent.
class PartyOverview {
  final String name;
  final List<String> lines;
  const PartyOverview(this.name, this.lines);
}

PartyOverview? parseOverview(int status, Object? body) {
  final r = _result(status, body);
  if (r == null) return null;
  final party = r['party'];
  final name = party is Map ? _s(party['name']) : '';
  if (name.isEmpty) return null;
  final lines = <String>[];
  final money = r['money'];
  if (money is Map && money['owing'] is Map) {
    final owing = _i((money['owing'] as Map)['minor']) ?? 0;
    lines.add(owing > 0 ? 'Owes ${randFromMinor(owing)}' : 'Owes nothing');
  }
  final quotations = r['quotations'];
  if (quotations is Map) lines.add('${_i(quotations['openCount']) ?? 0} open quotation${(_i(quotations['openCount']) ?? 0) == 1 ? '' : 's'}');
  final jobs = r['jobs'];
  if (jobs is Map) {
    lines.add('${_i(jobs['openCount']) ?? 0} open job${(_i(jobs['openCount']) ?? 0) == 1 ? '' : 's'}');
    for (final j in _maps(jobs['open'])) {
      final d = _s(j['description']);
      if (d.isNotEmpty) lines.add('  ${_cut(d, 100)}${_s(j['scheduledOn']).isEmpty ? '' : ' · ${_s(j['scheduledOn'])}'}');
    }
  }
  final cases = r['cases'];
  if (cases is Map) {
    lines.add('${_i(cases['openCount']) ?? 0} open service case${(_i(cases['openCount']) ?? 0) == 1 ? '' : 's'}');
    for (final c in _maps(cases['open'])) {
      final d = _s(c['description']);
      if (d.isNotEmpty) lines.add('  ${_cut(d, 100)}');
    }
  }
  final messages = r['messages'];
  if (messages is Map) {
    for (final m in _maps(messages['latest'])) {
      final p = _s(m['preview']);
      if (p.isNotEmpty) lines.add('${_s(m['direction']) == 'out' ? 'You' : 'They'}: ${_cut(p, 120)}');
    }
  }
  return PartyOverview(name, lines);
}

class PartyOverviewPage extends StatefulWidget {
  final EngineApi api;
  final int partyId;
  final String name;
  const PartyOverviewPage({super.key, required this.api, required this.partyId, required this.name});

  @override
  State<PartyOverviewPage> createState() => _PartyOverviewPageState();
}

class _PartyOverviewPageState extends State<PartyOverviewPage> {
  PartyOverview? _view;
  bool _loading = true;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    PartyOverview? parsed;
    try {
      final response = await widget.api.read('/engine/overview?party=${widget.partyId}');
      parsed = parseOverview(response.status, response.body);
    } catch (_) {
      parsed = null;
    }
    if (!mounted) return;
    setState(() {
      _view = parsed;
      _loading = false;
    });
  }

  @override
  Widget build(BuildContext context) {
    final view = _view;
    return Scaffold(
      appBar: AppBar(title: Text(view?.name ?? widget.name)),
      body: _loading
          ? const Center(child: CircularProgressIndicator(key: Key('overview-loading')))
          : view == null
              ? Center(child: Column(mainAxisSize: MainAxisSize.min, children: [
                  const Text('This could not be loaded.', key: Key('overview-failed')),
                  TextButton(key: const Key('overview-retry'), onPressed: () {
                    setState(() => _loading = true);
                    _load();
                  }, child: const Text('Try again')),
                ]))
              : ListView(key: const Key('overview-list'), padding: const EdgeInsets.all(16), children: [for (final l in view.lines) Padding(padding: const EdgeInsets.symmetric(vertical: 3), child: Text(l))]),
    );
  }
}


/// Everything the engine recorded about one lead, case or vehicle, oldest first, in the engine's own words (GET /engine/history). The app only displays it.
class HistoryEntry {
  final String when;
  final String by;
  final String text;
  const HistoryEntry(this.when, this.by, this.text);
}

List<HistoryEntry>? parseHistory(int status, Object? body) {
  final r = _result(status, body);
  if (r == null) return null;
  final out = <HistoryEntry>[];
  for (final e in _maps(r['entries'])) {
    final text = _s(e['text']);
    if (text.isEmpty) continue;
    final at = _s(e['at']);
    out.add(HistoryEntry(at.length >= 10 ? at.substring(0, 10) : at, _s(e['by']), text));
  }
  return out;
}

class HistoryPage extends StatefulWidget {
  final EngineApi api;
  final String kind;
  final int id;
  final String name;
  const HistoryPage({super.key, required this.api, required this.kind, required this.id, required this.name});

  @override
  State<HistoryPage> createState() => _HistoryPageState();
}

class _HistoryPageState extends State<HistoryPage> {
  List<HistoryEntry>? _entries;
  bool _loading = true;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    List<HistoryEntry>? parsed;
    try {
      final r = await widget.api.read('/engine/history?kind=${widget.kind}&id=${widget.id}');
      parsed = parseHistory(r.status, r.body);
    } catch (_) {
      parsed = null;
    }
    if (!mounted) return;
    setState(() {
      _entries = parsed;
      _loading = false;
    });
  }

  @override
  Widget build(BuildContext context) {
    final entries = _entries;
    return Scaffold(
      appBar: AppBar(title: Text(widget.name)),
      body: _loading
          ? const Center(child: CircularProgressIndicator(key: Key('history-loading')))
          : entries == null
              ? Center(child: Column(mainAxisSize: MainAxisSize.min, children: [
                  const Text('This could not be loaded.', key: Key('history-failed')),
                  TextButton(key: const Key('history-retry'), onPressed: () {
                    setState(() => _loading = true);
                    _load();
                  }, child: const Text('Try again')),
                ]))
              : ListView(key: const Key('history-list'), padding: const EdgeInsets.all(16), children: [
                  for (final e in entries) ListTile(dense: true, contentPadding: EdgeInsets.zero, title: Text(e.text), subtitle: Text(e.by.isEmpty ? e.when : '${e.when} · ${e.by}')),
                ]),
    );
  }
}

/// The photo kept with an inbox message, fetched from the engine (which decides who may see it). Showing it records nothing.
class MessageFilePage extends StatelessWidget {
  final EngineApi api;
  final int messageId;
  final String title;
  final int? file;
  const MessageFilePage({super.key, required this.api, required this.messageId, required this.title, this.file});

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: Text(title)),
        body: FutureBuilder<List<int>?>(
          future: api.messageFile(messageId, file: file),
          builder: (c, snap) {
            if (snap.connectionState != ConnectionState.done) return const Center(child: CircularProgressIndicator(key: Key('message-file-loading')));
            final bytes = snap.data;
            if (bytes == null || bytes.isEmpty) return const Center(child: Text('The photo could not be shown.', key: Key('message-file-missing')));
            return InteractiveViewer(child: Center(child: Image.memory(Uint8List.fromList(bytes), key: const Key('message-file-image'), errorBuilder: (_, __, ___) => const Text('The photo could not be shown.', key: Key('message-file-missing')))));
          },
        ),
      );
}

/// The voice note kept with an inbox message, fetched from the engine (which decides who may hear it) and played on this phone. Playing records nothing.
class MessageVoicePage extends StatefulWidget {
  final EngineApi api;
  final int messageId;
  final String title;
  const MessageVoicePage({super.key, required this.api, required this.messageId, required this.title});
  @override
  State<MessageVoicePage> createState() => _MessageVoicePageState();
}

class _MessageVoicePageState extends State<MessageVoicePage> {
  late final VoicePlayer _player = voicePlayerFactory();
  late Future<List<int>?> _file = widget.api.messageFile(widget.messageId);
  bool _playing = false;
  String? _problem;

  Future<void> _play(List<int> bytes) async {
    setState(() { _playing = true; _problem = null; });
    final ok = await _player.play(bytes);
    if (!mounted) return;
    setState(() { _playing = ok; _problem = ok ? null : 'This phone could not play it.'; });
  }

  Future<void> _stop() async {
    await _player.stop();
    if (mounted) setState(() => _playing = false);
  }

  @override
  void dispose() {
    _player.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: Text(widget.title)),
        body: FutureBuilder<List<int>?>(
          future: _file,
          builder: (c, snap) {
            if (snap.connectionState != ConnectionState.done) return const Center(child: CircularProgressIndicator(key: Key('message-voice-loading')));
            final bytes = snap.data;
            if (bytes == null || bytes.isEmpty) return const Center(child: Text('The voice note could not be played.', key: Key('message-voice-missing')));
            return Center(child: Column(mainAxisSize: MainAxisSize.min, children: [
              FilledButton.icon(key: const Key('message-voice-toggle'), onPressed: () => _playing ? _stop() : _play(bytes), icon: Icon(_playing ? Icons.stop : Icons.play_arrow), label: Text(_playing ? 'Stop' : 'Play')),
              if (_problem != null) Padding(padding: const EdgeInsets.only(top: 12), child: Text(_problem!, key: const Key('message-voice-problem'))),
            ]));
          },
        ),
      );
}

/// What the engine says about a non-image attachment that was kept with an email. This phone has no viewer for it yet: it says what it is and that it is kept, and does not pretend to open it.
class MessageAttachmentPage extends StatelessWidget {
  final PackFile file;
  const MessageAttachmentPage({super.key, required this.file});
  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: Text(file.name)),
        body: Center(child: Padding(padding: const EdgeInsets.all(24), child: Text('${file.name} (${file.mime}, ${file.sizeText}) is kept with the email. This phone cannot open this kind of file yet.', key: const Key('message-attachment-note'), textAlign: TextAlign.center))),
      );
}

List<PackFile> _files(Object? v) => v is List ? [for (final x in v) if (x is Map && _s(x['name']).isNotEmpty) PackFile(_s(x['name']), _s(x['mime']), _i(x['size']) ?? 0)] : const <PackFile>[];
