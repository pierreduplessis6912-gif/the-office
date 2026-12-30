// "Which one do you mean?", with the answers to tap (docs/decisions/orb-ask.md, "Which one, and then?"). Pierre, 2026-12-30: it asked which Nkosi "with no option for this is a new nkosi", and choosing one opened a page and dropped the quote. A tap here goes on with what was asked for; somebody new is given a name first.
import 'package:flutter/material.dart';

import '../office_theme.dart';
import '../orb_answer.dart';

class WhichOne extends StatefulWidget {
  const WhichOne({super.key, required this.which, required this.onPick});
  final OrbWhich which;

  /// [said]: the answer in words, shown while it goes on.
  final void Function(String said, Future<OrbAnswer?> Function() go) onPick;

  @override
  State<WhichOne> createState() => _WhichOneState();
}

class _WhichOneState extends State<WhichOne> {
  bool _new = false;
  late final TextEditingController _name = TextEditingController(text: _start(widget.which.name));

  static String _start(String s) => s.isEmpty ? '' : '${s[0].toUpperCase()}${s.substring(1)}';

  @override
  void dispose() {
    _name.dispose();
    super.dispose();
  }

  void _goNew() {
    final name = _name.text.trim(), go = widget.which.go;
    if (name.isEmpty || go == null) return;
    FocusManager.instance.primaryFocus?.unfocus();
    widget.onPick(name, () => go(newName: name));
  }

  Widget _row(Key key, String label, String hint, IconData icon, VoidCallback tap) => InkWell(
        key: key,
        onTap: tap,
        child: Container(
          constraints: const BoxConstraints(minHeight: 52),
          padding: const EdgeInsets.symmetric(vertical: 10),
          decoration: const BoxDecoration(border: Border(bottom: BorderSide(color: OfficeColors.line))),
          child: Row(children: [
            Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [Text(label, style: const TextStyle(fontSize: 16, color: OfficeColors.ink)), if (hint.isNotEmpty) Text(hint, style: const TextStyle(fontSize: 13, color: OfficeColors.quiet))])),
            Icon(icon, size: 20, color: OfficeColors.quiet),
          ]),
        ),
      );

  @override
  Widget build(BuildContext context) {
    final w = widget.which, go = w.go;
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, mainAxisSize: MainAxisSize.min, children: [
      for (final o in w.options.take(12)) _row(Key('which-${o.id}'), o.name, o.hint, Icons.chevron_right, () => go == null ? null : widget.onPick(o.name, () => go(id: o.id))),
      if (w.options.length > 12) Padding(padding: const EdgeInsets.only(top: 10), child: Text('And ${w.options.length - 12} more. Say more of the name.', style: const TextStyle(fontSize: 13, color: OfficeColors.quiet))),
      if (w.canBeNew && !_new) _row(const Key('which-new'), 'Somebody new', 'Not on your books yet', Icons.add, () => setState(() => _new = true)),
      if (_new)
        Padding(
          padding: const EdgeInsets.only(top: 14),
          child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            TextField(key: const Key('which-new-name'), controller: _name, autofocus: true, textCapitalization: TextCapitalization.words, textInputAction: TextInputAction.done, onSubmitted: (_) => _goNew(), decoration: const InputDecoration(labelText: 'The new customer\'s name')),
            const SizedBox(height: 12),
            FilledButton(key: const Key('which-new-go'), onPressed: _goNew, child: const Text('Go on')),
          ]),
        ),
    ]);
  }
}
