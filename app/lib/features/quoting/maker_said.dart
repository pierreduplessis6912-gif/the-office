// What a tap did, said where the thumb is, with the way back beside it; and how far the quote is: being made, approved, with the customer.
import 'dart:async';

import 'package:flutter/material.dart';

import '../../core/office_theme.dart';
import 'making.dart';

const Color _done = Color(0xFF2F6B46);

/// It stands there long enough to be read, then only the way back stays, small, at the side: it lay over the lines of the quote for good (found 2026-12-31).
class MakerSaid extends StatefulWidget {
  const MakerSaid({super.key, required this.said, required this.onUndo});
  final Said said;
  final VoidCallback onUndo;
  static const Duration stands = Duration(seconds: 8);

  @override
  State<MakerSaid> createState() => _MakerSaidState();
}

class _MakerSaidState extends State<MakerSaid> {
  Timer? _until;
  bool _small = false;

  void _begin() {
    _until?.cancel();
    _small = false;
    _until = Timer(MakerSaid.stands, () => setState(() => _small = true));
  }

  @override
  void initState() {
    super.initState();
    _begin();
  }

  @override
  void didUpdateWidget(MakerSaid old) {
    super.didUpdateWidget(old);
    if (!identical(old.said, widget.said)) _begin();
  }

  @override
  void dispose() {
    _until?.cancel();
    super.dispose();
  }

  Widget _undo() => TextButton(key: const Key('maker-undo'), onPressed: widget.onUndo, child: const Text('Undo', style: TextStyle(color: Color(0xFFFFC9B8), fontWeight: FontWeight.w600)));

  @override
  Widget build(BuildContext context) {
    if (_small && !widget.said.undo) return const SizedBox.shrink();
    final words = Row(children: [
      Expanded(child: Padding(padding: const EdgeInsets.symmetric(vertical: 6), child: Text(widget.said.words, key: const Key('maker-said-words'), style: const TextStyle(fontSize: 15, height: 1.3, color: Colors.white)))),
      if (widget.said.undo) _undo(),
    ]);
    return Padding(
      padding: const EdgeInsets.fromLTRB(12, 0, 12, 8),
      child: Align(
        alignment: Alignment.centerRight,
        heightFactor: 1,
        child: Semantics(
          liveRegion: !_small,
          child: Material(
            key: const Key('maker-said'),
            color: OfficeColors.ink,
            elevation: 4,
            borderRadius: BorderRadius.circular(_small ? 24 : 14),
            child: Padding(
              padding: _small ? const EdgeInsets.symmetric(horizontal: 4) : const EdgeInsets.fromLTRB(16, 4, 4, 4),
              child: ConstrainedBox(constraints: const BoxConstraints(minHeight: 48), child: _small ? _undo() : words),
            ),
          ),
        ),
      ),
    );
  }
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
