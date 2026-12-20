// Lines on the quote that name no product (docs/decisions/quote-cost.md section 20). The engine lists them with the products their words point at; a tap asks to link one (a held proposal, quotation.link_lines) and the person
// approves it. Nothing is guessed or linked here, no price is worked out, and linking changes no word or price on the quote.
import 'package:flutter/material.dart';

import '../../data/quote_compare.dart';
import '../../engine/engine_api.dart';
import '../../slice_model.dart' show parseProposal;
import 'compare_parts.dart';

class LinkPanel extends StatefulWidget {
  final EngineApi api;
  final int quotationId;
  final List<UnlinkedLine> lines;
  const LinkPanel({super.key, required this.api, required this.quotationId, required this.lines});

  @override
  State<LinkPanel> createState() => _LinkPanelState();
}

class _LinkPanelState extends State<LinkPanel> {
  final Set<int> _sent = <int>{};
  int? _sending;
  String? _problem;

  Future<void> _link(UnlinkedLine line, LinkCandidate c) async {
    setState(() {
      _sending = line.lineNo;
      _problem = null;
    });
    String? problem;
    bool held = false;
    try {
      final r = await widget.api.propose('quotation.link_lines', <String, Object?>{'quotationId': widget.quotationId, 'links': <Object?>[<String, Object?>{'lineNo': line.lineNo, 'itemId': c.itemId}]}, '${line.description} is ${c.name}');
      final p = parseProposal(r.status, r.body);
      held = p.held;
      if (!held) problem = p.message ?? 'That could not be sent. Try again.';
    } catch (_) {
      problem = 'That could not be sent. Try again.';
    }
    if (!mounted) return;
    setState(() {
      _sending = null;
      if (held) _sent.add(line.lineNo);
      _problem = problem;
    });
  }

  @override
  Widget build(BuildContext context) {
    if (widget.lines.isEmpty) return const SizedBox.shrink();
    return Container(
      key: const Key('link-panel'),
      margin: const EdgeInsets.only(top: 12),
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(color: const Color(0xFFFFF8E8), borderRadius: BorderRadius.circular(16), border: Border.all(color: compareEdge, width: 1.5)),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        const Text('Lines with no product behind them', style: TextStyle(fontSize: 14, fontWeight: FontWeight.w700, color: compareInk)),
        const SizedBox(height: 4),
        const Text('These cannot be costed, and a swap cannot tell what they belong with. Say which product each one is. Nothing changes until you approve it.', style: TextStyle(fontSize: 12.5, color: compareSoft)),
        for (final l in widget.lines) ...[
          const SizedBox(height: 10),
          Text(l.description, key: Key('link-line-${l.lineNo}'), style: const TextStyle(fontWeight: FontWeight.w600, color: compareInk)),
          if (_sent.contains(l.lineNo))
            Text('Sent for your approval.', key: Key('link-sent-${l.lineNo}'), style: const TextStyle(color: compareInk))
          else if (l.candidates.isEmpty)
            const Text('No product matches these words. Ask the orb: "this line is ..." and name the product.', style: TextStyle(fontSize: 12.5, color: compareSoft))
          else
            Wrap(spacing: 8, children: [
              for (final c in l.candidates)
                OutlinedButton(key: Key('link-${l.lineNo}-${c.itemId}'), onPressed: _sending == null ? () => _link(l, c) : null, child: Text(_sending == l.lineNo ? 'Sending\u2026' : 'It is ${c.name}')),
            ]),
        ],
        if (_problem != null) Padding(padding: const EdgeInsets.only(top: 8), child: Text(_problem!, key: const Key('link-problem'), style: const TextStyle(color: Color(0xFF9A3412)))),
      ]),
    );
  }
}
