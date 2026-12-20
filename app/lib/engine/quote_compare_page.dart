// The side-by-side of a quotation and its what-if options, in the app's warm daylight look. It only READS what the engine worked out (POST /engine/quotes/compare) and shows it: the original beside up to two options, each with its price, cost,
// what it keeps and the difference from the original. Cost and margin are IN-HOUSE only: this page is for the member, never a customer. Taking an option is a held proposal (quotation.take_option) the person approves; nothing here
// records anything by itself and nothing is computed here (a figure arrives whole and is only formatted).
import 'package:flutter/material.dart';

import '../data/quote_compare.dart';
import '../data/stock.dart' show StockApi, StockItem, parseStock, qtyText;
import '../slice_model.dart' show parseProposal, randFromMinor;
import 'engine_api.dart';

const Color _ink = Color(0xFF2A2620);
const Color _soft = Color(0xFF6B6256);
const Color _paper = Color(0xFFF7F1E6);
const Color _card = Color(0xFFFFFFFF);
const Color _edge = Color(0xFFE3D6BE);

String _signed(int minor) => (minor > 0 ? '+' : minor < 0 ? '\u2212' : '') + randFromMinor(minor.abs());

class QuoteComparePage extends StatefulWidget {
  final EngineApi api;
  final int quotationId;
  final String title;
  const QuoteComparePage({super.key, required this.api, required this.quotationId, required this.title});

  @override
  State<QuoteComparePage> createState() => _QuoteComparePageState();
}

class _QuoteComparePageState extends State<QuoteComparePage> {
  QuoteCompareView? _view;
  bool _loading = true;
  bool _failed = false;
  int _picked = 0; // which option is shown beside the original
  bool _sending = false;
  bool _sent = false;
  String? _problem;
  bool _making = false;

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
    QuoteCompareView? view;
    final api = widget.api;
    try {
      if (api is QuoteCompareApi) {
        final r = await (api as QuoteCompareApi).quoteCompare(widget.quotationId);
        view = parseQuoteCompare(r.status, r.body);
      }
    } catch (_) {
      view = null;
    }
    if (!mounted) return;
    setState(() {
      _view = view;
      _failed = view == null;
      _loading = false;
      _picked = 0;
    });
  }

  Future<void> _take(CompareOption option) async {
    setState(() {
      _sending = true;
      _problem = null;
    });
    String? problem;
    bool held = false;
    try {
      final r = await widget.api.propose('quotation.take_option', <String, Object?>{'scenarioId': option.scenarioId}, 'Taken from the side-by-side: ${option.label}');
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


  Future<void> _makeOption(QuoteCompareView view) async {
    final api = widget.api;
    if (api is! QuoteCompareApi || api is! StockApi) return;
    setState(() {
      _making = true;
      _problem = null;
    });
    List<StockItem> items = <StockItem>[];
    try {
      final r = await (api as StockApi).stockItems();
      items = parseStock(r.status, r.body)?.items ?? <StockItem>[];
    } catch (_) {
      items = <StockItem>[];
    }
    if (!mounted) return;
    setState(() => _making = false);
    final swap = await showModalBottomSheet<_Swap>(
      context: context,
      isScrollControlled: true,
      backgroundColor: _paper,
      builder: (_) => _OptionSheet(lines: view.options.first.lines.where((l) => l.itemId != null).toList(), items: items),
    );
    if (swap == null || !mounted) return;
    setState(() => _making = true);
    String? problem;
    try {
      final r = await (api as QuoteCompareApi).addQuoteOption(quotationId: widget.quotationId, fromItemId: swap.fromItemId, toItemId: swap.toItemId);
      if (r.status != 200) problem = refusalWords(r.body, 'That option could not be made. Try again.');
    } catch (_) {
      problem = 'That option could not be made. Try again.';
    }
    if (!mounted) return;
    await _load();
    if (!mounted) return;
    setState(() {
      _making = false;
      _problem = problem;
      if (problem == null && _view != null) _picked = _view!.options.length - 2 < 0 ? 0 : _view!.options.length - 2;
    });
  }

  Future<void> _drop(CompareOption option) async {
    final api = widget.api;
    if (api is! QuoteCompareApi) return;
    setState(() => _making = true);
    String? problem;
    try {
      final r = await (api as QuoteCompareApi).dropQuoteOption(option.scenarioId);
      if (r.status != 200) problem = refusalWords(r.body, 'That option could not be put away. Try again.');
    } catch (_) {
      problem = 'That option could not be put away. Try again.';
    }
    if (!mounted) return;
    await _load();
    if (!mounted) return;
    setState(() {
      _making = false;
      _problem = problem;
    });
  }

  Widget _makeButton(QuoteCompareView view) {
    final others = view.options.length - 1;
    final api = widget.api;
    if (api is! StockApi || api is! QuoteCompareApi) return const SizedBox.shrink();
    return Padding(
      padding: const EdgeInsets.only(top: 10),
      child: OutlinedButton.icon(
        key: const Key('compare-make'),
        style: OutlinedButton.styleFrom(minimumSize: const Size.fromHeight(48), foregroundColor: _ink, side: const BorderSide(color: _ink, width: 1.5)),
        onPressed: _making || others >= 2 ? null : () => _makeOption(view),
        icon: const Icon(Icons.add),
        label: Text(others >= 2 ? 'Two options is the most. Put one away to try another.' : 'Try a different product'),
      ),
    );
  }

  Widget _figure(String label, CompareOption o, {bool strong = false}) {
    final margin = o.marginPercent == null ? '' : ' \u00B7 ${o.marginPercent!.toStringAsFixed(1)}%';
    return Container(
      key: Key('compare-card-${o.scenarioId}'),
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(color: strong ? const Color(0xFFFFF8E8) : _card, borderRadius: BorderRadius.circular(16), border: Border.all(color: strong ? _ink : _edge, width: 1.5)),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text(label, maxLines: 2, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w600, color: _soft)),
        const SizedBox(height: 2),
        Text(randFromMinor(o.netMinor), style: const TextStyle(fontSize: 22, fontWeight: FontWeight.w700, color: _ink)),
        Text('cost ${randFromMinor(o.costMinor)}', style: const TextStyle(fontSize: 12.5, color: _ink)),
        Text('keeps ${randFromMinor(o.profitMinor)}$margin', style: const TextStyle(fontSize: 12.5, color: _ink)),
      ]),
    );
  }

  Widget _lineRow(CompareLine line) {
    final qty = line.unit.isEmpty ? qtyText(line.quantityMilli) : '${qtyText(line.quantityMilli)} ${line.unit}';
    final tag = line.source == 'new' ? 'new' : line.source == 'carried' ? 'carried over' : '';
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 5),
      child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Expanded(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(line.description, style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w600, color: _ink)),
            Text(tag.isEmpty ? qty : '$qty \u00B7 $tag', style: const TextStyle(fontSize: 12, color: _soft)),
            if (line.why.isNotEmpty) Text(line.why, style: const TextStyle(fontSize: 12, color: Color(0xFF9A4A12))),
          ]),
        ),
        Text(line.netMinor == null ? 'no price' : randFromMinor(line.netMinor!), style: const TextStyle(fontSize: 13, color: _ink)),
      ]),
    );
  }

  Widget _body(QuoteCompareView view) {
    final original = view.options.first;
    final others = view.options.skip(1).toList();
    final option = others.isEmpty ? null : others[_picked.clamp(0, others.length - 1)];
    return ListView(padding: const EdgeInsets.all(16), children: [
      Row(children: [
        Expanded(child: Text(widget.title, style: const TextStyle(fontSize: 19, fontWeight: FontWeight.w700, color: _ink))),
        Container(
          padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
          decoration: BoxDecoration(color: const Color(0xFFEADFCB), borderRadius: BorderRadius.circular(999)),
          child: const Text('In-house only', style: TextStyle(fontSize: 12, fontWeight: FontWeight.w600, color: Color(0xFF4A4034))),
        ),
      ]),
      const SizedBox(height: 12),
      if (_problem != null && others.isEmpty) Padding(padding: const EdgeInsets.only(bottom: 8), child: Text(_problem!, key: const Key('compare-problem'), style: const TextStyle(color: Color(0xFF9A3412)))),
      if (others.isEmpty) ...[
        const Padding(
          key: Key('compare-none'),
          padding: EdgeInsets.symmetric(vertical: 16),
          child: Text('No options on this quotation yet. Pick a product on it and try a different one beside it.', style: TextStyle(color: _soft)),
        ),
        _makeButton(view),
      ] else ...[
        Wrap(spacing: 8, runSpacing: 8, children: [
          for (var i = 0; i < others.length; i++)
            ChoiceChip(
              key: Key('compare-pick-${others[i].scenarioId}'),
              label: Text(others[i].label),
              selected: i == _picked,
              onSelected: (_) => setState(() {
                _picked = i;
                _sent = false;
                _problem = null;
              }),
            ),
        ]),
        const SizedBox(height: 12),
        Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Expanded(child: _figure('Quoted: ${original.label}', original)),
          const SizedBox(width: 10),
          Expanded(child: option!.unavailable.isNotEmpty
              ? Container(padding: const EdgeInsets.all(12), decoration: BoxDecoration(color: _card, borderRadius: BorderRadius.circular(16), border: Border.all(color: _edge, width: 1.5)), child: Text('${option.label} cannot be shown: ${option.unavailable}', key: const Key('compare-unavailable'), style: const TextStyle(color: _soft)))
              : _figure(option.label, option, strong: true)),
        ]),
        if (option.unavailable.isEmpty) ...[
          const SizedBox(height: 10),
          Text(
            '${_signed(option.vsNetMinor)} on the quote, profit ${_signed(option.vsProfitMinor)} against the original',
            key: const Key('compare-delta'),
            textAlign: TextAlign.center,
            style: TextStyle(fontSize: 14, fontWeight: FontWeight.w600, color: option.vsNetMinor >= 0 ? const Color(0xFF1F6B3A) : const Color(0xFF9A3412)),
          ),
          if (option.marginNote.isNotEmpty) Padding(padding: const EdgeInsets.only(top: 6), child: Text(option.marginNote, style: const TextStyle(fontSize: 12.5, color: Color(0xFF9A4A12)))),
          if (option.note.isNotEmpty) Padding(padding: const EdgeInsets.only(top: 6), child: Text(option.note, style: const TextStyle(fontSize: 12.5, color: _soft))),
          const SizedBox(height: 12),
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 6),
            decoration: BoxDecoration(color: _card, borderRadius: BorderRadius.circular(16), border: Border.all(color: _edge, width: 1.5)),
            child: Column(children: [for (final l in option.lines) _lineRow(l)]),
          ),
          const SizedBox(height: 14),
          if (_sent)
            const Text('Sent for your approval. It is waiting in Pending; nothing changes until you approve it.', key: Key('compare-sent'), style: TextStyle(fontWeight: FontWeight.w600, color: _ink))
          else ...[
            if (_problem != null) Padding(padding: const EdgeInsets.only(bottom: 8), child: Text(_problem!, key: const Key('compare-problem'), style: const TextStyle(color: Color(0xFF9A3412)))),
            FilledButton(
              key: const Key('compare-take'),
              style: FilledButton.styleFrom(backgroundColor: const Color(0xFFB5471D), minimumSize: const Size.fromHeight(52)),
              onPressed: option.canBeTaken && !_sending ? () => _take(option) : null,
              child: Text(_sending ? 'Sending\u2026' : option.canBeTaken ? 'Take this option' : 'Some lines have no price yet'),
            ),
          ],
        ],
      ],
      if (others.isNotEmpty) _makeButton(view),
      if (option != null) Align(alignment: Alignment.centerRight, child: TextButton(key: const Key('compare-drop'), onPressed: _making ? null : () => _drop(option), child: const Text('Put this option away'))),
      if (view.note.isNotEmpty) Padding(padding: const EdgeInsets.only(top: 14), child: Text(view.note, style: const TextStyle(fontSize: 12, color: _soft))),
    ]);
  }

  @override
  Widget build(BuildContext context) {
    final view = _view;
    Widget body;
    if (_loading) {
      body = const Padding(padding: EdgeInsets.all(16), child: Text('Reading\u2026', style: TextStyle(color: _soft)));
    } else if (_failed || view == null) {
      body = const Padding(padding: EdgeInsets.all(16), child: Text('The comparison could not be read. Try again.', key: Key('compare-error')));
    } else {
      body = _body(view);
    }
    return Scaffold(
      backgroundColor: _paper,
      appBar: AppBar(
        backgroundColor: _paper,
        foregroundColor: _ink,
        elevation: 0,
        title: const Text('Compare options'),
        actions: [IconButton(key: const Key('compare-refresh'), tooltip: 'Check again', icon: const Icon(Icons.refresh), onPressed: _loading ? null : _load)],
      ),
      body: SafeArea(child: body),
    );
  }
}

class _Swap {
  final int fromItemId;
  final int toItemId;
  const _Swap(this.fromItemId, this.toItemId);
}

/// Two choices: which product on the quotation to swap out, then which product to try instead. The engine checks the rest (same unit, active, not already tried).
class _OptionSheet extends StatefulWidget {
  final List<CompareLine> lines;
  final List<StockItem> items;
  const _OptionSheet({required this.lines, required this.items});

  @override
  State<_OptionSheet> createState() => _OptionSheetState();
}

class _OptionSheetState extends State<_OptionSheet> {
  int? _from;
  String _search = '';

  @override
  void initState() {
    super.initState();
    final ids = widget.lines.map((l) => l.itemId).toSet();
    if (ids.length == 1) _from = ids.first;
  }

  @override
  Widget build(BuildContext context) {
    final seen = <int>{};
    final swappable = widget.lines.where((l) => seen.add(l.itemId!)).toList();
    final q = _search.trim().toLowerCase();
    final candidates = widget.items.where((i) => i.id != _from && (q.isEmpty || i.name.toLowerCase().contains(q) || i.sku.toLowerCase().contains(q))).toList();
    return Padding(
      padding: EdgeInsets.only(bottom: MediaQuery.of(context).viewInsets.bottom),
      child: SafeArea(
        child: ConstrainedBox(
          constraints: BoxConstraints(maxHeight: MediaQuery.of(context).size.height * 0.8),
          child: ListView(padding: const EdgeInsets.all(16), shrinkWrap: true, children: [
            const Text('Try a different product', style: TextStyle(fontSize: 18, fontWeight: FontWeight.w700, color: _ink)),
            const SizedBox(height: 10),
            const Text('Swap out', style: TextStyle(fontSize: 12, fontWeight: FontWeight.w600, color: _soft)),
            if (swappable.isEmpty) const Padding(padding: EdgeInsets.symmetric(vertical: 8), child: Text('No line on this quotation is for a stock product, so there is nothing to swap.', key: Key('compare-sheet-empty'), style: TextStyle(color: _soft))),
            Wrap(spacing: 8, runSpacing: 8, children: [
              for (final l in swappable)
                ChoiceChip(key: Key('compare-from-${l.itemId}'), label: Text(l.description), selected: _from == l.itemId, onSelected: (_) => setState(() => _from = l.itemId)),
            ]),
            if (_from != null) ...[
              const SizedBox(height: 14),
              const Text('Use instead', style: TextStyle(fontSize: 12, fontWeight: FontWeight.w600, color: _soft)),
              TextField(key: const Key('compare-search'), decoration: const InputDecoration(hintText: 'Search products'), onChanged: (v) => setState(() => _search = v)),
              if (candidates.isEmpty) const Padding(padding: EdgeInsets.symmetric(vertical: 8), child: Text('No other products found.', style: TextStyle(color: _soft))),
              for (final i in candidates)
                ListTile(
                  key: Key('compare-to-${i.id}'),
                  contentPadding: EdgeInsets.zero,
                  title: Text(i.name, style: const TextStyle(fontWeight: FontWeight.w600, color: _ink)),
                  subtitle: Text(i.unit.isEmpty ? i.sku : '${i.sku.isEmpty ? '' : '${i.sku} \u00B7 '}per ${i.unit}', style: const TextStyle(color: _soft)),
                  onTap: () => Navigator.of(context).pop(_Swap(_from!, i.id)),
                ),
            ],
          ]),
        ),
      ),
    );
  }
}
