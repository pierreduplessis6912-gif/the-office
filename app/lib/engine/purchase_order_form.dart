// The "raise an order" form: an order placed with a supplier. It fills the payload the assistant would (purchase_order.create) and sends it to be HELD; nothing is ordered until the owner approves it. Each line can name the stock item it is for,
// so what arrives can go into stock and what is still on order counts towards a reorder. The engine works the totals out and refuses a supplier that is not one; its own reason is shown. Currency is rand.
import 'package:flutter/material.dart';

import '../slice_model.dart' show parseProposal;
import 'assistant_model.dart';
import 'engine_api.dart';
import 'line_editor.dart';

class PurchaseOrderForm extends StatefulWidget {
  final EngineApi api;
  final VoidCallback onClose;
  final DateTime Function()? clock;
  const PurchaseOrderForm({super.key, required this.api, required this.onClose, this.clock});

  @override
  State<PurchaseOrderForm> createState() => _PurchaseOrderFormState();
}

class _PurchaseOrderFormState extends State<PurchaseOrderForm> {
  final _lines = LineEditorController();
  final _reference = TextEditingController();
  final _expected = TextEditingController();
  late final TextEditingController _date;
  List<PartyEntry> _suppliers = <PartyEntry>[];
  bool _loading = true;
  bool _failed = false;
  PartyEntry? _supplier;
  bool _sending = false;
  bool _sent = false;
  String? _problem;

  @override
  void initState() {
    super.initState();
    final d = (widget.clock ?? DateTime.now)();
    String two(int n) => n.toString().padLeft(2, '0');
    _date = TextEditingController(text: '${d.year.toString().padLeft(4, '0')}-${two(d.month)}-${two(d.day)}');
    _load();
  }

  @override
  void dispose() {
    _lines.dispose();
    _reference.dispose();
    _expected.dispose();
    _date.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    try {
      final p = await widget.api.parties(role: 'supplier');
      final list = parsePartyList(p.status, p.body);
      final picks = await loadStockPicks(widget.api);
      _lines.setItems(picks);
      if (!mounted) return;
      setState(() {
        _suppliers = (list ?? <PartyEntry>[]).where((x) => x.roles.contains('supplier')).toList();
        _failed = list == null;
        _loading = false;
      });
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _failed = true;
        _loading = false;
      });
    }
  }

  bool _isDate(String v) {
    final parsed = DateTime.tryParse(v);
    return RegExp(r'^\d{4}-\d{2}-\d{2}$').hasMatch(v) && parsed != null && parsed.toIso8601String().substring(0, 10) == v;
  }

  Future<void> _send() async {
    final s = _supplier;
    if (s == null) return setState(() => _problem = 'Choose the supplier first.');
    final ordered = _date.text.trim();
    if (!_isDate(ordered)) return setState(() => _problem = 'The order date must be a real date, like 2026-11-29.');
    final expected = _expected.text.trim();
    if (expected.isNotEmpty) {
      if (!_isDate(expected)) return setState(() => _problem = 'The expected date must be a real date, like 2026-12-06.');
      if (expected.compareTo(ordered) < 0) return setState(() => _problem = 'The expected date is before the order date.');
    }
    String? bad;
    final lines = _lines.read((p) => bad = p);
    if (lines == null) return setState(() => _problem = bad);
    final ref = _reference.text.trim();
    final payload = <String, Object?>{
      'supplierId': s.id,
      'orderedOn': ordered,
      'currency': 'ZAR',
      if (expected.isNotEmpty) 'expectedOn': expected,
      if (ref.isNotEmpty) 'reference': ref,
      'lines': lines,
      if (_lines.lineItems().isNotEmpty) 'lineItems': _lines.lineItems(),
    };
    setState(() {
      _sending = true;
      _problem = null;
    });
    String? problem;
    bool held = false;
    try {
      final r = await widget.api.propose('purchase_order.create', payload, 'Added from the Raise an order form');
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
    if (_sent) {
      return SafeArea(
        child: ListView(padding: const EdgeInsets.all(12), children: [
          const Text('Sent for approval', key: Key('order-form-sent'), style: TextStyle(fontSize: 18, fontWeight: FontWeight.w600)),
          const Padding(padding: EdgeInsets.symmetric(vertical: 8), child: Text('It is waiting under To approve, where you will see the totals the engine worked out. Nothing is ordered until you approve it.')),
          FilledButton(key: const Key('order-form-done'), onPressed: widget.onClose, child: const Text('Done')),
        ]),
      );
    }
    if (_loading) return const SafeArea(child: Padding(padding: EdgeInsets.all(12), child: Text('Reading…', style: TextStyle(color: Color(0xFF8A8A90)))));
    if (_failed) {
      return SafeArea(
        child: ListView(padding: const EdgeInsets.all(12), children: [
          const Text('The suppliers could not be read. Try again.', key: Key('order-form-error')),
          TextButton(key: const Key('order-form-cancel'), onPressed: widget.onClose, child: const Text('Close')),
        ]),
      );
    }
    return SafeArea(
      child: ListView(padding: const EdgeInsets.all(12), children: [
        const Text('Raise an order', style: TextStyle(fontSize: 18, fontWeight: FontWeight.w600)),
        const SizedBox(height: 8),
        if (_suppliers.isEmpty) const Padding(padding: EdgeInsets.only(bottom: 8), child: Text('There is no supplier yet. Add one under Customers and suppliers first.', key: Key('order-form-no-suppliers'))),
        DropdownButtonFormField<int>(
          key: const Key('order-form-supplier'),
          decoration: const InputDecoration(labelText: 'Supplier'),
          initialValue: _supplier?.id,
          items: [for (final c in _suppliers) DropdownMenuItem<int>(value: c.id, child: Text(c.name))],
          onChanged: (id) => setState(() => _supplier = id == null ? null : _suppliers.firstWhere((c) => c.id == id)),
        ),
        TextField(key: const Key('order-form-date'), controller: _date, decoration: const InputDecoration(labelText: 'Order date (YYYY-MM-DD)')),
        TextField(key: const Key('order-form-expected'), controller: _expected, decoration: const InputDecoration(labelText: 'Expected on (YYYY-MM-DD, optional)')),
        TextField(key: const Key('order-form-reference'), controller: _reference, decoration: const InputDecoration(labelText: 'Reference (optional)')),
        const SizedBox(height: 8),
        LineEditor(controller: _lines, keyPrefix: 'order-form'),
        if (_problem != null) Padding(padding: const EdgeInsets.only(top: 8), child: Text(_problem!, key: const Key('order-form-problem'), style: const TextStyle(color: Color(0xFFB3261E)))),
        const SizedBox(height: 12),
        Row(children: [
          FilledButton(key: const Key('order-form-send'), onPressed: _sending ? null : _send, child: Text(_sending ? 'Sending…' : 'Send for approval')),
          const SizedBox(width: 8),
          TextButton(key: const Key('order-form-cancel'), onPressed: widget.onClose, child: const Text('Cancel')),
        ]),
      ]),
    );
  }
}
