// Order it, or get it locally (docs/decisions/snags.md, section 6). Pierre, 2027-01-01, of the chip that stood here: "it appears before you place the order does nothing, then on the confirmation page if you change your mind you cant". Two choices beside each other, the chosen one plainly on, with what it means under it; the same wherever something is to be bought, and changed as often as one likes until it is ordered.
import 'package:flutter/material.dart';

import '../office_theme.dart';
import 'segments.dart';

class OrderOrLocal extends StatelessWidget {
  const OrderOrLocal({super.key, required this.id, required this.local, required this.onPick, this.orders = 'From the supplier', this.busy = false});

  /// What the keys end with.
  final String id;
  final bool local, busy;
  final ValueChanged<bool> onPick;

  /// What ordering it means, when that is the choice: who from, for how much.
  final String orders;

  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.only(top: 8, bottom: 2),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Segments(names: const <String>['Order it', 'Get it locally'], at: local ? 1 : 0, keys: 'buy-$id', onPick: (i) { if (!busy && (i == 1) != local) onPick(i == 1); }),
          const SizedBox(height: 6),
          Text(local ? 'It is on your shopping list, and on no order.' : orders, key: Key('buy-says-$id'), style: const TextStyle(fontSize: 14, color: OfficeColors.quiet)),
        ]),
      );
}
