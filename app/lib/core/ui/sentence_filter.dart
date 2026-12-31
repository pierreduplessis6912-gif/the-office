// A list that is narrowed by changing words in a sentence (drawn 2026-12-31; docs/decisions/touch.md): "Four quotes still waiting, over R10,000, largest first." A word with a line under it is tapped, and its choices stand under the sentence.
import 'package:flutter/material.dart';

import '../office_theme.dart';

/// One word that can be changed: what stands before it, and what it can be, each as (value, how it reads in the sentence, how it reads as a choice).
class SentenceWord {
  const SentenceWord(this.id, this.before, this.choices, this.at);
  final String id, before, at;
  final List<(String, String, String)> choices;
  String get says => choices.firstWhere((c) => c.$1 == at, orElse: () => choices.first).$2;
}

class SentenceFilter extends StatefulWidget {
  const SentenceFilter({super.key, required this.start, required this.words, required this.onChange});

  /// What the sentence begins with: how many there are.
  final String start;
  final List<SentenceWord> words;
  final void Function(String id, String value) onChange;

  @override
  State<SentenceFilter> createState() => _SentenceFilterState();
}

class _SentenceFilterState extends State<SentenceFilter> {
  String? _open;

  @override
  Widget build(BuildContext context) {
    final open = widget.words.where((w) => w.id == _open).firstOrNull, plainWords = officeFigure(size: 25).copyWith(height: 1.3);
    return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      Wrap(crossAxisAlignment: WrapCrossAlignment.center, spacing: 6, runSpacing: 4, children: [
        Text(widget.start, key: const Key('sentence-start'), style: plainWords),
        for (final w in widget.words) ...[
          if (w.before.isNotEmpty) Text(w.before, style: plainWords),
          Semantics(
            button: true,
            expanded: _open == w.id,
            label: '${w.before} ${w.says}. Change this'.trim(),
            excludeSemantics: true,
            child: InkWell(
              key: Key('sentence-${w.id}'),
              onTap: () => setState(() => _open = _open == w.id ? null : w.id),
              borderRadius: BorderRadius.circular(8),
              child: Container(
                constraints: const BoxConstraints(minHeight: 44),
                padding: const EdgeInsets.symmetric(horizontal: 3),
                alignment: Alignment.centerLeft,
                decoration: BoxDecoration(color: _open == w.id ? OfficeColors.chosen : null, border: Border(bottom: BorderSide(width: 2, color: _open == w.id ? OfficeColors.ink : OfficeColors.edge))),
                child: Text(w.says, style: plainWords),
              ).narrow,
            ),
          ),
        ],
      ]),
      if (open != null)
        Padding(
          padding: const EdgeInsets.only(top: 12),
          child: Wrap(spacing: 8, runSpacing: 4, children: [
            for (final (v, _, words) in open.choices)
              ChoiceChip(key: Key('sentence-${open.id}-$v'), label: Text(words), selected: v == open.at, onSelected: (_) => widget.onChange(open.id, v)),
          ]),
        ),
    ]);
  }
}

extension on Container {
  /// As wide as its words, not as the line.
  Widget get narrow => IntrinsicWidth(child: this);
}

const List<String> _counts = <String>['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve'];
String countWords(int n, String one, String many) => '${n < _counts.length ? _counts[n] : n} ${n == 1 ? one : many}';
