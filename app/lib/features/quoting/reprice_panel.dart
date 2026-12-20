// The dial on the quote itself: "price the quote at a margin". Turning it asks the engine what the quote would be (POST /engine/quotes/compare with a reprice) and shows the engine's figures; NOTHING is recorded. "Apply" is a held
// proposal (quotation.reprice) the person approves, which makes a new revision of the quote. Lines with no listed cost are left as they are (the engine says how many). The app computes nothing: every price arrives whole.
import 'dart:async';

import 'package:flutter/material.dart';

import '../../data/quote_compare.dart';
import '../../engine/engine_api.dart';
import '../../slice_model.dart' show parseProposal, randFromMinor;
import 'compare_parts.dart';
import 'margin_dial.dart';

class RepricePanel extends StatefulWidget {
  final EngineApi api;
  final int quotationId;
  final CompareOption original; // the quote as it stands, for the margin it is at now
  const RepricePanel({super.key, required this.api, required this.quotationId, required this.original});

  @override
  State<RepricePanel> createState() => _RepricePanelState();
}

class _RepricePanelState extends State<RepricePanel> {
  bool _open = false;
  double? _dial; // the margin the person is turning to (their own input)
  RepricedQuote? _shown; // the engine's figures for it, not recorded
  bool _reading = false;
  bool _sending = false;
  bool _sent = false;
  String? _problem;
  Timer? _timer;
  int _seq = 0;

  @override
  void dispose() {
    _timer?.cancel();
    super.dispose();
  }

  double get _start => widget.original.marginPercent ?? 30;
  double get _value => _dial ?? _start;

  void _turned(double v) {
    setState(() {
      _dial = v;
      _sent = false;
      _problem = null;
    });
    _timer?.cancel();
    final mine = ++_seq;
    _timer = Timer(const Duration(milliseconds: 160), () => _read(v, mine));
  }

  void _letGo(double v) {
    _timer?.cancel();
    _read(v, ++_seq);
  }

  Future<void> _read(double v, int mine) async {
    final api = widget.api;
    if (api is! QuoteCompareApi) return;
    setState(() => _reading = true);
    RepricedQuote? got;
    try {
      final r = await (api as QuoteCompareApi).previewQuoteReprice(quotationId: widget.quotationId, marginPercent: v);
      got = parseRepriced(r.status, r.body);
      if (got == null && mounted && mine == _seq) _problem = refusalWords(r.body, 'That margin could not be worked out. Try again.');
    } catch (_) {
      got = null;
    }
    if (!mounted || mine != _seq) return;
    setState(() {
      _reading = false;
      _shown = got;
      if (got != null) _problem = null;
    });
  }

  Future<void> _apply(RepricedQuote shown) async {
    setState(() {
      _sending = true;
      _problem = null;
    });
    String? problem;
    bool held = false;
    try {
      final r = await widget.api.propose('quotation.reprice', <String, Object?>{'quotationId': widget.quotationId, 'marginPercent': shown.marginPercent}, 'Priced the quote at ${shown.marginPercent.toStringAsFixed(1)} percent margin');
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

  String _signed(int minor) => (minor > 0 ? '+' : minor < 0 ? '\u2212' : '') + randFromMinor(minor.abs());

  @override
  Widget build(BuildContext context) {
    if (widget.api is! QuoteCompareApi) return const SizedBox.shrink();
    if (!_open) {
      return Align(
        alignment: Alignment.centerLeft,
        child: TextButton.icon(key: const Key('reprice-open'), onPressed: () => setState(() => _open = true), icon: const Icon(Icons.tune, size: 18), label: const Text('Price the quote at a margin')),
      );
    }
    if (widget.original.costMinor == 0) {
      return const Padding(key: Key('reprice-none'), padding: EdgeInsets.symmetric(vertical: 8), child: Text('No line on this quote has a listed cost yet, so there is no margin to set.', style: TextStyle(color: compareSoft)));
    }
    final shown = _shown;
    return Container(
      key: const Key('reprice-panel'),
      margin: const EdgeInsets.only(top: 8),
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(color: const Color(0xFFFFF8E8), borderRadius: BorderRadius.circular(16), border: Border.all(color: compareEdge, width: 1.5)),
      child: Column(children: [
        Row(children: [
          const Expanded(child: Text('Price the quote at a margin', style: TextStyle(fontSize: 14, fontWeight: FontWeight.w700, color: compareInk))),
          TextButton(key: const Key('reprice-close'), onPressed: () => setState(() => _open = false), child: const Text('Close')),
        ]),
        MarginDial(value: _value, marker: widget.original.marginPercent, enabled: !_sending && !_sent, onChanged: _turned, onEnd: _letGo),
        if (shown != null) ...[
          Text(randFromMinor(shown.netMinor), key: const Key('reprice-figure'), style: const TextStyle(fontSize: 22, fontWeight: FontWeight.w700, color: compareInk)),
          Text('before tax \u00B7 cost ${randFromMinor(shown.costMinor)} \u00B7 keeps ${randFromMinor(shown.profitMinor)}', style: const TextStyle(fontSize: 12.5, color: compareSoft)),
          const SizedBox(height: 6),
          Text(
            '${_signed(shown.vsNetMinor)} on the quote, profit ${_signed(shown.vsProfitMinor)}',
            key: const Key('reprice-delta'),
            style: TextStyle(fontSize: 14, fontWeight: FontWeight.w600, color: shown.vsNetMinor >= 0 ? const Color(0xFF1F6B3A) : const Color(0xFF9A3412)),
          ),
          Padding(padding: const EdgeInsets.only(top: 4), child: Text('${shown.repricedLines} ${shown.repricedLines == 1 ? 'line' : 'lines'} repriced, ${shown.leftAsIs} left as ${shown.leftAsIs == 1 ? 'it is' : 'they are'}. ${shown.note}', textAlign: TextAlign.center, style: const TextStyle(fontSize: 12, color: compareSoft))),
          const SizedBox(height: 10),
          if (_sent)
            const Text('Sent for your approval. It is waiting in Pending; the quote changes only when you approve it.', key: Key('reprice-sent'), textAlign: TextAlign.center, style: TextStyle(fontWeight: FontWeight.w600, color: compareInk))
          else
            FilledButton(
              key: const Key('reprice-apply'),
              style: FilledButton.styleFrom(backgroundColor: const Color(0xFFB5471D), minimumSize: const Size.fromHeight(48)),
              onPressed: shown.canBeApplied && !_sending && !_reading ? () => _apply(shown) : null,
              child: Text(_sending ? 'Sending\u2026' : 'Apply this margin to the quote'),
            ),
        ] else
          const Padding(padding: EdgeInsets.only(top: 6), child: Text('Turn the dial to see the quote at that margin. Nothing changes until you apply it and approve it.', textAlign: TextAlign.center, style: TextStyle(fontSize: 12.5, color: compareSoft))),
        if (_problem != null) Padding(padding: const EdgeInsets.only(top: 8), child: Text(_problem!, key: const Key('reprice-problem'), textAlign: TextAlign.center, style: const TextStyle(color: Color(0xFF9A3412)))),
      ]),
    );
  }
}
