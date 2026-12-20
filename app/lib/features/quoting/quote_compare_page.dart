// The side-by-side of a quotation and its what-if options, in the app's warm daylight look. It only READS what the engine worked out (POST /engine/quotes/compare) and shows it: the original beside up to two options, each with its price, cost,
// what it keeps and the difference from the original. Cost and margin are IN-HOUSE only: this page is for the member, never a customer. Taking an option is a held proposal (quotation.take_option) the person approves; nothing here
// records anything by itself and nothing is computed here (a figure arrives whole and is only formatted).
import 'dart:async';

import 'package:flutter/material.dart';

import '../../accessibility.dart' show reducedMotion;
import '../../data/quote_compare.dart';
import '../../data/speech_input.dart';
import '../../data/stock.dart' show StockApi, StockItem, parseStock;
import '../../engine/engine_api.dart';
import '../../slice_model.dart' show parseProposal, randFromMinor;
import 'compare_parts.dart';
import 'compare_voice.dart';
import 'margin_dial.dart';
import 'option_sheet.dart';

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
  final SpeechInput? speech;
  const QuoteComparePage({super.key, required this.api, required this.quotationId, required this.title, this.speech});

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
  double? _dial; // the margin the person is turning to (their own input)
  CompareOption? _preview; // the engine's figures for it, not recorded
  Timer? _timer;
  int _seq = 0;

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void dispose() {
    _timer?.cancel();
    super.dispose();
  }

  void _resetDial() {
    _timer?.cancel();
    _seq++;
    _dial = null;
    _preview = null;
  }

  void _turned(CompareOption option, double v) {
    setState(() => _dial = v);
    _timer?.cancel();
    final mine = ++_seq;
    _timer = Timer(const Duration(milliseconds: 160), () => _runPreview(option, v, mine));
  }

  Future<void> _runPreview(CompareOption option, double v, int mine) async {
    final api = widget.api;
    if (api is! QuoteCompareApi) return;
    CompareOption? found;
    try {
      final r = await (api as QuoteCompareApi).previewQuoteMargin(quotationId: widget.quotationId, scenarioId: option.scenarioId, marginPercent: v);
      final view = parseQuoteCompare(r.status, r.body);
      if (view != null) {
        for (final o in view.options) {
          if (o.scenarioId == option.scenarioId) found = o;
        }
      }
    } catch (_) {
      found = null;
    }
    if (!mounted || mine != _seq || found == null) return;
    setState(() => _preview = found);
  }

  /// A spoken margin: the dial glides to it, then it is recorded and priced by the engine like a dial let go.
  void _glideTo(CompareOption option, double target) {
    _timer?.cancel();
    final from = _dial ?? option.priceMarginPercent ?? option.carriedMarginPercent ?? 30;
    void done() { setState(() => _dial = target); _letGo(option, target); }
    if (reducedMotion(context) || from == target) return done();
    var step = 0;
    _timer = Timer.periodic(const Duration(milliseconds: 16), (t) {
      step++;
      if (!mounted || step >= 14) {
        t.cancel();
        if (mounted) done();
        return;
      }
      final k = step / 14;
      setState(() => _dial = from + (target - from) * (1 - (1 - k) * (1 - k)));
    });
  }

  Future<void> _letGo(CompareOption option, double v) async {
    _timer?.cancel();
    _seq++;
    final api = widget.api;
    if (api is! QuoteCompareApi) return;
    setState(() {
      _making = true;
      _problem = null;
      _sent = false;
    });
    String? problem;
    try {
      final r = await (api as QuoteCompareApi).setQuoteMargin(scenarioId: option.scenarioId, marginPercent: v);
      if (r.status != 200) problem = refusalWords(r.body, 'That margin could not be set. Try again.');
    } catch (_) {
      problem = 'That margin could not be set. Try again.';
    }
    if (!mounted) return;
    final keep = _picked;
    await _load();
    if (!mounted) return;
    setState(() {
      _making = false;
      _problem = problem;
      _picked = keep;
    });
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
      _resetDial();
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
    final swap = await showModalBottomSheet<OptionSwap>(
      context: context,
      isScrollControlled: true,
      backgroundColor: _paper,
      builder: (_) => OptionSheet(lines: view.options.first.lines.where((l) => l.itemId != null).toList(), items: items),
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

  Widget _body(QuoteCompareView view) {
    final original = view.options.first;
    final others = view.options.skip(1).toList();
    final picked = others.isEmpty ? null : others[_picked.clamp(0, others.length - 1)];
    final option = (picked != null && _preview != null && _preview!.scenarioId == picked.scenarioId) ? _preview : picked;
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
                _resetDial();
                _picked = i;
                _sent = false;
                _problem = null;
              }),
            ),
        ]),
        if (picked != null && picked.unavailable.isEmpty) Padding(
          padding: const EdgeInsets.only(top: 12),
          child: Center(
            child: MarginDial(
              value: _dial ?? picked.priceMarginPercent ?? picked.carriedMarginPercent ?? 30,
              marker: picked.carriedMarginPercent,
              enabled: !_making && !_sent,
              onChanged: (v) => _turned(picked, v),
              onEnd: (v) => _letGo(picked, v),
            ),
          ),
        ),
        if (picked != null && picked.unavailable.isEmpty) Padding(
          padding: const EdgeInsets.only(top: 12),
          child: CompareVoice(
            speech: widget.speech,
            enabled: !_making && !_sent,
            current: () => _dial ?? picked.priceMarginPercent ?? picked.carriedMarginPercent ?? 30,
            quoted: picked.carriedMarginPercent,
            onMargin: (m) => _glideTo(picked, m),
          ),
        ),
        const SizedBox(height: 12),
        Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Expanded(child: compareFigure('Quoted: ${original.label}', original)),
          const SizedBox(width: 10),
          Expanded(child: option!.unavailable.isNotEmpty
              ? Container(padding: const EdgeInsets.all(12), decoration: BoxDecoration(color: _card, borderRadius: BorderRadius.circular(16), border: Border.all(color: _edge, width: 1.5)), child: Text('${option.label} cannot be shown: ${option.unavailable}', key: const Key('compare-unavailable'), style: const TextStyle(color: _soft)))
              : compareFigure(option.label, option, strong: true)),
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
            child: Column(children: [for (final l in option.lines) compareLine(l)]),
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
    if (_loading && view == null) {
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
