// The ways to change stock by hand, each only a PROPOSAL that waits for Approve: a new stock item (ItemForm), a new location (showNewLocationDialog), stock issued out (showIssueDialog) and stock moved between locations
// (showMoveDialog). They turn what was typed into the engine's own shapes and refuse what is plainly empty or unclear; the engine checks the rest (there is enough on hand, the job is named) and its reason is shown.
import 'package:flutter/material.dart';

import '../core/ui/approval_here.dart';
import 'assistant_model.dart';
import 'engine_api.dart';
import 'item_card_fields.dart';
import 'money_input.dart';

String _today(DateTime Function()? clock) {
  final d = (clock ?? DateTime.now)();
  String two(int n) => n.toString().padLeft(2, '0');
  return '${d.year.toString().padLeft(4, '0')}-${two(d.month)}-${two(d.day)}';
}

void _say(BuildContext context, String text) => ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(text)));

/// Sends one change, offers it for approval on the spot, and says what became of it.
Future<void> _send(BuildContext context, EngineApi api, String capability, Map<String, Object?> payload, String said) async {
  final sent = await sendAndDecide(context, api, capability, payload, said);
  if (context.mounted && sent.said != null) _say(context, sent.said!);
}

/// A new stock item: its code, name and unit, and (optionally) when to reorder, how much, and from whom.
class ItemForm extends StatefulWidget {
  final EngineApi api;
  final VoidCallback onClose;
  const ItemForm({super.key, required this.api, required this.onClose});

  @override
  State<ItemForm> createState() => _ItemFormState();
}

class _ItemFormState extends State<ItemForm> {
  final _sku = TextEditingController();
  final _name = TextEditingController();
  final _unit = TextEditingController();
  final _level = TextEditingController();
  final _reorder = TextEditingController();
  final _card = CardFields();
  List<PartyEntry> _suppliers = <PartyEntry>[];
  int? _supplier;
  bool _sending = false;
  bool _sent = false;
  String? _problem;

  @override
  void initState() {
    super.initState();
    _loadSuppliers();
  }

  @override
  void dispose() {
    _sku.dispose();
    _name.dispose();
    _unit.dispose();
    _level.dispose();
    _reorder.dispose();
    _card.dispose();
    super.dispose();
  }

  Future<void> _loadSuppliers() async {
    try {
      final p = await widget.api.parties(role: 'supplier');
      final list = parsePartyList(p.status, p.body);
      if (!mounted) return;
      setState(() => _suppliers = (list ?? <PartyEntry>[]).where((x) => x.roles.contains('supplier')).toList());
    } catch (_) {
      // no suppliers to choose from: the item simply has no preferred supplier
    }
  }

  Future<void> _send() async {
    final sku = _sku.text.trim();
    final name = _name.text.trim();
    final unit = _unit.text.trim();
    if (name.isEmpty) return setState(() => _problem = 'Give the item a name.');
    if (sku.isEmpty) return setState(() => _problem = 'Give the item a code (a short name you will recognise, for example VP-4).');
    if (unit.isEmpty) return setState(() => _problem = 'Say what it is counted in (m², each, box).');
    int? level;
    if (_level.text.trim().isNotEmpty) {
      level = quantityToMilli(_level.text);
      if (level == null) return setState(() => _problem = 'Type the reorder level as a number, for example 50.');
    }
    int? reorder;
    if (_reorder.text.trim().isNotEmpty) {
      reorder = quantityToMilli(_reorder.text);
      if (reorder == null || reorder < 1) return setState(() => _problem = 'Type how much to reorder as a number above zero, for example 100.');
    }
    final card = _card.payload(revise: false);
    if (card == null) return setState(() => _problem = _card.problem);
    setState(() {
      _sending = true;
      _problem = null;
    });
    final sent = await sendForm(context, widget.api, 'item.create', <String, Object?>{
      'sku': sku,
      'name': name,
      'unit': unit,
      if (level != null) 'reorderLevelMilli': level,
      if (reorder != null) 'reorderQtyMilli': reorder,
      if (_supplier != null) 'preferredSupplierId': _supplier,
      ...card,
    }, 'Added from the New stock item form');
    if (!mounted) return;
    setState(() {
      _sending = false;
      _sent = sent.waiting;
      _problem = sent.problem;
    });
    if (sent.settled) widget.onClose();
  }

  @override
  Widget build(BuildContext context) {
    if (_sent) {
      return SafeArea(
        child: ListView(padding: const EdgeInsets.fromLTRB(20, 12, 20, 88), children: [
          const Text('Sent', key: Key('item-form-sent'), style: TextStyle(fontSize: 18, fontWeight: FontWeight.w600)),
          const Padding(padding: EdgeInsets.symmetric(vertical: 8), child: Text('It is waiting under Approve. The item appears in Stock once you approve it.')),
          FilledButton(key: const Key('item-form-done'), onPressed: widget.onClose, child: const Text('Done')),
        ]),
      );
    }
    return SafeArea(
      child: ListView(padding: const EdgeInsets.fromLTRB(20, 12, 20, 88), children: [
        const Text('New stock item', style: TextStyle(fontSize: 18, fontWeight: FontWeight.w600)),
        TextField(key: const Key('item-form-name'), controller: _name, decoration: const InputDecoration(labelText: 'Name')),
        TextField(key: const Key('item-form-sku'), controller: _sku, decoration: const InputDecoration(labelText: 'Code (for example VP-4)')),
        TextField(key: const Key('item-form-unit'), controller: _unit, decoration: const InputDecoration(labelText: 'Counted in (m², each, box)')),
        TextField(key: const Key('item-form-level'), controller: _level, keyboardType: const TextInputType.numberWithOptions(decimal: true), decoration: const InputDecoration(labelText: 'Reorder when it falls to (optional)')),
        TextField(key: const Key('item-form-reorder'), controller: _reorder, keyboardType: const TextInputType.numberWithOptions(decimal: true), decoration: const InputDecoration(labelText: 'Reorder this much (optional)')),
        if (_suppliers.isNotEmpty)
          DropdownButtonFormField<int?>(
            isExpanded: true, key: const Key('item-form-supplier'),
            decoration: const InputDecoration(labelText: 'Usual supplier (optional)'),
            initialValue: _supplier,
            items: [
              const DropdownMenuItem<int?>(value: null, child: Text('None')),
              for (final s in _suppliers) DropdownMenuItem<int?>(value: s.id, child: Text(s.name)),
            ],
            onChanged: (id) => setState(() => _supplier = id),
          ),
        const Padding(padding: EdgeInsets.only(top: 16), child: Text('MORE ABOUT THIS ITEM (all optional)', style: TextStyle(fontSize: 12, letterSpacing: 1.2, color: Color(0xFF6B625B), fontWeight: FontWeight.w600))),
        ..._card.build(refresh: () => setState(() {}), unit: _unit.text.trim(), keyPrefix: 'item-form'),
        if (_problem != null) Padding(padding: const EdgeInsets.only(top: 8), child: Text(_problem!, key: const Key('item-form-problem'), style: const TextStyle(color: Color(0xFF8A4B08)))),
        const SizedBox(height: 12),
        Row(children: [
          FilledButton(key: const Key('item-form-send'), onPressed: _sending ? null : _send, child: Text(_sending ? 'One moment…' : 'Continue')),
          const SizedBox(width: 8),
          TextButton(key: const Key('item-form-cancel'), onPressed: widget.onClose, child: const Text('Cancel')),
        ]),
      ]),
    );
  }
}

/// A new place stock can be kept: a warehouse, a vehicle, a site or stock in transit.
Future<void> showNewLocationDialog(BuildContext context, EngineApi api) async {
  final name = TextEditingController();
  var kind = 'warehouse';
  final ok = await showDialog<bool>(
    context: context,
    builder: (ctx) => StatefulBuilder(
      builder: (ctx, setInner) => AlertDialog(
        title: const Text('New stock location'),
        content: Column(mainAxisSize: MainAxisSize.min, children: [
          TextField(key: const Key('location-name'), controller: name, decoration: const InputDecoration(labelText: 'Name (for example Van 2)')),
          DropdownButtonFormField<String>(
            isExpanded: true, key: const Key('location-kind'),
            decoration: const InputDecoration(labelText: 'What kind of place'),
            initialValue: kind,
            items: const [
              DropdownMenuItem<String>(value: 'warehouse', child: Text('Warehouse')),
              DropdownMenuItem<String>(value: 'vehicle', child: Text('Vehicle')),
              DropdownMenuItem<String>(value: 'site', child: Text('Site')),
              DropdownMenuItem<String>(value: 'in_transit', child: Text('In transit')),
            ],
            onChanged: (v) => setInner(() => kind = v ?? 'warehouse'),
          ),
        ]),
        actions: [
          TextButton(onPressed: () => Navigator.of(ctx).pop(false), child: const Text('Cancel')),
          FilledButton(key: const Key('location-send'), onPressed: () => Navigator.of(ctx).pop(true), child: const Text('Continue')),
        ],
      ),
    ),
  );
  // The dialog's controllers are not disposed here: the dialog is still animating away and would use a disposed one. They are small and go with the dialog.
  final typed = name.text.trim();
  if (ok != true || !context.mounted) return;
  if (typed.isEmpty) return _say(context, 'Give the location a name.');
  await _send(context, api, 'location.create', <String, Object?>{'name': typed, 'kind': kind}, 'Added from the New stock location dialog');
}

class StockSpot {
  final int id;
  final String name;
  final int quantityMilli;
  const StockSpot(this.id, this.name, this.quantityMilli);
}

/// Stock issued out of one location: to a job (named), a sale, or used. The engine refuses more than is on hand.
Future<void> showIssueDialog(BuildContext context, EngineApi api, {required int itemId, required String itemName, required String unit, required List<StockSpot> spots, DateTime Function()? clock}) async {
  final here = spots.where((s) => s.quantityMilli > 0).toList();
  if (here.isEmpty) return _say(context, 'There is none of $itemName in stock to issue.');
  final qty = TextEditingController();
  final job = TextEditingController(); int? jobId; List<JobEntry> jobs = <JobEntry>[]; try { final r = await api.jobs(); jobs = parseJobList(r.status, r.body) ?? jobs; } catch (_) {}   // chosen from the open jobs, not typed
  if (!context.mounted) return;
  var from = here.first.id;
  var reason = 'job';
  final ok = await showDialog<bool>(
    context: context,
    builder: (ctx) => StatefulBuilder(
      builder: (ctx, setInner) => AlertDialog(
        title: Text('Issue $itemName'),
        content: SingleChildScrollView(
          child: Column(mainAxisSize: MainAxisSize.min, children: [
            DropdownButtonFormField<int>(
              isExpanded: true, key: const Key('issue-from'),
              decoration: const InputDecoration(labelText: 'Take it from'),
              initialValue: from,
              items: [for (final s in here) DropdownMenuItem<int>(value: s.id, child: Text('${s.name} (${quantityFromMilli(s.quantityMilli)} $unit)'))],
              onChanged: (v) => setInner(() => from = v ?? from),
            ),
            TextField(key: const Key('issue-quantity'), controller: qty, keyboardType: const TextInputType.numberWithOptions(decimal: true), decoration: InputDecoration(labelText: 'How much ($unit)')),
            DropdownButtonFormField<String>(
              isExpanded: true, key: const Key('issue-reason'),
              decoration: const InputDecoration(labelText: 'What for'),
              initialValue: reason,
              items: const [
                DropdownMenuItem<String>(value: 'job', child: Text('A job')),
                DropdownMenuItem<String>(value: 'sale', child: Text('A sale')),
                DropdownMenuItem<String>(value: 'use', child: Text('Used in the business')),
                DropdownMenuItem<String>(value: 'other', child: Text('Something else')),
              ],
              onChanged: (v) => setInner(() => reason = v ?? 'job'),
            ),
            if (reason == 'job') jobs.isEmpty ? TextField(key: const Key('issue-job'), controller: job, decoration: const InputDecoration(labelText: 'Which job (its reference)')) : DropdownButtonFormField<int>(isExpanded: true, key: const Key('issue-which-job'), decoration: const InputDecoration(labelText: 'Which job'), initialValue: jobId, items: [for (final j in jobs) DropdownMenuItem<int>(value: j.id, child: Text('${j.customer}, ${j.description}', overflow: TextOverflow.ellipsis))], onChanged: (v) => setInner(() => jobId = v)),
          ]),
        ),
        actions: [
          TextButton(onPressed: () => Navigator.of(ctx).pop(false), child: const Text('Cancel')),
          FilledButton(key: const Key('issue-send'), onPressed: () => Navigator.of(ctx).pop(true), child: const Text('Continue')),
        ],
      ),
    ),
  );
  final milli = quantityToMilli(qty.text);
  final jobRef = job.text.trim();
  if (ok != true || !context.mounted) return;
  if (milli == null || milli < 1) return _say(context, 'Type how much as a number above zero, for example 2.5.');
  if (reason == 'job' && jobRef.isEmpty && jobId == null) return _say(context, 'Name the job it is for.');
  await _send(context, api, 'stock.issue', <String, Object?>{'itemId': itemId, 'locationId': from, 'quantityMilli': milli, 'issuedOn': _today(clock), 'reason': reason, if (reason == 'job' && jobId != null) 'jobId': jobId else if (reason == 'job') 'jobRef': jobRef}, 'Issue $itemName');
}

/// Stock moved from one location to another (no change in value).
Future<void> showMoveDialog(BuildContext context, EngineApi api, {required int itemId, required String itemName, required String unit, required List<StockSpot> spots, required List<StockSpot> places, DateTime Function()? clock}) async {
  final here = spots.where((s) => s.quantityMilli > 0).toList();
  if (here.isEmpty) return _say(context, 'There is none of $itemName in stock to move.');
  if (places.length < 2) return _say(context, 'There is only one stock location. Add another first.');
  final qty = TextEditingController();
  var from = here.first.id;
  var to = places.firstWhere((p) => p.id != from, orElse: () => places.first).id;
  final ok = await showDialog<bool>(
    context: context,
    builder: (ctx) => StatefulBuilder(
      builder: (ctx, setInner) => AlertDialog(
        title: Text('Move $itemName'),
        content: SingleChildScrollView(
          child: Column(mainAxisSize: MainAxisSize.min, children: [
            DropdownButtonFormField<int>(
              isExpanded: true, key: const Key('move-from'),
              decoration: const InputDecoration(labelText: 'From'),
              initialValue: from,
              items: [for (final s in here) DropdownMenuItem<int>(value: s.id, child: Text('${s.name} (${quantityFromMilli(s.quantityMilli)} $unit)'))],
              onChanged: (v) => setInner(() => from = v ?? from),
            ),
            DropdownButtonFormField<int>(
              isExpanded: true, key: const Key('move-to'),
              decoration: const InputDecoration(labelText: 'To'),
              initialValue: to,
              items: [for (final p in places) DropdownMenuItem<int>(value: p.id, child: Text(p.name))],
              onChanged: (v) => setInner(() => to = v ?? to),
            ),
            TextField(key: const Key('move-quantity'), controller: qty, keyboardType: const TextInputType.numberWithOptions(decimal: true), decoration: InputDecoration(labelText: 'How much ($unit)')),
          ]),
        ),
        actions: [
          TextButton(onPressed: () => Navigator.of(ctx).pop(false), child: const Text('Cancel')),
          FilledButton(key: const Key('move-send'), onPressed: () => Navigator.of(ctx).pop(true), child: const Text('Continue')),
        ],
      ),
    ),
  );
  final milli = quantityToMilli(qty.text);
  if (ok != true || !context.mounted) return;
  if (milli == null || milli < 1) return _say(context, 'Type how much as a number above zero, for example 2.5.');
  if (from == to) return _say(context, 'Choose a different place to move it to.');
  await _send(context, api, 'stock.transfer', <String, Object?>{'itemId': itemId, 'fromLocationId': from, 'toLocationId': to, 'quantityMilli': milli, 'movedOn': _today(clock)}, 'Move $itemName');
}

/// Stock issued to a job, or held for it, tied to the job's RECORD. Issuing draws on what is already held for the job when there is enough. Only proposes.
Future<void> showJobStockDialog(BuildContext context, EngineApi api, {required JobEntry job, required bool issue, DateTime Function()? clock}) async {
  final rows = <Map<String, Object?>>[];
  try {
    final r = await api.read('/engine/stock');
    final b = r.body;
    if (r.status == 200 && b is Map && b['result'] is Map && (b['result'] as Map)['stock'] is List) {
      for (final x in (b['result'] as Map)['stock'] as List) {
        if (x is Map && x['itemId'] is int) rows.add(Map<String, Object?>.from(x));
      }
    }
  } catch (_) {
    // nothing to choose from
  }
  if (!context.mounted) return;
  final usable = rows.where((x) => issue ? ((x['quantityMilli'] as int?) ?? 0) > 0 : ((x['availableMilli'] as int?) ?? 0) > 0).toList();
  if (usable.isEmpty) return _say(context, issue ? 'There is no stock to issue.' : 'There is no free stock to hold.');
  final qty = TextEditingController();
  var itemId = usable.first['itemId'] as int;
  int? from;
  final ok = await showDialog<bool>(
    context: context,
    builder: (ctx) => StatefulBuilder(
      builder: (ctx, setInner) {
        final item = usable.firstWhere((x) => x['itemId'] == itemId);
        final spots = <Map<String, Object?>>[
          if (item['locations'] is List)
            for (final l in item['locations'] as List)
              if (l is Map && l['locationId'] is int && (l['quantityMilli'] as int? ?? 0) > 0) Map<String, Object?>.from(l),
        ];
        from ??= spots.isEmpty ? null : spots.first['locationId'] as int;
        if (from != null && !spots.any((l) => l['locationId'] == from)) from = spots.isEmpty ? null : spots.first['locationId'] as int;
        final unit = (item['unit'] as String?) ?? '';
        return AlertDialog(
          title: Text(issue ? 'Issue stock to ${job.description}' : 'Hold stock for ${job.description}'),
          content: SingleChildScrollView(
            child: Column(mainAxisSize: MainAxisSize.min, children: [
              DropdownButtonFormField<int>(
                isExpanded: true, key: const Key('jobstock-item'),
                decoration: const InputDecoration(labelText: 'Which item'),
                initialValue: itemId,
                items: [for (final x in usable) DropdownMenuItem<int>(value: x['itemId'] as int, child: Text('${x['name']} (${quantityFromMilli((issue ? x['quantityMilli'] : x['availableMilli']) as int)} ${x['unit'] ?? ''})'))],
                onChanged: (v) => setInner(() {
                  itemId = v ?? itemId;
                  from = null;
                }),
              ),
              if (issue && spots.isNotEmpty)
                DropdownButtonFormField<int>(
                  isExpanded: true, key: const Key('jobstock-from'),
                  decoration: const InputDecoration(labelText: 'Take it from'),
                  initialValue: from,
                  items: [for (final l in spots) DropdownMenuItem<int>(value: l['locationId'] as int, child: Text('${l['locationName']} (${quantityFromMilli(l['quantityMilli'] as int)} $unit)'))],
                  onChanged: (v) => setInner(() => from = v ?? from),
                ),
              TextField(key: const Key('jobstock-quantity'), controller: qty, keyboardType: const TextInputType.numberWithOptions(decimal: true), decoration: InputDecoration(labelText: 'How much ($unit)')),
            ]),
          ),
          actions: [
            TextButton(onPressed: () => Navigator.of(ctx).pop(false), child: const Text('Cancel')),
            FilledButton(key: const Key('jobstock-send'), onPressed: () => Navigator.of(ctx).pop(true), child: const Text('Continue')),
          ],
        );
      },
    ),
  );
  final milli = quantityToMilli(qty.text);
  if (ok != true || !context.mounted) return;
  if (milli == null || milli < 1) return _say(context, 'Type how much as a number above zero, for example 2.5.');
  final name = usable.firstWhere((x) => x['itemId'] == itemId)['name'];
  if (issue) {
    if (from == null) return _say(context, 'There is none of that in stock to issue.');
    int? reservation;
    for (final h in job.stockHeld) {
      if (h.itemId == itemId && h.remainingMilli >= milli) reservation = h.id;
    }
    await _send(context, api, 'stock.issue', <String, Object?>{'itemId': itemId, 'locationId': from, 'quantityMilli': milli, 'issuedOn': _today(clock), 'reason': 'job', 'jobId': job.id, if (reservation != null) 'reservationId': reservation}, 'Issue $name to ${job.description}');
  } else {
    await _send(context, api, 'stock.reserve', <String, Object?>{'itemId': itemId, 'quantityMilli': milli, 'reservedOn': _today(clock), 'jobId': job.id}, 'Hold $name for ${job.description}');
  }
}

/// Carrying ALL the stock of an item at less than its book value (damaged, obsolete, slow moving...). The engine keeps the evidence with it. Only proposes.
Future<void> showWriteDownDialog(BuildContext context, EngineApi api, {required int itemId, required String itemName, DateTime Function()? clock}) async {
  final amount = TextEditingController();
  final evidence = TextEditingController();
  var reason = 'damaged';
  final ok = await showDialog<bool>(
    context: context,
    builder: (ctx) => StatefulBuilder(
      builder: (ctx, setInner) => AlertDialog(
        title: Text('Write down $itemName'),
        content: SingleChildScrollView(
          child: Column(mainAxisSize: MainAxisSize.min, children: [
            TextField(key: const Key('writedown-amount'), controller: amount, keyboardType: const TextInputType.numberWithOptions(decimal: true), decoration: const InputDecoration(labelText: 'By how much (rand)')),
            DropdownButtonFormField<String>(
              isExpanded: true, key: const Key('writedown-reason'),
              decoration: const InputDecoration(labelText: 'Why'),
              initialValue: reason,
              items: const [
                DropdownMenuItem<String>(value: 'damaged', child: Text('Damaged')),
                DropdownMenuItem<String>(value: 'obsolete', child: Text('Obsolete')),
                DropdownMenuItem<String>(value: 'slow_moving', child: Text('Slow moving')),
                DropdownMenuItem<String>(value: 'market_decline', child: Text('Market price fell')),
                DropdownMenuItem<String>(value: 'other', child: Text('Something else')),
              ],
              onChanged: (v) => setInner(() => reason = v ?? 'damaged'),
            ),
            TextField(key: const Key('writedown-evidence'), controller: evidence, maxLines: 3, decoration: const InputDecoration(labelText: 'What shows it (10 to 200 characters)')),
          ]),
        ),
        actions: [
          TextButton(onPressed: () => Navigator.of(ctx).pop(false), child: const Text('Cancel')),
          FilledButton(key: const Key('writedown-send'), onPressed: () => Navigator.of(ctx).pop(true), child: const Text('Continue')),
        ],
      ),
    ),
  );
  final minor = randToMinor(amount.text);
  final why = evidence.text.trim();
  if (ok != true || !context.mounted) return;
  if (minor == null || minor < 1) return _say(context, 'Type the amount in rand, for example 450.00.');
  if (why.length < 10 || why.length > 200) return _say(context, 'Say what shows it, in 10 to 200 characters.');
  await _send(context, api, 'stock.write_down', <String, Object?>{'itemId': itemId, 'amountMinor': minor, 'reason': reason, 'evidence': why, 'writtenDownOn': _today(clock)}, 'Write down $itemName');
}

/// 90 minutes as "1.5 h", 45 as "45 min", 120 as "2 h".
String hoursText(int minutes) {
  if (minutes < 60) return '$minutes min';
  final h = minutes / 60;
  return h == h.roundToDouble() ? '${h.round()} h' : '${h.toStringAsFixed(2).replaceFirst(RegExp(r'0+$'), '').replaceFirst(RegExp(r'\.$'), '')} h';
}

/// Time worked on a job: how long and at what hourly cost (what an hour of that person costs the business, no VAT). It becomes part of what the job cost. Only proposes.
Future<void> showLogTimeDialog(BuildContext context, EngineApi api, {required JobEntry job, DateTime Function()? clock}) async {
  final hours = TextEditingController();
  final rate = TextEditingController();
  final note = TextEditingController();
  // the people on staff, so a name can stand in for typing the rate each time (none listed is fine: the rate is typed)
  var staff = <PartyEntry>[];
  try {
    final r = await api.parties(role: 'worker');
    staff = (parsePartyList(r.status, r.body) ?? <PartyEntry>[]).where((x) => x.isWorker).toList();
  } catch (_) {}
  if (!context.mounted) return;
  PartyEntry? who;
  final ok = await showDialog<bool>(
    context: context,
    builder: (ctx) => AlertDialog(
      title: Text('Log time on ${job.description}'),
      content: StatefulBuilder(
        builder: (ctx, setInner) => SingleChildScrollView(
          child: Column(mainAxisSize: MainAxisSize.min, children: [
            if (staff.isNotEmpty)
              DropdownButtonFormField<int?>(
                isExpanded: true, key: const Key('time-worker'),
                initialValue: who?.id,
                decoration: const InputDecoration(labelText: 'Who did the work'),
                items: [
                  const DropdownMenuItem<int?>(value: null, child: Text('Not named')),
                  for (final p in staff) DropdownMenuItem<int?>(value: p.id, child: Text(p.hourlyRateMinor.isEmpty ? p.name : '${p.name} · R${(int.parse(p.hourlyRateMinor) / 100).toStringAsFixed(2)} an hour')),
                ],
                onChanged: (id) => setInner(() {
                  who = id == null ? null : staff.firstWhere((x) => x.id == id);
                  if (who != null && who!.hourlyRateMinor.isNotEmpty) rate.text = (int.parse(who!.hourlyRateMinor) / 100).toStringAsFixed(2);
                }),
              ),
            TextField(key: const Key('time-hours'), controller: hours, keyboardType: const TextInputType.numberWithOptions(decimal: true), decoration: const InputDecoration(labelText: 'How many hours (for example 2.5)')),
            TextField(key: const Key('time-rate'), controller: rate, keyboardType: const TextInputType.numberWithOptions(decimal: true), decoration: InputDecoration(labelText: who == null ? 'What an hour costs you (rand)' : 'What an hour costs you (rand, leave empty to use their rate)')),
            TextField(key: const Key('time-note'), controller: note, decoration: const InputDecoration(labelText: 'What was done (optional)')),
          ]),
        ),
      ),
      actions: [
        TextButton(onPressed: () => Navigator.of(ctx).pop(false), child: const Text('Cancel')),
        FilledButton(key: const Key('time-send'), onPressed: () => Navigator.of(ctx).pop(true), child: const Text('Continue')),
      ],
    ),
  );
  final h = double.tryParse(hours.text.trim().replaceAll(',', '.'));
  final rateText = rate.text.trim();
  final r = rateText.isEmpty ? null : randToMinor(rateText);
  final what = note.text.trim();
  if (ok != true || !context.mounted) return;
  if (h == null || h <= 0 || h > 24) return _say(context, 'Type the hours as a number up to 24, for example 2.5.');
  if (rateText.isNotEmpty && r == null) return _say(context, 'Type what an hour costs you in rand, for example 120.00.');
  if (r == null && who == null) return _say(context, staff.isEmpty ? 'Type what an hour costs you in rand, for example 120.00.' : 'Type what an hour costs you in rand, for example 120.00, or choose who did the work.');
  await _send(context, api, 'job.log_time', <String, Object?>{'jobId': job.id, 'workedOn': _today(clock), 'minutes': (h * 60).round(), if (r != null) 'rateMinor': r, if (who != null) 'workerId': who!.id, if (what.isNotEmpty) 'note': what}, 'Log time on ${job.description}');
}

/// Takes back a time entry logged by mistake. Only proposes.
Future<void> voidTimeEntry(BuildContext context, EngineApi api, {required JobEntry job, required int timeId}) async {
  await _send(context, api, 'job.time_void', <String, Object?>{'jobId': job.id, 'timeId': timeId}, 'Remove time logged on ${job.description}');
}
