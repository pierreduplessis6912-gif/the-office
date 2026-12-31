// What a tap did, said where the thumb is, with the way back beside it; and how far the quote is: being made, approved, with the customer.
import 'package:flutter/material.dart';

import '../../core/office_theme.dart';
import 'making.dart';

const Color _done = Color(0xFF2F6B46);

class MakerSaid extends StatelessWidget {
  const MakerSaid({super.key, required this.said, required this.onUndo});
  final Said said;
  final VoidCallback onUndo;

  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.fromLTRB(12, 0, 12, 8),
        child: Semantics(
          liveRegion: true,
          child: Material(
            key: const Key('maker-said'),
            color: OfficeColors.ink,
            elevation: 4,
            borderRadius: BorderRadius.circular(14),
            child: Padding(
              padding: const EdgeInsets.fromLTRB(16, 4, 4, 4),
              child: ConstrainedBox(
                constraints: const BoxConstraints(minHeight: 48),
                child: Row(children: [
                  Expanded(child: Padding(padding: const EdgeInsets.symmetric(vertical: 6), child: Text(said.words, key: const Key('maker-said-words'), style: const TextStyle(fontSize: 15, height: 1.3, color: Colors.white)))),
                  if (said.undo) TextButton(key: const Key('maker-undo'), onPressed: onUndo, child: const Text('Undo', style: TextStyle(color: Color(0xFFFFC9B8), fontWeight: FontWeight.w600))),
                ]),
              ),
            ),
          ),
        ),
      );
}

class MakerStage extends StatelessWidget {
  const MakerStage({super.key, required this.at, required this.words});
  final int at;
  final List<String> words;

  @override
  Widget build(BuildContext context) => Semantics(
        label: words[at],
        excludeSemantics: true,
        child: Padding(
          padding: const EdgeInsets.fromLTRB(20, 0, 20, 8),
          child: Row(children: [
            for (final (i, w) in words.indexed) ...[
              if (i > 0) const SizedBox(width: 6),
              Expanded(
                child: Container(
                  decoration: BoxDecoration(border: Border(top: BorderSide(width: 3, color: i == at ? OfficeColors.act : i < at ? _done : OfficeColors.line))),
                  padding: const EdgeInsets.only(top: 4),
                  child: Text(w, key: Key('maker-stage-$i'), maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(fontSize: 13, color: i == at ? OfficeColors.ink : OfficeColors.quiet, fontWeight: i == at ? FontWeight.w600 : FontWeight.w400)),
                ),
              ),
            ],
          ]),
        ),
      );
}
