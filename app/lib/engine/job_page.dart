// One job as the engine knows it: the customer, the site, the money tied to it, its snags, and the stock that was PROMISED to it and the stock that was ISSUED to it. Stock is tied to a job by the job's reference (the name the stock was issued
// "for"), so a job with no reference shows no stock. Everything is read (GET /engine/items, /engine/stock/ledger, /engine/stock/reservations) and only formatted here.
import 'package:flutter/material.dart';

import '../slice_model.dart' show randFromMinor;
import 'assistant_model.dart';
import 'engine_api.dart';
import 'item_page.dart';
import 'record_page.dart';

class JobPage extends StatefulWidget {
  final EngineApi api;
  final JobEntry job;
  const JobPage({super.key, required this.api, required this.job});

  @override
  State<JobPage> createState() => _JobPageState();
}

class _JobUse {
  final int itemId;
  final String itemName;
  final String unit;
  final Map<String, Object?> move;
  const _JobUse(this.itemId, this.itemName, this.unit, this.move);
}

class _JobPageState extends State<JobPage> {
  final List<_JobUse> _issued = <_JobUse>[];
  final List<Map<String, Object?>> _held = <Map<String, Object?>>[];
  final Map<int, String> _names = <int, String>{};
  final Map<int, String> _units = <int, String>{};
  bool _loading = true;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Map<String, Object?>? _result(EngineResponse r) {
    final b = r.body;
    if (r.status != 200 || b is! Map || b['status'] != 'ok') return null;
    final res = b['result'];
    return res is Map ? Map<String, Object?>.from(res) : null;
  }

  List<Map<String, Object?>> _rows(Object? v) {
    final out = <Map<String, Object?>>[];
    if (v is List) {
      for (final x in v) {
        if (x is Map) out.add(Map<String, Object?>.from(x));
      }
    }
    return out;
  }

  Future<void> _load() async {
    final ref = widget.job.reference.trim().toLowerCase();
    final issued = <_JobUse>[];
    final held = <Map<String, Object?>>[];
    if (ref.isNotEmpty) {
      try {
        final items = _result(await widget.api.read('/engine/items'));
        for (final it in items == null ? <Map<String, Object?>>[] : _rows(items['items'])) {
          final id = it['id'];
          if (id is! int) continue;
          _names[id] = it['name'] is String ? it['name'] as String : 'Item';
          _units[id] = it['unit'] is String ? it['unit'] as String : '';
          final ledger = _result(await widget.api.read('/engine/stock/ledger?itemId=$id'));
          for (final mv in ledger == null ? <Map<String, Object?>>[] : _rows(ledger['moves'])) {
            final j = mv['jobRef'];
            if (j is String && j.trim().toLowerCase() == ref) issued.add(_JobUse(id, _names[id]!, _units[id]!, mv));
          }
        }
        final res = _result(await widget.api.read('/engine/stock/reservations?status=any'));
        for (final r in res == null ? <Map<String, Object?>>[] : _rows(res['reservations'])) {
          final f = r['forRef'];
          if (f is String && f.trim().toLowerCase() == ref) held.add(r);
        }
      } catch (_) {
        // what could not be read is simply not shown
      }
    }
    if (!mounted) return;
    setState(() {
      _issued
        ..clear()
        ..addAll(issued);
      _held
        ..clear()
        ..addAll(held);
      _loading = false;
    });
  }

  Widget _heading(String text) => Padding(
        padding: const EdgeInsets.only(top: 20, bottom: 6),
        child: Text(text, style: const TextStyle(fontSize: 12, letterSpacing: 1.2, color: Color(0xFF8A8A90), fontWeight: FontWeight.w600)),
      );

  Widget _line(String label, String value) => Padding(
        padding: const EdgeInsets.symmetric(vertical: 3),
        child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
          SizedBox(width: 130, child: Text(label, style: const TextStyle(color: Color(0xFF8A8A90)))),
          Expanded(child: Text(value, style: const TextStyle(fontWeight: FontWeight.w500))),
        ]),
      );

  String _kindWord(String kind) => kind.isEmpty ? 'Document' : '${kind[0].toUpperCase()}${kind.substring(1).replaceAll('_', ' ')}';

  String _q(Object? v) => v is int ? quantityFromMilli(v) : '';

  @override
  Widget build(BuildContext context) {
    final j = widget.job;
    return Scaffold(
      appBar: AppBar(title: Text(j.description)),
      body: SafeArea(
        child: ListView(padding: const EdgeInsets.all(16), children: [
          Text(j.description, key: const Key('job-title'), style: const TextStyle(fontSize: 22, fontWeight: FontWeight.w600)),
          const SizedBox(height: 8),
          InkWell(
            onTap: () => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => RecordPage(api: widget.api, kind: 'party', id: j.partyId))),
            child: _line('Customer', '${j.customer}  ›'),
          ),
          _line('Status', j.status),
          if (j.site.isNotEmpty) _line('Site', j.site),
          if (j.scheduledOn.isNotEmpty) _line('Scheduled', j.scheduledOn),
          if (j.assignee.isNotEmpty) _line('With', j.assignee),
          if (j.reference.isNotEmpty) _line('Reference', j.reference),
          if (j.linked > 0) ...[
            _heading('MONEY'),
            _line('Quoted', randFromMinor(j.quotedMinor)),
            _line('Invoiced', randFromMinor(j.invoicedMinor)),
            _line('Paid', randFromMinor(j.paidMinor)),
            _line('Spent', randFromMinor(j.spentMinor)),
            _line('Left over', randFromMinor(j.leftOverMinor)),
          ],
          if (j.snagNotes.isNotEmpty) ...[
            _heading('OPEN SNAGS'),
            for (final n in j.snagNotes) Padding(padding: const EdgeInsets.symmetric(vertical: 3), child: Text(n, style: const TextStyle(color: Color(0xFFB3261E)))),
          ],
          if (j.documents.isNotEmpty) ...[
            _heading('DOCUMENTS FOR THIS JOB'),
            for (final d in j.documents)
              ListTile(
                key: Key('job-doc-${d.id}'),
                dense: true,
                contentPadding: EdgeInsets.zero,
                title: Text('${_kindWord(d.kind)}${d.number == null ? '' : ' #${d.number}'}'),
                trailing: const Icon(Icons.chevron_right),
                onTap: () => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => RecordPage(api: widget.api, kind: 'document', id: d.id))),
              ),
          ],
          _heading('STOCK PROMISED TO THIS JOB'),
          if (_loading) const Text('Reading…') else if (j.reference.isEmpty) const Text('This job has no reference, so no stock can be tied to it.') else if (_held.isEmpty) const Text('Nothing is being held for it.'),
          for (final h in _held)
            InkWell(
              onTap: () {
                final id = h['itemId'];
                if (id is int) Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => ItemPage(api: widget.api, itemId: id, name: _names[id] ?? 'Item')));
              },
              child: Padding(
                padding: const EdgeInsets.symmetric(vertical: 6),
                child: Text('${_names[h['itemId']] ?? 'Item'} · ${_q(h['quantityMilli'])} ${_units[h['itemId']] ?? ''} held · ${_q(h['remainingMilli'])} still held · ${h['status'] ?? ''}'),
              ),
            ),
          _heading('STOCK ISSUED TO THIS JOB'),
          if (!_loading && _issued.isEmpty) const Text('Nothing has been issued yet.'),
          for (final u in _issued)
            InkWell(
              onTap: () => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => ItemPage(api: widget.api, itemId: u.itemId, name: u.itemName))),
              child: Padding(
                padding: const EdgeInsets.symmetric(vertical: 6),
                child: Text('${u.itemName} · ${_q(u.move['quantityMilli'])} ${u.unit} · ${u.move['occurredOn'] ?? ''}${u.move['valueMinor'] is int ? ' · cost ${randFromMinor(u.move['valueMinor'] as int)}' : ''}'),
              ),
            ),
        ]),
      ),
    );
  }
}
