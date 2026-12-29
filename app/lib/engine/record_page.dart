// The drill-down pages of the live app. RecordPage opens ONE record the engine can show (GET /engine/records/<kind>/<id>): an invoice, quotation, purchase order, goods receipt, supplier bill, expense, credit note, a customer or a supplier. It shows what the
// engine says and nothing else: the figures with where they came from, the lines, what it connects to (a tap opens that record), and what happened to it. ItemPage (item_page.dart) is the same for a stock item.
import 'package:flutter/material.dart';

import '../core/orb_answer.dart';
import '../core/office_theme.dart';
import '../core/page_scope.dart';
import '../core/plain_words.dart';
import '../core/records_changed.dart';
import '../core/ui/approval_here.dart';
import '../core/ui/evidence_photos.dart'; import '../core/ui/photo_kinds.dart';
import '../core/ui/paper_button.dart';
import '../core/ui/person_records.dart';
import '../core/ui/record_facts.dart';
import '../data/after_yes.dart' show AfterYesApi;
import '../data/approvable.dart' show HeldEdits;
import '../data/finder.dart' show FinderApi;
import '../data/orb_asker.dart';
import '../data/papers.dart';
import '../features/quoting/after_yes_page.dart';
import '../features/records/record_door.dart' show foundDoorFor;
import '../slice_model.dart';
import 'assistant_model.dart' show quantityFromMilli;
import 'engine_api.dart';
import 'memory_room.dart';
import 'print_button.dart';
import 'shared_links_page.dart';
import 'line_editor.dart' show StockPick, loadStockPicks;
import 'pack_units.dart';

/// Wraps a list row so a tap opens the record behind it.
Widget openable(BuildContext context, EngineApi api, int id, Widget child, {String kind = 'document'}) {
  return InkWell(
    onTap: () => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => RecordPage(api: api, kind: kind, id: id))),
    child: child,
  );
}

class RecordPage extends StatefulWidget {
  final EngineApi api;
  final String kind;
  final int id;
  const RecordPage({super.key, required this.api, required this.kind, required this.id});

  @override
  State<RecordPage> createState() => _RecordPageState();
}

class _RecordPageState extends State<RecordPage> with ReloadOnChange<RecordPage> {
  @override
  void reload() => _load();

  SliceRecord? _record;
  bool _loading = true;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    // An answer already held is shown at once and replaced by the fresh one; if the fresh read fails the held one stays.
    final held = widget.api.peekRecord(widget.kind, widget.id);
    final earlier = held == null ? null : parseRecord(held.status, held.body);
    if (earlier != null) {
      setState(() {
        _record = earlier;
        _loading = false;
      });
    }
    SliceRecord? record;
    try {
      final response = await widget.api.record(widget.kind, widget.id);
      record = parseRecord(response.status, response.body);
    } catch (_) {
      record = null;
    }
    if (!mounted) return;
    setState(() {
      _record = record ?? earlier;
      _loading = false;
    });
  }

  /// A customer or supplier: their page lists everything recorded with them (core/ui/person_records.dart) instead of the short lists every record has.
  bool get _person => widget.kind == 'party' && widget.api is FinderApi;

  String _currency(SliceRecord r) {
    for (final f in r.fields) {
      if (f.key == 'currency' && f.display.isNotEmpty) return f.display;
    }
    return 'ZAR';
  }

  String _cell(String key, Object? value, String currency) {
    if (value == null) return '';
    if (value is int && key.endsWith('Minor')) return randFromMinor(value, currency: currency);
    if (value is int && key.endsWith('Milli')) return quantityFromMilli(value);
    if (value is int && key.endsWith('Bp')) return '${(value / 100).toStringAsFixed(value % 100 == 0 ? 0 : 2)}%';
    if (value is bool) return value ? 'yes' : 'no';
    if (value is String || value is num) return value.toString();
    return '';
  }

  /// One line for a row of a collection: lines read as a document line; anything else reads as its own named figures.
  String _rowText(String collection, Map<String, Object?> row, String currency) {
    if (collection == 'lines') {
      final unit = row['unit'] is String ? ' ${row['unit']}' : '';
      return '${row['description'] ?? ''} · ${_cell('quantityMilli', row['quantityMilli'], currency)}$unit × ${_cell('unitPriceMinor', row['unitPriceMinor'], currency)}';
    }
    if (collection == 'allocations') return '${_cell('amountMinor', row['amountMinor'], currency)}${row['effective'] == false ? ', taken back' : ''}';
    if (collection == 'progress') {
      final unit = row['unit'] is String ? ' ${row['unit']}' : '';
      return '${row['description'] ?? ''} · ordered ${_cell('orderedMilli', row['orderedMilli'], currency)}$unit · arrived ${_cell('receivedMilli', row['receivedMilli'], currency)} · in stock ${_cell('stockedMilli', row['stockedMilli'], currency)} · still to come ${_cell('remainingMilli', row['remainingMilli'], currency)}';
    }
    if (collection == 'problems') return '${row['what']}, ${row['now']} (${row['on']})${row['note'] == '' ? '' : ': ${row['note']}'}';
    final parts = <String>[];
    for (final e in row.entries) {
      final text = _cell(e.key, e.value, currency);
      if (text.isNotEmpty && e.key != 'id') parts.add('${_label(e.key)} $text');
    }
    return parts.isEmpty ? '${row['id'] ?? ''}' : parts.join(' · ');
  }

  String _label(String key) {
    if (key == 'allocations') return widget.kind == 'movement' ? 'Used for' : 'Paid and credited';
    final b = StringBuffer();
    for (final c in key.replaceAll('Minor', '').replaceAll('Milli', '').split('')) {
      if (c.toUpperCase() == c && c.toLowerCase() != c) {
        b.write(' ');
        b.write(c.toLowerCase());
      } else {
        b.write(c);
      }
    }
    final s = b.toString();
    return s.isEmpty ? s : '${s[0].toUpperCase()}${s.substring(1)}';
  }

  /// How a bill was matched with its order, line by line: bookkeeping, kept under "More details".
  static const Set<String> _behind = <String>{'billMatch', 'match'};

  SliceRef? _rowRef(Map<String, Object?> row) {
    final doc = row['documentId'];
    if (doc is int) return SliceRef(kind: 'document', id: doc);
    final mv = row['movementId'];
    if (mv is int) return SliceRef(kind: 'movement', id: mv);
    return null;
  }

  void _open(SliceRef ref) {
    Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => RecordPage(api: widget.api, kind: ref.kind, id: ref.id)));
  }

  Widget _heading(String text) => Padding(
        padding: const EdgeInsets.only(top: 20, bottom: 6),
        child: Text(text, style: const TextStyle(fontSize: 12, letterSpacing: 1.2, color: Color(0xFF6B625B), fontWeight: FontWeight.w600)),
      );

  String _field(SliceRecord r, String key) {
    for (final f in r.fields) {
      if (f.key == key) return f.display;
    }
    return '';
  }

  String _today() {
    final d = DateTime.now();
    String two(int n) => n.toString().padLeft(2, '0');
    return '${d.year.toString().padLeft(4, '0')}-${two(d.month)}-${two(d.day)}';
  }

  /// What can be done from here. Each is only a PROPOSAL: it is offered for approval on the spot, like every other change.
  /// An order that still waits for goods: saying that they came is what its page is opened for.
  bool _waits(SliceRecord r) => _field(r, 'kind') == 'purchase_order' && !const {'received', 'cancelled', 'closed'}.contains(_field(r, 'status'));

  List<Widget> _actionButtons(SliceRecord r) {
    final kind = _field(r, 'kind');
    final status = _field(r, 'status');
    final out = <Widget>[];
    if (kind == 'goods_receipt') {
      out.add(OutlinedButton.icon(key: const Key('action-into-stock'), onPressed: () => _intoStock(r), icon: const Icon(Icons.inventory_2_outlined), label: const Text('Put into stock')));
    }
    if (kind == 'quotation' && status == 'accepted' && widget.api is AfterYesApi) {
      out.add(FilledButton(key: const Key('action-after-yes'), onPressed: () => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => AfterYesPage(api: widget.api, quotationId: r.ref.id))), child: const Text('What comes next')));
    }
    for (final a in r.actions) {
      if (a.capability == 'quotation.accept' && a.valid) {
        out.add(OutlinedButton.icon(key: const Key('action-accept-quote'), onPressed: () => _send('quotation.accept', <String, Object?>{'quotationId': r.ref.id}, 'Accept quotation ${r.title}'), icon: const Icon(Icons.check_circle_outline), label: Text(a.label)));
      }
    }
    // a delivery note or the supplier's bill, photographed here, belongs to this order
    final papers = kind == 'purchase_order' && status != 'cancelled' && widget.api is PapersApi;
    if (out.isEmpty && !papers) return const <Widget>[];
    return <Widget>[
      _heading('DO SOMETHING'),
      if (out.isNotEmpty) Wrap(spacing: 8, runSpacing: 8, children: out),
      if (papers && out.isNotEmpty) const SizedBox(height: 8),
      if (papers) PaperButton(api: widget.api, place: 'order:${r.ref.id}'),
    ];
  }

  Future<void> _send(String capability, Map<String, Object?> payload, String said) async => _tell(await sendAndDecide(context, widget.api, capability, payload, said, failed: 'The Office could not take that. Try again.'));

  void _tell(Sent sent) {
    if (!mounted || sent.said == null) return;
    ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(sent.said!)));
  }

  /// One card for the whole delivery (docs/decisions/deliveries.md). False when this person may only say what came and not put stock away: then the earlier way is used, and a manager approves it.
  Future<bool> _oneCard(SliceRecord r, [List<Map<String, Object?>>? lines]) async {
    final sent = await sendAndDecide(context, widget.api, 'delivery.arrive', <String, Object?>{'orderId': r.ref.id, 'receivedOn': _today(), if (lines != null) 'lines': lines}, 'A delivery arrived on ${r.title}', failed: 'The Office could not take that. Try again.');
    if (const <String>{'not_permitted', 'unknown_capability', 'capability_unavailable'}.contains(sent.refused)) return false;
    _tell(sent);
    return true;
  }

  Future<void> _receiveGoods(SliceRecord r) async {
    if (!await askWhatCame(context, widget.api, r.ref.id) || !mounted) return;
    final progress = r.collections['progress'] ?? const <Map<String, Object?>>[];
    final open = progress.where((p) => p['remainingMilli'] is int && (p['remainingMilli'] as int) > 0).toList();
    if (open.isEmpty) {
      ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Nothing is left to receive on this order.')));
      return;
    }
    final controllers = <int, TextEditingController>{};
    for (final p in open) {
      controllers[p['lineNo'] as int] = TextEditingController(text: quantityFromMilli(p['remainingMilli'] as int));
    }
    // A line for a stock item that comes in packs can be received in packs (3 boxes), as it will be counted on the delivery note; what is sent is always the item's own unit.
    final picks = await loadStockPicks(widget.api);
    if (!mounted) return;
    PackSize? packOf(Map<String, Object?> p, Map<int, PackSize?> chosen) => chosen[p['lineNo'] as int];
    List<PackSize> packsFor(Map<String, Object?> p) {
      final id = p['itemId'];
      if (id is! int) return const <PackSize>[];
      return picks.firstWhere((x) => x.id == id, orElse: () => const StockPick(0, '', '')).packs;
    }
    // the card itself asks what came, unless goods are counted in packs here: then the count is typed first
    if (!open.any((p) => packsFor(p).isNotEmpty) && await _oneCard(r)) return;
    if (!mounted) return;
    final chosen = <int, PackSize?>{};
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setInner) => AlertDialog(
          title: const Text('What arrived?'),
          content: SingleChildScrollView(
            child: Column(mainAxisSize: MainAxisSize.min, children: [
              for (final p in open)
                Padding(
                  padding: const EdgeInsets.only(bottom: 8),
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    TextField(
                      key: Key('receive-line-${p['lineNo']}'),
                      controller: controllers[p['lineNo'] as int],
                      keyboardType: const TextInputType.numberWithOptions(decimal: true),
                      onChanged: (_) => setInner(() {}),
                      decoration: InputDecoration(labelText: '${p['description']} (${quantityFromMilli(p['remainingMilli'] as int)} still to come)'),
                    ),
                    if (packsFor(p).isNotEmpty)
                      Row(children: [
                        Expanded(
                          child: DropdownButtonFormField<PackSize?>(
                            isExpanded: true, key: Key('receive-pack-${p['lineNo']}'),
                            decoration: const InputDecoration(labelText: 'Counted in'),
                            initialValue: chosen[p['lineNo'] as int],
                            items: [
                              DropdownMenuItem<PackSize?>(value: null, child: Text(p['unit'] is String ? p['unit'] as String : 'Units')),
                              for (final k in packsFor(p)) DropdownMenuItem<PackSize?>(value: k, child: Text(k.name)),
                            ],
                            onChanged: (k) => setInner(() => chosen[p['lineNo'] as int] = k),
                          ),
                        ),
                        const SizedBox(width: 12),
                        Text(packHint(controllers[p['lineNo'] as int]!.text, packOf(p, chosen), p['unit'] is String ? p['unit'] as String : ''), key: Key('receive-hint-${p['lineNo']}')),
                      ]),
                  ]),
                ),
            ]),
          ),
          actions: [
            TextButton(onPressed: () => Navigator.of(ctx).pop(false), child: const Text('Cancel')),
            FilledButton(key: const Key('receive-send'), onPressed: () => Navigator.of(ctx).pop(true), child: const Text('Continue')),
          ],
        ),
      ),
    );
    if (ok != true) return;
    final lines = <Map<String, Object?>>[];
    for (final p in open) {
      final text = controllers[p['lineNo'] as int]!.text.trim();
      final pack = packOf(p, chosen);
      final milli = pack == null ? (double.tryParse(text) == null || double.parse(text) <= 0 ? null : (double.parse(text) * 1000).round()) : unitsMilliOf(text, pack);
      if (milli == null) continue;
      lines.add(<String, Object?>{'lineNo': p['lineNo'], 'quantityMilli': milli});
    }
    if (lines.isEmpty) return;
    final came = <Object?, Object?>{for (final l in lines) l['lineNo']: l['quantityMilli']};
    if (!mounted || await _oneCard(r, <Map<String, Object?>>[for (final p in open) <String, Object?>{'lineNo': p['lineNo'], 'arrivedMilli': came[p['lineNo']] ?? 0}])) return;
    if (!mounted) return;
    await _send('goods.receive', <String, Object?>{'orderId': r.ref.id, 'receivedOn': _today(), 'lines': lines}, 'Receive goods on ${r.title}');
  }

  Future<void> _intoStock(SliceRecord r) async {
    final locations = <Map<String, Object?>>[];
    try {
      final response = await widget.api.read('/engine/stock');
      final b = response.body;
      if (response.status == 200 && b is Map && b['result'] is Map && (b['result'] as Map)['locations'] is List) {
        for (final l in (b['result'] as Map)['locations'] as List) {
          if (l is Map) locations.add(Map<String, Object?>.from(l));
        }
      }
    } catch (_) {
      // no locations means nothing to choose from
    }
    if (!mounted) return;
    if (locations.isEmpty) {
      ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('There is no stock location to put it in yet.')));
      return;
    }
    final chosen = await showDialog<int>(
      context: context,
      builder: (ctx) => SimpleDialog(
        title: const Text('Put it into which location?'),
        children: [
          for (final l in locations)
            if (l['id'] is int) SimpleDialogOption(key: Key('into-location-${l['id']}'), onPressed: () => Navigator.of(ctx).pop(l['id'] as int), child: Text('${l['name'] ?? 'Location'}')),
        ],
      ),
    );
    if (chosen == null) return;
    await _send('stock.receive_delivery', <String, Object?>{'receiptId': r.ref.id, 'locationId': chosen, 'receivedOn': _today()}, 'Put ${r.title} into stock');
  }

  /// A document meant for the person it is for (an invoice, a quotation, a credit or debit note, a purchase order). The engine decides again when the link is asked for.
  bool _sendable(SliceRecord r) {
    final kind = r.fields.where((f) => f.key == 'kind').map((f) => f.display.toLowerCase().replaceAll(' ', '_')).firstOrNull;
    return const {'invoice', 'quotation', 'credit_note', 'debit_note', 'purchase_order'}.contains(kind);
  }

  @override
  Widget build(BuildContext context) {
    final r = _record;
    final Widget body;
    if (_loading) {
      body = const Center(child: Text('Reading…'));
    } else if (r == null) {
      body = const Center(child: Padding(padding: EdgeInsets.all(24), child: Text('That record is not available.', key: Key('record-unavailable'))));
    } else {
      final currency = _currency(r);
      body = ListView(padding: const EdgeInsets.fromLTRB(20, 4, 20, 88), children: [
        Text(r.title, key: const Key('record-title'), style: const TextStyle(fontSize: 22, fontWeight: FontWeight.w600)),
        const SizedBox(height: 8),
        if (_waits(r)) Padding(padding: const EdgeInsets.only(bottom: 10), child: FilledButton.icon(key: const Key('action-receive-goods'), onPressed: () => _receiveGoods(r), icon: const Icon(Icons.local_shipping_outlined), label: const Text('A delivery arrived'))),
        RecordFacts(
          fields: r.fields.where((f) => f.key != 'currency' && !(widget.kind == 'document' && (f.key == 'kind' || f.key == 'number'))).toList(),
          person: widget.kind == 'party',
          more: [for (final e in r.collections.entries) if (_behind.contains(e.key)) for (final row in e.value) Padding(padding: const EdgeInsets.symmetric(vertical: 4), child: Text('${_label(e.key)}: ${_rowText(e.key, row, currency)}', style: const TextStyle(color: OfficeColors.quiet)))],
        ),
        if (_person) PersonRecords(api: widget.api, door: foundDoorFor(widget.api), partyId: widget.id, customer: _field(r, 'roles').toLowerCase().contains('customer'), supplier: _field(r, 'roles').toLowerCase().contains('supplier'), mayChange: r.actions.any((a) => a.capability == 'party.edit' && a.valid)),
        for (final e in r.collections.entries)
          if (e.value.isNotEmpty && !_person && !_behind.contains(e.key) && !(e.key == 'photos' && r.collections.containsKey('photoKinds'))) ...[
            _heading(e.key == 'photoKinds' ? 'DELIVERY NOTE AND PHOTOS' : _label(e.key).toUpperCase()),
            if (e.key == 'photoKinds' && widget.api is HeldEdits)
              DeliveryPhotos(api: widget.api, documentId: r.ref.id, rows: r.collections['photos'] ?? const <Map<String, Object?>>[], kinds: photoKindsFrom(e.value), onAdded: reload)
            else if (e.key == 'photos' && widget.api is HeldEdits)
              EvidencePhotos(engine: widget.api as HeldEdits, photos: [for (final row in e.value) if (row['photoId'] is int) row['photoId'] as int])
            else
             for (final row in e.value)
              Builder(builder: (context) {
                final ref = _rowRef(row);
                final text = Padding(padding: const EdgeInsets.symmetric(vertical: 6), child: Text(plain(_rowText(e.key, row, currency))));
                return ref == null ? text : InkWell(onTap: () => _open(ref), child: text);
              }),
          ],
        ..._actionButtons(r),
        if (r.relations.isNotEmpty && !_person) ...[
          _heading('CONNECTED'),
          for (final rel in r.relations)
            ListTile(dense: true, contentPadding: EdgeInsets.zero, title: Text(rel.label), trailing: const Icon(Icons.chevron_right), onTap: () => _open(rel.ref)),
        ],
        if (r.history.isNotEmpty) ...[
          _heading('WHAT HAPPENED'),
          for (final h in r.history) HistoryLine(h),
        ],
      ]);
    }
    final docKind = r?.fields.where((f) => f.key == 'kind').map((f) => f.display.toLowerCase()).firstOrNull;
    final isInvoice = widget.kind == 'document' && docKind == 'invoice';
    return PageTag(kind: widget.kind == 'party' ? 'customer' : (docKind ?? r?.ref.kind ?? widget.kind), id: widget.id, label: r?.title ?? 'this record',
      // an invoice and a quotation have reads of their own; every other paper is a record the orb can look at
      scope: <String, Object?>{'kind': switch (widget.kind) { 'party' => 'customer', 'movement' => 'payment', _ => docKind == 'invoice' || docKind == 'quotation' ? docKind : 'document' }, 'id': widget.id},
      questions: isInvoice ? const <OrbQuestion>[OrbQuestion('margin', 'What was the margin on this sale?', 'What was the margin on this?')] : const <OrbQuestion>[],
      ask: isInvoice || widget.kind == 'party' ? OrbAsker.forPage(widget.api, widget.kind == 'party' ? 'customer' : 'invoice', widget.id).ask : null,
      child: Scaffold(appBar: AppBar(actions: [if (r != null && (widget.kind == 'party' || widget.kind == 'document')) IconButton(key: const Key('notes-record'), tooltip: 'Notes', icon: const Icon(Icons.sticky_note_2_outlined), onPressed: () => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => MemoryRoom(api: widget.api, aboutKind: widget.kind, aboutId: widget.id, aboutTitle: r.title)))), if (r != null && widget.kind == 'document' && _sendable(r)) IconButton(key: const Key('links-record'), tooltip: 'Links sent', icon: const Icon(Icons.link), onPressed: () => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => SharedLinksPage(api: widget.api, documentId: widget.id)))), if (r != null && widget.kind == 'document' && _sendable(r)) ShareButton(key: const Key('share-record'), api: widget.api, record: '${widget.kind}/${widget.id}', documentId: widget.id), if (r != null) PrintButton(key: const Key('print-record'), api: widget.api, ask: printAsk(record: '${widget.kind}/${widget.id}'))]), body: SafeArea(child: body)));
  }
}
