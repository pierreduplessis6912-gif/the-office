// What goes with a product: shown on its page (and from a quote), and set once on a page of its own. A quote then brings the underlay, the adhesive and the extra for cutting along by itself.
import 'package:flutter/material.dart';

import '../../data/goes_with.dart';
import '../../data/quote_draft.dart' show QuoteDraftApi;
import '../../data/stock.dart' show qtyText;
import '../../engine/engine_api.dart';
import '../../engine/money_input.dart' show quantityToMilli;
import '../office_theme.dart';
import '../page_scope.dart';
import '../unit_words.dart';
import 'approval_here.dart';
import 'find_product.dart';

Future<ProductSystem?> readSystem(EngineApi api, int itemId) async {
  try {
    final r = await api.read('/engine/item-systems?itemId=$itemId');
    return parseSystem(r.status, r.body);
  } on Object {
    return null;
  }
}

/// The part of a product's page. Nothing at all where it cannot be read.
class GoesWith extends StatefulWidget {
  const GoesWith({super.key, required this.api, required this.itemId, required this.name, required this.unit});
  final EngineApi api;
  final int itemId;
  final String name, unit;

  @override
  State<GoesWith> createState() => _GoesWithState();
}

class _GoesWithState extends State<GoesWith> {
  ProductSystem? _system;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    final s = await readSystem(widget.api, widget.itemId);
    if (mounted) setState(() => _system = s);
  }

  Future<void> _set() async {
    await Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => GoesWithPage(api: widget.api, itemId: widget.itemId, name: widget.name, unit: widget.unit)));
    if (mounted) await _load();
  }

  @override
  Widget build(BuildContext context) {
    final s = _system;
    if (s == null) return const SizedBox.shrink();
    const quiet = TextStyle(color: OfficeColors.quiet, height: 1.35);
    return Column(key: const Key('goes-with'), crossAxisAlignment: CrossAxisAlignment.start, children: [
      const Padding(padding: EdgeInsets.only(top: 20, bottom: 6), child: Text('What goes with it', style: TextStyle(fontSize: 16, fontWeight: FontWeight.w700))),
      if (!s.recorded) const Text('Nothing said yet. Say it once, and every quote brings it along.', style: quiet),
      if (s.recorded && s.wastagePercent == 0 && s.along.isEmpty) const Text('It needs nothing with it.', style: quiet),
      if (s.wastagePercent > 0) Text('${qtyText((s.wastagePercent * 1000).round())}% extra for cutting', style: const TextStyle(height: 1.5)),
      for (final a in s.along) Text('${a.name}: ${a.words(widget.unit)}', style: const TextStyle(height: 1.5)),
      if (widget.api is QuoteDraftApi) TextButton(key: const Key('goes-with-set'), style: TextButton.styleFrom(padding: EdgeInsets.zero), onPressed: _set, child: Text(s.recorded ? 'Change what goes with it' : 'Say what goes with it')),
    ]);
  }
}

class GoesWithPage extends StatefulWidget {
  const GoesWithPage({super.key, required this.api, required this.itemId, required this.name, required this.unit});
  final EngineApi api;
  final int itemId;
  final String name, unit;

  @override
  State<GoesWithPage> createState() => _GoesWithPageState();
}

class _GoesWithPageState extends State<GoesWithPage> {
  final TextEditingController _waste = TextEditingController();
  List<GoesAlong>? _along;
  bool _failed = false, _busy = false;
  String? _problem;

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void dispose() {
    _waste.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    final s = await readSystem(widget.api, widget.itemId);
    if (!mounted) return;
    setState(() {
      _failed = s == null;
      _along = s == null ? null : <GoesAlong>[...s.along];
      if (s != null && s.wastagePercent > 0) _waste.text = qtyText((s.wastagePercent * 1000).round());
    });
  }

  Future<void> _add() async {
    final p = await findProduct(context, widget.api, 'What goes with ${widget.name}?');
    if (p == null || !mounted) return;
    setState(() {
      _problem = p.itemId == widget.itemId ? 'A product cannot go with itself.' : _along!.any((a) => a.itemId == p.itemId) ? '${p.name} is already here.' : null;
      if (_problem == null) _along!.add(GoesAlong.fresh(p, widget.unit));
    });
  }

  Future<void> _save() async {
    final along = _along!, typed = _waste.text.trim().replaceAll(',', '.'), waste = typed.isEmpty ? 0 : num.tryParse(typed), bare = along.where((a) => a.milli == null).firstOrNull;
    final wrong = waste == null || waste < 0 || waste > 100 || (waste * 100) != (waste * 100).roundToDouble() ? 'The extra for cutting is a percent, for example 10.' : bare != null ? 'Say how much ${bare.name} it takes.' : null;
    if (wrong != null) return setState(() => _problem = wrong);
    setState(() {
      _busy = true;
      _problem = null;
    });
    final sent = await sendForm(context, widget.api, 'item.system.set', <String, Object?>{'itemId': widget.itemId, if (waste! > 0) 'wastagePercent': waste, 'companions': <Object?>[for (final a in along) a.toJson()]}, 'What goes with ${widget.name}');
    if (!mounted) return;
    setState(() {
      _busy = false;
      _problem = sent.problem;
    });
    if (!sent.settled && !sent.waiting) return;
    if (sent.waiting) ScaffoldMessenger.maybeOf(context)?.showSnackBar(const SnackBar(content: Text(sentToWait)));
    Navigator.of(context).pop();
  }

  @override
  Widget build(BuildContext context) {
    final along = _along;
    return PageTag.record('item', widget.itemId, label: 'what goes with ${widget.name}', child: Scaffold(
      backgroundColor: OfficeColors.daylight,
      appBar: AppBar(backgroundColor: OfficeColors.daylight),
      body: SafeArea(
        child: along == null
            ? Center(child: Text(_failed ? 'This could not be read just now.' : 'Reading…', key: const Key('goes-with-state')))
            : ListView(padding: const EdgeInsets.fromLTRB(20, 0, 20, 96), children: [
                Text('What goes with ${widget.name}?', style: officeFigure(size: 24)),
                const Padding(padding: EdgeInsets.only(top: 6), child: Text('Every quote with this product brings these along, worked out for the size of the job.', style: TextStyle(color: OfficeColors.quiet, height: 1.4))),
                TextField(key: const Key('goes-with-waste'), controller: _waste, keyboardType: const TextInputType.numberWithOptions(decimal: true), decoration: const InputDecoration(labelText: 'Extra for cutting and waste', suffixText: '%')),
                for (final a in along) _Along(key: ValueKey<int>(a.itemId), along: a, mainUnit: widget.unit, onChanged: () => setState(() => _problem = null), onRemove: () => setState(() => along.remove(a))),
                Padding(padding: const EdgeInsets.only(top: 14), child: OutlinedButton.icon(key: const Key('goes-with-add'), style: OutlinedButton.styleFrom(minimumSize: const Size.fromHeight(50)), onPressed: _busy || along.length >= 12 ? null : _add, icon: const Icon(Icons.add), label: const Text('Add something that goes with it'))),
                if (_problem != null) Padding(padding: const EdgeInsets.only(top: 12), child: Text(_problem!, key: const Key('goes-with-problem'), style: const TextStyle(color: OfficeColors.care))),
                Padding(padding: const EdgeInsets.only(top: 18), child: FilledButton(key: const Key('goes-with-save'), style: FilledButton.styleFrom(minimumSize: const Size.fromHeight(52)), onPressed: _busy ? null : _save, child: Text(_busy ? 'One moment…' : 'Save'))),
              ]),
      ),
    ));
  }
}

/// One thing that goes along, and the rule for how much.
class _Along extends StatefulWidget {
  const _Along({super.key, required this.along, required this.mainUnit, required this.onChanged, required this.onRemove});
  final GoesAlong along;
  final String mainUnit;
  final VoidCallback onChanged, onRemove;

  @override
  State<_Along> createState() => _AlongState();
}

class _AlongState extends State<_Along> {
  late final TextEditingController _much = TextEditingController(text: widget.along.milli == null ? '' : qtyText(widget.along.milli!));

  @override
  void dispose() {
    _much.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final a = widget.along, one = a.unit == 'each' ? 'One' : 'One ${unitWord(a.unit).toLowerCase()}', mine = widget.mainUnit == 'each' ? 'one' : unitWord(widget.mainUnit);
    return Padding(
      padding: const EdgeInsets.only(top: 20),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Row(children: [
          Expanded(child: Text(a.name, style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w700))),
          IconButton(key: Key('along-remove-${a.itemId}'), tooltip: 'Take ${a.name} off', onPressed: widget.onRemove, icon: const Icon(Icons.close)),
        ]),
        if (a.units.length > 1)
          Wrap(spacing: 8, children: [
            for (final u in a.units)
              ChoiceChip(key: Key('along-unit-${a.itemId}-$u'), label: Text(u == 'each' ? 'Each' : 'By the ${unitWord(u).toLowerCase()}'), selected: a.unit == u, onSelected: (_) {
                a.unit = u;
                widget.onChanged();
              }),
          ]),
        Wrap(spacing: 8, children: [
          for (final (by, words) in <(GoesBy, String)>[(GoesBy.coverage, '$one covers…'), (GoesBy.perMain, 'So much for each $mine'), (GoesBy.perJob, 'The same on every job')])
            ChoiceChip(key: Key('along-${by.name}-${a.itemId}'), label: Text(words), selected: a.by == by, onSelected: (_) {
              if (a.by == by) return;
              a
                ..by = by
                ..milli = null;
              _much.clear();
              widget.onChanged();
            }),
        ]),
        TextField(
          key: Key('along-much-${a.itemId}'),
          controller: _much,
          keyboardType: const TextInputType.numberWithOptions(decimal: true),
          decoration: InputDecoration(labelText: a.question(widget.mainUnit)),
          onChanged: (t) {
            final n = quantityToMilli(t.replaceAll(',', '.'));
            a.milli = n == null || n < 1 ? null : n;
            widget.onChanged();
          },
        ),
        if (a.milli != null) Padding(padding: const EdgeInsets.only(top: 6), child: Text(a.words(widget.mainUnit), key: Key('along-words-${a.itemId}'), style: const TextStyle(color: OfficeColors.quiet))),
      ]),
    );
  }
}
