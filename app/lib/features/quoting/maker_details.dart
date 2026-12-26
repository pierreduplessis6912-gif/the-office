// The small print of a quote being made: its date, until when it stands, a reference, VAT, and starting over. Put away until it is wanted, since most quotes need none of it.
import 'package:flutter/material.dart';

import '../../core/office_theme.dart';
import '../../core/ui/day_field.dart';

class MakerDetails extends StatelessWidget {
  const MakerDetails({super.key, required this.open, required this.date, required this.until, required this.reference, required this.askVat, required this.pricesAre, required this.onVat, required this.onOpen, required this.onOver});
  final bool open, askVat;
  final TextEditingController date, until, reference;
  final String? pricesAre;
  final ValueChanged<String> onVat;
  final VoidCallback onOpen;
  final VoidCallback? onOver;

  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.symmetric(horizontal: 20),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          if (askVat) ...[
            const Padding(padding: EdgeInsets.only(top: 14, bottom: 4), child: Text('VAT on this quote', style: TextStyle(fontSize: 14, color: OfficeColors.quiet))),
            Wrap(spacing: 8, children: [
              for (final (are, words) in const <(String, String)>[('plus_vat', 'Added on top'), ('no_vat', 'No VAT')]) ChoiceChip(key: Key('maker-$are'), label: Text(words), selected: pricesAre == are, onSelected: (_) => onVat(are)),
            ]),
          ],
          if (open) ...[
            DayField(key: const Key('maker-date'), controller: date, label: 'Date'),
            DayField(key: const Key('maker-until'), controller: until, label: 'Valid until', optional: true),
            TextField(key: const Key('maker-reference'), controller: reference, decoration: const InputDecoration(labelText: 'Reference (optional)')),
          ],
          Wrap(children: [
            TextButton(key: const Key('maker-more'), onPressed: onOpen, child: Text(open ? 'Less' : 'Date, reference and VAT')),
            if (onOver != null) TextButton(key: const Key('maker-over'), onPressed: onOver, child: const Text('Start over')),
          ]),
        ]),
      );
}
