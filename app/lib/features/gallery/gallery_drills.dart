// The drill-down samples for the gallery: three kinds of card, and the small orb answer that opens one of them. Sample words only; nothing here is business data.
import 'package:flutter/material.dart';

import '../../core/office_theme.dart';
import '../../core/ui/charts.dart';
import '../../core/ui/drill_sheet.dart';
import '../../core/ui/figure.dart';
import '../../core/ui/orb_reply.dart';
import '../../core/ui/room_row.dart';

void openInvoice(BuildContext context, Offset origin) => showDrill(context, origin: origin, label: 'Invoice 17', builder: (c) => DrillCard(children: [
      const DrillStory('Invoice 17 to Mokoena was due on 10 December and has not been paid.'),
      const Figure(value: 'R 12 400,00', caption: 'Outstanding, 6 days late', size: 38),
      const SizedBox(height: 18),
      const Ruled('Customer', 'Mokoena & Sons'),
      const Ruled('Issued', '26 November 2026'),
      const Ruled('Due', '10 December 2026'),
      const Ruled('Laminate, 38 m²', 'R 9 100,00'),
      const Ruled('Fitting, 2 days', 'R 2 400,00'),
      const Ruled('Skirting', 'R 900,00'),
      const Ruled('Total', 'R 12 400,00', strong: true),
      const SizedBox(height: 14),
      RoomRow(label: 'Made from quote 42 and the signed job card of 24 November.', onTap: () => Navigator.of(c).maybePop()),
      DrillAction('Send a gentle reminder', onTap: () => Navigator.of(c).maybePop()),
    ]));

void openCustomer(BuildContext context, Offset origin) => showDrill(context, origin: origin, label: 'Mokoena', builder: (c) => DrillCard(children: [
      const DrillStory('Mokoena has been with you since March, and usually pays within two weeks.'),
      const Figure(value: 'R 12 400,00', caption: 'Owed to you now', size: 38),
      const SizedBox(height: 14),
      const Row(children: [Expanded(child: Text('Payments over the year', style: TextStyle(fontSize: 13, color: OfficeColors.quiet))), Sparkline(values: [4, 6, 5, 9, 8, 12, 10], summary: 'Payments rose over the year', width: 110, height: 30)]),
      const SizedBox(height: 10),
      RoomRow(label: 'Invoice 17', value: 'R 12 400,00', onTap: () => Navigator.of(c).maybePop()),
      RoomRow(label: 'Invoice 12', value: 'paid 3 December', onTap: () => Navigator.of(c).maybePop()),
      RoomRow(label: 'Quote 42', value: 'accepted', onTap: () => Navigator.of(c).maybePop()),
      const SizedBox(height: 10),
      DrillAction('Open the customer', onTap: () => Navigator.of(c).maybePop()),
    ]));

void openEvidence(BuildContext context, Offset origin) => showDrill(context, origin: origin, label: 'Where this comes from', builder: (c) => DrillCard(children: [
      const DrillStory('This margin comes from three invoices and two supplier bills.'),
      Container(
        height: 150,
        margin: const EdgeInsets.only(bottom: 18),
        decoration: BoxDecoration(color: OfficeColors.daylight, borderRadius: BorderRadius.circular(14), border: Border.all(color: OfficeColors.line)),
        alignment: Alignment.center,
        child: const Text('Photo of the Floornet bill, 12 December', style: TextStyle(fontSize: 13, color: OfficeColors.quiet)),
      ),
      const Ruled('Invoice 17', '+ R 12 400,00'),
      const Ruled('Invoice 15', '+ R 6 800,00'),
      const Ruled('Invoice 12', '+ R 8 900,00'),
      const Ruled('Floornet bill 881', '− R 9 100,00'),
      const Ruled('Floornet bill 902', '− R 3 450,00'),
      const Ruled('Margin', 'R 15 550,00', strong: true),
    ]));

class DrillSamples extends StatelessWidget {
  const DrillSamples({super.key});

  Widget _opener(String label, void Function(BuildContext, Offset) open) => Builder(
        builder: (c) => OutlinedButton(
          style: OutlinedButton.styleFrom(minimumSize: const Size(0, 48), foregroundColor: OfficeColors.ink, side: const BorderSide(color: OfficeColors.line), shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(24))),
          onPressed: () => open(c, originOf(c)),
          child: Text(label),
        ),
      );

  @override
  Widget build(BuildContext context) {
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      const Padding(padding: EdgeInsets.only(bottom: 8), child: Text('Three kinds of card. Each unfolds from the button you press.', style: TextStyle(fontSize: 13, color: OfficeColors.quiet))),
      Wrap(spacing: 10, runSpacing: 10, children: [_opener('An invoice', openInvoice), _opener('A customer', openCustomer), _opener('Where a figure comes from', openEvidence)]),
      const SizedBox(height: 28),
      Text('A small answer from the orb', style: officeFigure(size: 16)),
      const SizedBox(height: 12),
      Builder(builder: (c) => OrbReply(
            question: 'Has Mokoena paid invoice 17?',
            sentence: 'Not yet. It was due on 10 December, six days ago.',
            figure: 'R 12 400,00',
            figureCaption: 'Outstanding on invoice 17',
            proof: 'From invoice 17 and the three payments Mokoena has made this year.',
            onProof: () => openInvoice(c, originOf(c)),
          )),
    ]);
  }
}
