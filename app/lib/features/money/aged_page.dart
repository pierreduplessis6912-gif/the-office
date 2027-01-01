// Who owes the business, and whom the business owes (docs/decisions/finding.md): everybody, the largest first, how late it is, and the invoices or bills behind each name. Pierre, 2026-12-24: "can we open the full debtors page". The figures are the engine's
// (GET /engine/reports/aged-receivables and aged-payables); a name opens to its papers, a paper opens its page, and the whole list opens as a PDF.
import 'package:flutter/material.dart';

import '../../core/office_theme.dart';
import '../../core/ui/found_list.dart';
import '../../core/ui/room_page.dart';
import '../../data/finder.dart';
import '../../engine/engine_api.dart';
import '../../engine/print_button.dart';
import '../../slice_model.dart' show randFromMinor;

typedef _M = Map<String, Object?>;
_M _map(Object? v) => v is Map ? v.cast<String, Object?>() : const <String, Object?>{};
List<_M> _list(Object? v) => v is List ? <_M>[for (final x in v) if (x is Map) x.cast<String, Object?>()] : const <_M>[];
int _int(Object? v) => v is int ? v : 0;

const List<(String, String)> _ages = <(String, String)>[('notDue', 'Not due yet'), ('d1to30', '1 to 30 days late'), ('d31to60', '31 to 60 days late'), ('d61to90', '61 to 90 days late'), ('over90', 'Over 90 days late')];

/// The room with both lists; [owe] starts on what the business owes.
class AgedPage extends StatelessWidget {
  const AgedPage({super.key, required this.api, required this.door, this.owe = false, this.from = 'Money'});
  final EngineApi api;
  final FoundDoor door;
  final bool owe;
  final String from;

  @override
  Widget build(BuildContext context) => RoomPage(name: 'Owing', from: from, start: owe ? 'creditors' : 'debtors', tabs: [
        RoomTab('debtors', 'Who owes you', (_) => _AgedList(api: api, door: door, owe: false)),
        RoomTab('creditors', 'Who you owe', (_) => _AgedList(api: api, door: door, owe: true)),
      ]);
}

class _AgedList extends StatefulWidget {
  const _AgedList({required this.api, required this.door, required this.owe});
  final EngineApi api;
  final FoundDoor door;
  final bool owe;

  @override
  State<_AgedList> createState() => _AgedListState();
}

class _AgedListState extends State<_AgedList> {
  _M? _found;
  String? _problem;
  bool _lateOnly = false;
  final Set<int> _shown = <int>{};

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    _M? found;
    String problem = 'This could not be read just now.';
    try {
      final r = await widget.api.read(widget.owe ? '/engine/reports/aged-payables' : '/engine/reports/aged-receivables');
      final b = _map(r.body);
      if (r.status == 200 && b['status'] == 'ok') found = _map(b['result']);
      if (b['message'] is String) problem = b['message'] as String;
    } catch (_) {}
    if (mounted) setState(() { _found = found; _problem = found == null ? problem : null; });
  }

  Future<void> _go(FoundRecord r) async {
    await Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => widget.door(r)));
    if (mounted) _load();   // a payment may have been recorded there
  }

  int _late(_M p) => _list(p['items']).fold(0, (most, i) => _int(i['daysLate']) > most ? _int(i['daysLate']) : most);

  Widget _person(_M p) {
    final id = _int(p['partyId']), open = _shown.contains(id), late = _late(p), items = _list(p['items']);
    const quiet = TextStyle(fontSize: 13, color: OfficeColors.quiet);
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      InkWell(
        key: Key('aged-$id'),
        onTap: () => setState(() => open ? _shown.remove(id) : _shown.add(id)),
        child: Padding(
          padding: const EdgeInsets.symmetric(vertical: 12),
          child: Row(children: [
            Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text('${p['partyName']}', style: const TextStyle(fontSize: 16, color: OfficeColors.ink)),
              Text(late > 0 ? '$late days late' : 'Not due yet', style: TextStyle(fontSize: 13, color: late > 0 ? OfficeColors.care : OfficeColors.quiet)),
            ])),
            Text(randFromMinor(_int(p['totalMinor'])), style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w600, color: OfficeColors.ink)),
            Icon(open ? Icons.expand_less : Icons.expand_more, color: OfficeColors.quiet),
          ]),
        ),
      ),
      if (open) ...[
        for (final i in items)
          InkWell(
            key: Key('aged-doc-${_int(_map(i['ref'])['id'])}'),
            onTap: () => _go(FoundRecord(kind: 'document', id: _int(_map(i['ref'])['id']), title: '${widget.owe ? 'Bill' : 'Invoice'} #${i['number'] ?? ''}')),
            child: Padding(
              padding: const EdgeInsets.fromLTRB(14, 8, 0, 8),
              child: Row(children: [
                Expanded(child: Text('${widget.owe ? 'Bill' : 'Invoice'} #${i['number'] ?? ''} · due ${i['dueOn']}${_int(i['daysLate']) > 0 ? ' · ${_int(i['daysLate'])} days late' : ''}', style: quiet)),
                Text(randFromMinor(_int(i['outstandingMinor'])), style: quiet),
                const Icon(Icons.chevron_right, size: 18, color: OfficeColors.quiet),
              ]),
            ),
          ),
        Align(alignment: Alignment.centerLeft, child: TextButton(key: Key('aged-open-$id'), onPressed: () => _go(FoundRecord(kind: 'party', id: id, title: '${p['partyName']}')), child: Text('Open ${p['partyName']}'))),
      ],
      const Divider(height: 1, color: OfficeColors.line),
    ]);
  }

  @override
  Widget build(BuildContext context) {
    final found = _found;
    if (found == null) return Center(child: _problem == null ? const CircularProgressIndicator() : Padding(padding: const EdgeInsets.all(26), child: Text(_problem!, key: const Key('aged-problem'))));
    final total = _int(found['totalMinor']), buckets = _map(found['buckets']);
    final people = <_M>[for (final p in _list(found['rows'])) if (!_lateOnly || _late(p) > 0) p];
    return ListView(padding: const EdgeInsets.fromLTRB(20, 8, 20, 16), children: [
      Text(randFromMinor(total), key: const Key('aged-total'), style: officeFigure(size: 30)),
      Text(widget.owe ? 'You owe this in all' : 'Owed to you in all', style: const TextStyle(fontSize: 13, color: OfficeColors.quiet)),
      const SizedBox(height: 8),
      for (final (key, words) in _ages)
        if (_int(buckets[key]) != 0)
          Padding(
            padding: const EdgeInsets.symmetric(vertical: 3),
            child: Row(children: [Expanded(child: Text(words, style: const TextStyle(fontSize: 14, color: OfficeColors.quiet))), Text(randFromMinor(_int(buckets[key])), style: const TextStyle(fontSize: 14, color: OfficeColors.ink))]),
          ),
      const SizedBox(height: 6),
      Wrap(spacing: 8, children: [
        FilterChip(key: const Key('aged-late'), label: const Text('Only what is late'), selected: _lateOnly, onSelected: (v) => setState(() => _lateOnly = v)),
        ActionChip(key: const Key('aged-print'), avatar: const Icon(Icons.picture_as_pdf_outlined, size: 18), label: const Text('Open as a PDF'), onPressed: () => openPrinted(context, widget.api, printAsk(report: widget.owe ? 'aged_payables' : 'aged_receivables'))),
      ]),
      if (people.isEmpty) Padding(padding: const EdgeInsets.only(top: 20), child: Text(_lateOnly ? 'Nothing is late.' : (widget.owe ? 'You owe nobody.' : 'Nobody owes you.'), style: const TextStyle(color: OfficeColors.quiet))),
      for (final p in people) _person(p),
    ]);
  }
}
