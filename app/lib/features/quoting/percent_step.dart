// A percentage from 1 to 99: moved by fives, or typed. For the deposit, on the quote and after the yes.
import 'package:flutter/material.dart';

import '../../core/office_theme.dart';

class PercentStep extends StatefulWidget {
  const PercentStep({super.key, required this.percent, required this.onPercent});
  final int percent;
  final ValueChanged<int> onPercent;

  @override
  State<PercentStep> createState() => _PercentStepState();
}

class _PercentStepState extends State<PercentStep> {
  late final TextEditingController _typed = TextEditingController(text: '${widget.percent}');
  late int _last = widget.percent;

  @override
  void didUpdateWidget(PercentStep old) {
    super.didUpdateWidget(old);
    // changed from outside (an undo): what is typed follows, but never while it is being typed
    if (widget.percent != old.percent && widget.percent != _last) {
      _last = widget.percent;
      _typed.text = '$_last';
    }
  }

  @override
  void dispose() {
    _typed.dispose();
    super.dispose();
  }

  void _step(int by) {
    // to the next multiple of five, so that 83 goes to 85 or 80
    final to = (by > 0 ? (_last ~/ 5 + 1) * 5 : ((_last - 1) ~/ 5) * 5).clamp(1, 99);
    if (to == _last) return;
    _typed.text = '$to';
    _last = to;
    widget.onPercent(to);
  }

  void _said(String t) {
    final p = int.tryParse(t.trim());
    if (p == null || p < 1 || p > 99 || p == _last) return;
    _last = p;
    widget.onPercent(p);
  }

  @override
  Widget build(BuildContext context) => Row(mainAxisSize: MainAxisSize.min, children: [
        _round(const Key('yes-less'), Icons.remove, 'Less deposit', () => _step(-1)),
        const SizedBox(width: 10),
        SizedBox(
          width: MediaQuery.textScalerOf(context).scale(28) * 1.5,
          child: TextField(
            key: const Key('yes-percent'),
            controller: _typed,
            keyboardType: TextInputType.number,
            textAlign: TextAlign.right,
            style: officeFigure(size: 28),
            decoration: const InputDecoration(border: InputBorder.none, enabledBorder: InputBorder.none, contentPadding: EdgeInsets.symmetric(vertical: 6)),
            onTap: () => _typed.selection = TextSelection(baseOffset: 0, extentOffset: _typed.text.length),
            onChanged: _said,
          ),
        ),
        ExcludeSemantics(child: Text('%', style: officeFigure(size: 28))),
        const SizedBox(width: 16),
        _round(const Key('yes-more'), Icons.add, 'More deposit', () => _step(1)),
      ]);

  Widget _round(Key key, IconData icon, String label, VoidCallback onTap) => IconButton.outlined(key: key, tooltip: label, onPressed: onTap, icon: Icon(icon, color: OfficeColors.orb), constraints: const BoxConstraints.tightFor(width: 48, height: 48));
}
