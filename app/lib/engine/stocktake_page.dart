// A stocktake of ONE location: pick the place, type what was actually counted against what the books say, and send it. Only the items the person typed a count for are sent; "count everything I did not list as zero" is a switch that is off until
// chosen. The engine works out the variances and shows them to the approver; nothing here works out a difference.
import 'package:flutter/material.dart';

import '../slice_model.dart' show parseProposal;
import 'assistant_model.dart' show quantityFromMilli;
import 'engine_api.dart';
import 'money_input.dart';

class StocktakePage extends StatefulWidget {
  final EngineApi api;
  final DateTime Function()? clock;
  const StocktakePage({super.key, required this.api, this.clock});

  @override
  State<StocktakePage> createState() => _StocktakePageState();
}

class _StocktakePageState extends State<StocktakePage> {
  List<Map<String, Object?>> _stock = <Map<String, Object?>>[];
  List<Map<String, Object?>> _places = <Map<String, Object?>>[];
  final Map<int, TextEditingController> _counted = <int, TextEditingController>{};
  final _note = TextEditingController();
  int? _place;
  bool _complete = false;
  bool _loading = true;
  bool _failed = false;
  bool _sending = false;
  bool _sent = false;
  String? _problem;

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void dispose() {
    for (final c in _counted.values) {
      c.dispose();
    }
    _note.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    var failed = false;
    var stock = <Map<String, Object?>>[];
    var places = <Map<String, Object?>>[];
    try {
      final r = await widget.api.read('/engine/stock');
      final b = r.body;
      if (r.status == 200 && b is Map && b['result'] is Map) {
        final res = b['result'] as Map;
        if (res['stock'] is List) {
          for (final x in res['stock'] as List) {
            if (x is Map && x['itemId'] is int) stock.add(Map<String, Object?>.from(x));
          }
        }
        if (res['locations'] is List) {
          for (final x in res['locations'] as List) {
            if (x is Map && x['id'] is int) places.add(Map<String, Object?>.from(x));
          }
        }
      } else {
        failed = true;
      }
    } catch (_) {
      failed = true;
    }
    if (!mounted) return;
    setState(() {
      _stock = stock;
      _places = places;
      _place = places.isEmpty ? null : places.first['id'] as int;
      _failed = failed;
      _loading = false;
    });
  }

  /// What the books say is at the chosen place, item by item.
  List<Map<String, Object?>> _rowsHere() {
    final out = <Map<String, Object?>>[];
    for (final it in _stock) {
      if (it['locations'] is! List) continue;
      for (final l in it['locations'] as List) {
        if (l is Map && l['locationId'] == _place && (l['quantityMilli'] as int? ?? 0) > 0) {
          out.add(<String, Object?>{'itemId': it['itemId'], 'name': it['name'], 'unit': it['unit'], 'quantityMilli': l['quantityMilli']});
        }
      }
    }
    return out;
  }

  String _today() {
    final d = (widget.clock ?? DateTime.now)();
    String two(int n) => n.toString().padLeft(2, '0');
    return '${d.year.toString().padLeft(4, '0')}-${two(d.month)}-${two(d.day)}';
  }

  Future<void> _send() async {
    final here = _rowsHere();
    final lines = <Map<String, Object?>>[];
    for (final r in here) {
      final c = _counted[r['itemId'] as int];
      final text = c == null ? '' : c.text.trim();
      if (text.isEmpty) continue;
      final milli = quantityToMilli(text);
      if (milli == null) return setState(() => _problem = 'Type the count for ${r['name']} as a number, for example 12 or 2.5.');
      lines.add(<String, Object?>{'itemId': r['itemId'], 'countedMilli': milli});
    }
    if (lines.isEmpty && !_complete) return setState(() => _problem = 'Type at least one count first.');
    final note = _note.text.trim();
    setState(() {
      _sending = true;
      _problem = null;
    });
    String? problem;
    var held = false;
    try {
      final r = await widget.api.propose('stock.count', <String, Object?>{'locationId': _place, 'countedOn': _today(), if (_complete) 'complete': true, if (note.isNotEmpty) 'note': note, 'lines': lines}, 'Added from the Stocktake page');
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
    final Widget body;
    if (_loading) {
      body = const Center(child: Text('Reading…'));
    } else if (_failed || _places.isEmpty) {
      body = const Center(child: Padding(padding: EdgeInsets.all(24), child: Text('The stock could not be read, or there is no location yet.', key: Key('stocktake-error'))));
    } else if (_sent) {
      body = ListView(padding: const EdgeInsets.all(16), children: const [
        Text('Sent for approval', key: Key('stocktake-sent'), style: TextStyle(fontSize: 18, fontWeight: FontWeight.w600)),
        Padding(padding: EdgeInsets.symmetric(vertical: 8), child: Text('It is waiting under To approve, where you will see the differences the engine worked out. Nothing changes until you approve it. If the stock moves before then, it asks you to count again.')),
      ]);
    } else {
      final here = _rowsHere();
      body = ListView(padding: const EdgeInsets.all(16), children: [
        const Text('Count the stock', style: TextStyle(fontSize: 22, fontWeight: FontWeight.w600)),
        DropdownButtonFormField<int>(
          key: const Key('stocktake-place'),
          decoration: const InputDecoration(labelText: 'Where are you counting'),
          initialValue: _place,
          items: [for (final p in _places) DropdownMenuItem<int>(value: p['id'] as int, child: Text('${p['name']}'))],
          onChanged: (v) => setState(() => _place = v),
        ),
        const SizedBox(height: 8),
        if (here.isEmpty) const Text('The books show nothing at this place. Pick another, or add stock first.', key: Key('stocktake-empty')),
        for (final r in here)
          Padding(
            padding: const EdgeInsets.symmetric(vertical: 4),
            child: Row(children: [
              Expanded(child: Text('${r['name']}\nBooks: ${quantityFromMilli(r['quantityMilli'] as int)} ${r['unit'] ?? ''}')),
              SizedBox(
                width: 110,
                child: TextField(
                  key: Key('stocktake-count-${r['itemId']}'),
                  controller: _counted.putIfAbsent(r['itemId'] as int, () => TextEditingController()),
                  keyboardType: const TextInputType.numberWithOptions(decimal: true),
                  decoration: const InputDecoration(labelText: 'Counted'),
                ),
              ),
            ]),
          ),
        SwitchListTile(key: const Key('stocktake-complete'), contentPadding: EdgeInsets.zero, title: const Text('Count what I did not list as zero'), subtitle: const Text('Only if you counted the whole place.'), value: _complete, onChanged: (v) => setState(() => _complete = v)),
        TextField(key: const Key('stocktake-note'), controller: _note, decoration: const InputDecoration(labelText: 'Note (optional)')),
        if (_problem != null) Padding(padding: const EdgeInsets.only(top: 8), child: Text(_problem!, key: const Key('stocktake-problem'), style: const TextStyle(color: Color(0xFFB3261E)))),
        const SizedBox(height: 12),
        FilledButton(key: const Key('stocktake-send'), onPressed: _sending ? null : _send, child: Text(_sending ? 'Sending…' : 'Send for approval')),
      ]);
    }
    return Scaffold(appBar: AppBar(title: const Text('Stocktake')), body: SafeArea(child: body));
  }
}
