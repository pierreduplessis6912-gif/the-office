// The small print of a quote: its date, until when it stands, a reference, whether VAT is added where nobody said yet, starting over, and for a quote that is made, what else can be done with it. Put away until it is wanted, since most quotes need none of it.
import 'package:flutter/material.dart';

import '../../core/office_theme.dart';
import '../../core/ui/day_field.dart';

class MakerDetails extends StatelessWidget {
  const MakerDetails({super.key, required this.open, required this.date, required this.until, required this.reference, required this.askVat, required this.onVat, required this.onOpen, required this.locked, this.onOver, this.onHistory, this.onLinks});
  final bool open, askVat, locked;
  final TextEditingController date, until, reference;
  final ValueChanged<bool> onVat;
  final VoidCallback onOpen;
  final VoidCallback? onOver, onHistory, onLinks;

  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.symmetric(horizontal: 20),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          if (askVat) ...[
            const Padding(padding: EdgeInsets.only(top: 14, bottom: 4), child: Text('Is VAT added to these prices?', style: TextStyle(fontSize: 14, color: OfficeColors.quiet))),
            Wrap(spacing: 8, children: [
              for (final (on, words) in const <(bool, String)>[(true, 'Yes, on top'), (false, 'No VAT')]) ActionChip(key: Key(on ? 'maker-plus_vat' : 'maker-no_vat'), label: Text(words), onPressed: () => onVat(on)),
            ]),
          ],
          if (open && !locked) ...[
            DayField(key: const Key('maker-date'), controller: date, label: 'Date'),
            DayField(key: const Key('maker-until'), controller: until, label: 'Valid until', optional: true),
            TextField(key: const Key('maker-reference'), controller: reference, decoration: const InputDecoration(labelText: 'Reference (optional)')),
          ],
          Wrap(children: [
            if (!locked) TextButton(key: const Key('maker-more'), onPressed: onOpen, child: Text(open ? 'Less' : 'Date and reference')),
            if (onLinks != null) TextButton(key: const Key('maker-links'), onPressed: onLinks, child: const Text('Links')),
            if (onHistory != null) TextButton(key: const Key('maker-history'), onPressed: onHistory, child: const Text('What was recorded')),
            if (onOver != null) TextButton(key: const Key('maker-over'), onPressed: onOver, child: const Text('Start over')),
          ]),
        ]),
      );
}

/// Why a made quote cannot be worked on here, and what can be done instead.
class MakerShut extends StatelessWidget {
  const MakerShut({super.key, required this.why, required this.onAgain, required this.onLook});
  final String why;
  final VoidCallback onAgain, onLook;

  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.all(20),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text(why, key: const Key('maker-shut'), style: const TextStyle(fontSize: 16, height: 1.4)),
          const SizedBox(height: 8),
          Wrap(spacing: 8, children: [
            TextButton(key: const Key('maker-read-again'), onPressed: onAgain, child: const Text('Try again')),
            TextButton(key: const Key('maker-look'), onPressed: onLook, child: const Text('Look at the quote')),
          ]),
        ]),
      );
}
