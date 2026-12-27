// The deposit on a quote (docs/decisions/after-the-yes.md): said here, seen by the customer before they say yes, and asked for by itself afterwards. It starts at what the last quote asked for; nobody who never asked for one gets one put on.
import 'package:flutter/material.dart';

import '../../core/office_theme.dart';
import '../../slice_model.dart' show randFromMinor;
import 'making.dart';
import 'percent_step.dart';

class MakerDeposit extends StatefulWidget {
  const MakerDeposit({super.key, required this.making, required this.forCustomer});
  final Making making;
  final bool forCustomer;

  @override
  State<MakerDeposit> createState() => _MakerDepositState();
}

class _MakerDepositState extends State<MakerDeposit> {
  bool _open = false;

  @override
  Widget build(BuildContext context) {
    final m = widget.making, v = m.view;
    if (v == null || (v.grossMinor ?? 0) <= 0) return const SizedBox.shrink();
    final percent = v.depositPercent ?? 0, fixed = m.locked || widget.forCustomer, now = v.depositMinor, rest = v.restMinor;
    if (percent == 0 && fixed) return const SizedBox.shrink();
    final pad = TextButton.styleFrom(padding: const EdgeInsets.only(right: 14));
    // while the wheel turns or the engine is still working, no old amount stands beside a new total
    final comes = m.turning != null || m.asking || now == null || rest == null ? '' : ': ${randFromMinor(now)} to start, ${randFromMinor(rest)} when the work is done';
    return Padding(
      padding: const EdgeInsets.fromLTRB(20, 10, 20, 0),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        if (percent == 0)
          TextButton(
            key: const Key('maker-deposit-ask'),
            style: pad,
            onPressed: m.sending ? null : () {
              setState(() => _open = true);
              m.setDeposit(v.suggestDeposit);
            },
            child: const Text('Ask for a deposit'),
          )
        else ...[
          Text('Deposit $percent%$comes', key: const Key('maker-deposit'), style: const TextStyle(fontSize: 15, height: 1.35)),
          if (!fixed && _open) Padding(padding: const EdgeInsets.only(top: 6), child: PercentStep(percent: percent, onPercent: m.setDeposit)),
          if (!fixed)
            Wrap(children: [
              TextButton(key: const Key('maker-deposit-change'), style: pad, onPressed: () => setState(() => _open = !_open), child: Text(_open ? 'Done' : 'Change the deposit')),
              if (_open)
                TextButton(
                  key: const Key('maker-deposit-none'),
                  style: pad,
                  onPressed: () {
                    setState(() => _open = false);
                    m.setDeposit(0);
                  },
                  child: const Text('No deposit'),
                ),
            ]),
        ],
      ]),
    );
  }
}
