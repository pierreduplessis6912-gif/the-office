// A message The Office wrote for somebody else (docs/decisions/orb-ask.md, "A reminder to a customer"): the words to check and change, then Send on WhatsApp or Copy. Sending is the person's own act, from their own phone; The Office sends nothing itself.
import 'package:flutter/material.dart';

import '../office_theme.dart';
import '../orb_answer.dart';

class LetterCard extends StatefulWidget {
  const LetterCard({super.key, required this.letter, required this.send});
  final OrbLetter letter;
  final SendLetter send;

  @override
  State<LetterCard> createState() => _LetterCardState();
}

class _LetterCardState extends State<LetterCard> {
  late final TextEditingController _text = TextEditingController(text: widget.letter.message);
  bool _busy = false;
  String? _said;

  @override
  void dispose() {
    _text.dispose();
    super.dispose();
  }

  Future<void> _go({required bool copy}) async {
    final words = _text.text.trim();
    if (_busy) return;
    if (words.isEmpty) {
      setState(() => _said = 'There is nothing to send.');
      return;
    }
    FocusManager.instance.primaryFocus?.unfocus();
    setState(() { _busy = true; _said = null; });
    String said;
    try {
      said = await widget.send(widget.letter, words, copy: copy);
    } catch (_) {
      said = 'That could not be done just now. Try again.';
    }
    if (mounted) setState(() { _busy = false; _said = said; });
  }

  @override
  Widget build(BuildContext context) => Container(
        key: const Key('letter-card'),
        margin: const EdgeInsets.only(top: 8),
        padding: const EdgeInsets.all(14),
        decoration: BoxDecoration(color: OfficeColors.daylight, borderRadius: BorderRadius.circular(16), border: Border.all(color: OfficeColors.line)),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text(widget.letter.phone == null ? 'To ${widget.letter.to}. No number is saved, so WhatsApp will ask who to send it to.' : 'To ${widget.letter.to}, ${widget.letter.phone}', key: const Key('letter-to'), style: const TextStyle(fontSize: 13, color: OfficeColors.quiet)),
          TextField(key: const Key('letter-text'), controller: _text, enabled: !_busy, maxLines: null, keyboardType: TextInputType.multiline, style: const TextStyle(fontSize: 15, height: 1.35, color: OfficeColors.ink), decoration: const InputDecoration(border: InputBorder.none, isDense: true)),
          if (widget.letter.record != null) const Text('A link to the invoice goes with it.', style: TextStyle(fontSize: 12, color: OfficeColors.quiet)),
          const SizedBox(height: 10),
          Wrap(spacing: 10, runSpacing: 6, crossAxisAlignment: WrapCrossAlignment.center, children: [
            FilledButton(key: const Key('letter-send'), onPressed: _busy ? null : () => _go(copy: false), style: FilledButton.styleFrom(backgroundColor: OfficeColors.orb, minimumSize: const Size(0, 48)), child: Text(_busy ? 'One moment…' : 'Send on WhatsApp')),
            TextButton(key: const Key('letter-copy'), onPressed: _busy ? null : () => _go(copy: true), child: const Text('Copy')),
          ]),
          if (_said != null) Padding(padding: const EdgeInsets.only(top: 6), child: Text(_said!, key: const Key('letter-said'), style: const TextStyle(fontSize: 13, color: OfficeColors.quiet))),
        ]),
      );
}
