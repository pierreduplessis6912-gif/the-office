// What became of things, on the job's page (docs/decisions/snags.md, section 6): the snags that were put right, and every order with something on it for this job. Pierre, 2027-01-01: "Once snags are complete it doesnt get logged on the job card, even additional orders, just wondering where it goes?"
import 'package:flutter/material.dart';

import '../../core/office_theme.dart';
import '../../core/plain_words.dart';
import '../../data/snag.dart';
import '../../slice_model.dart' show randFromMinor;

const TextStyle _quiet = TextStyle(fontSize: 14, color: OfficeColors.quiet, height: 1.35);
Widget _head(String words) => Padding(padding: const EdgeInsets.only(top: 20, bottom: 6), child: Text(words, style: const TextStyle(fontSize: 12, letterSpacing: 1.2, color: OfficeColors.quiet, fontWeight: FontWeight.w600)));

class FixedSnags extends StatelessWidget {
  const FixedSnags({super.key, required this.snags});
  final List<FixedSnag> snags;

  @override
  Widget build(BuildContext context) => Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        _head('SNAGS PUT RIGHT'),
        for (final s in snags)
          Padding(
            key: Key('fixed-${s.id}'),
            padding: const EdgeInsets.symmetric(vertical: 8),
            child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
              const Padding(padding: EdgeInsets.only(top: 1, right: 10), child: Icon(Icons.check_circle_outline, size: 20, color: OfficeColors.good)),
              Expanded(
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text(plain(s.note), style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w500)),
                  Text(<String>['Put right${s.fixedOn == null ? '' : ' on ${dayWords(s.fixedOn!)}'}${s.fixer == null ? '' : ' by ${s.fixer}'}', for (final u in s.used) plain(u), for (final l in s.local) '${plain(l)}, bought locally'].join('\n'), key: Key('fixed-words-${s.id}'), style: _quiet),
                ]),
              ),
              if ((s.costMinor ?? 0) > 0) Padding(padding: const EdgeInsets.only(left: 10), child: Text(randFromMinor(s.costMinor!))),
            ]),
          ),
      ]);
}

String orderStands(JobOrder o) => switch (o.stands) {
      'here' => 'It came',
      'cancelled' => 'Cancelled',
      _ => '${o.part ? 'Some of it came' : 'On the way'}${o.expectedOn == null ? '' : ', due ${dayWords(o.expectedOn!)}'}',
    };

class JobOrders extends StatelessWidget {
  const JobOrders({super.key, required this.orders, required this.onOpen});
  final List<JobOrder> orders;
  final ValueChanged<int> onOpen;

  @override
  Widget build(BuildContext context) => Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        _head('ORDERS FOR THIS JOB'),
        for (final o in orders)
          ListTile(
            key: Key('job-order-${o.id}'),
            dense: true,
            contentPadding: EdgeInsets.zero,
            title: Text('Order${o.number == null ? '' : ' #${o.number}'}, ${o.supplier}', style: const TextStyle(fontSize: 16)),
            subtitle: Text('${orderStands(o)}${o.snag == null ? '' : '. For the snag: ${plain(o.snag!)}'}', key: Key('job-order-words-${o.id}'), style: _quiet),
            trailing: const Icon(Icons.chevron_right),
            onTap: () => onOpen(o.id),
          ),
      ]);
}
