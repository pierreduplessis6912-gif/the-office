// What if (docs/decisions/insight.md): finished work worked out again with something changed. Pierre, 2026-12-29: it "should also allow an owner to dream hypotheticals". A slider is moved and let go, and the engine says what would have been left; a new cost every month, a goal for the year and a customer who is gone are added and taken away by name.
import 'package:flutter/material.dart';

import '../../core/office_theme.dart';
import '../../data/insight.dart';
import '../../engine/engine_api.dart';
import 'insight_charts.dart' show insightGood;
import 'insight_choose.dart';

class WhatIf extends StatefulWidget {
  const WhatIf({super.key, required this.api, required this.answer, required this.onAsk, this.busy = false});
  final EngineApi api;
  final InsightAnswer answer;
  final Future<bool> Function(InsightAsk ask) onAsk;
  final bool busy;

  @override
  State<WhatIf> createState() => _WhatIfState();
}

const List<(String, String)> _levers = <(String, String)>[('pricePercent', 'What you charge'), ('materialPercent', 'What materials cost'), ('labourPercent', 'What labour costs'), ('workPercent', 'How much work there is')];

class _WhatIfState extends State<WhatIf> {
  /// Where a slider is while it is held; the engine is asked when it is let go.
  final Map<String, double> _held = <String, double>{};

  @override
  void didUpdateWidget(WhatIf old) {
    super.didUpdateWidget(old);
    if (!identical(old.answer, widget.answer)) _held.clear();
  }

  InsightAsk get _ask => widget.answer.ask;
  double _at(String k) => _held[k] ?? double.tryParse(_ask[k] ?? '') ?? 0;
  String _said(double v) => v.round() == 0 ? 'as it is' : '${v > 0 ? '+' : ''}${v.round()}%';

  Future<void> _set(String k, String? v, {Map<String, String> named = const <String, String>{}}) => widget.onAsk(_ask.but(<String, String?>{k: v}, named: named));

  Future<void> _monthly() async {
    final n = await chooseRand(context, 'A new cost every month', 'A wage, a rent, a bakkie. It shows how much more work it asks for.');
    if (n != null) await _set('monthlyMinor', '$n');
  }

  Future<void> _goal() async {
    final n = await chooseRand(context, 'What do you want to keep in a year?', 'After materials and labour on your jobs, before rent and other costs.');
    if (n != null) await _set('goalMinor', '$n');
  }

  Future<void> _without() async {
    final l = await peopleOf(widget.api, 'customer');
    if (!mounted) return;
    final id = await chooseOne<int>(context, 'Without which customer?', l);
    if (id != null) await _set('withoutId', '$id', named: <String, String>{'without': l.firstWhere((p) => p.$1 == id).$2});
  }

  Widget _bar(String words, int minor, int top, Color colour) => Padding(
        padding: const EdgeInsets.only(top: 8),
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Row(children: [Expanded(child: Text(words, style: const TextStyle(fontSize: 14, color: OfficeColors.quiet))), Text(wholeRand(minor), style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w600, color: OfficeColors.ink))]),
          const SizedBox(height: 4),
          Align(alignment: Alignment.centerLeft, child: FractionallySizedBox(widthFactor: top <= 0 || minor <= 0 ? 0.004 : (minor / top).clamp(0.004, 1.0), child: Container(height: 14, decoration: BoxDecoration(color: colour, borderRadius: const BorderRadius.all(Radius.circular(3)))))),
        ]),
      );

  @override
  Widget build(BuildContext context) {
    final a = widget.answer, was = a.reallyMinor ?? 0, would = a.wouldMinor ?? 0, top = was > would ? was : would, changed = would != was;
    Widget off(String k, String words) => InputChip(key: Key('what-if-off-$k'), label: Text(words), backgroundColor: OfficeColors.chosen, onDeleted: widget.busy ? null : () => _set(k, null), deleteButtonTooltipMessage: 'Take this off');
    Widget add(String k, String words, VoidCallback go) => ActionChip(key: Key('what-if-$k'), avatar: const Icon(Icons.add, size: 18), label: Text(words), onPressed: widget.busy ? null : go);
    String amount(String k) => wholeRand(int.tryParse(_ask[k] ?? '') ?? 0);
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      const SizedBox(height: 8),
      _bar('It really left you', was, top, OfficeColors.edge),
      if (changed) _bar('It would have left you', would, top, would < was ? OfficeColors.care : insightGood),
      const SizedBox(height: 16),
      for (final (k, words) in _levers) ...[
        Row(children: [Expanded(child: Text(words, style: const TextStyle(fontSize: 15, color: OfficeColors.ink))), Text(_said(_at(k)), key: Key('what-if-says-$k'), style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w600, color: OfficeColors.ink))]),
        Slider(
          key: Key('what-if-slide-$k'),
          activeColor: OfficeColors.edge,
          inactiveColor: OfficeColors.edge,
          thumbColor: OfficeColors.act,
          min: -50,
          max: 50,
          divisions: 100,
          value: _at(k).clamp(-50, 50).toDouble(),
          semanticFormatterCallback: (v) => '$words: ${_said(v)}',
          onChanged: widget.busy ? null : (v) => setState(() => _held[k] = v),
          onChangeEnd: (v) => _set(k, v.round() == 0 ? null : '${v.round()}'),
        ),
      ],
      const SizedBox(height: 4),
      Wrap(spacing: 8, runSpacing: 4, children: [
        if (_ask['monthlyMinor'] == null) add('monthly', 'A new cost every month', _monthly) else off('monthlyMinor', '${amount('monthlyMinor')} a month more to pay'),
        if (_ask['goalMinor'] == null) add('goal', 'A goal for the year', _goal) else off('goalMinor', 'Goal: ${amount('goalMinor')} a year'),
        if (_ask['withoutId'] == null) add('without', 'Lose a customer', _without) else off('withoutId', 'Without ${_ask.names['without'] ?? 'them'}'),
      ]),
    ]);
  }
}
