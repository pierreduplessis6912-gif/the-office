// Ember: a small light with a label. Lit means something is waiting in that room; dim means nothing is. Tapping opens what it holds.
import 'package:flutter/material.dart';

import '../../accessibility.dart';
import '../motion.dart';
import '../office_theme.dart';

class Ember extends StatelessWidget {
  const Ember({super.key, required this.label, this.count = 0, this.onTap});
  final String label;
  final int count;
  final VoidCallback? onTap;

  bool get lit => count > 0;

  @override
  Widget build(BuildContext context) {
    return A11yButton(
      label: emberLabel(label, count),
      onTap: onTap,
      child: InkResponse(
        onTap: onTap,
        child: ConstrainedBox(
          constraints: const BoxConstraints(minWidth: 48, minHeight: 48),
          child: Column(mainAxisSize: MainAxisSize.min, mainAxisAlignment: MainAxisAlignment.center, children: [
            AnimatedContainer(
              duration: OfficeMotion.of(context, OfficeMotion.ember),
              curve: OfficeMotion.curve,
              width: 14,
              height: 14,
              decoration: BoxDecoration(
                shape: BoxShape.circle,
                color: lit ? OfficeColors.ember : OfficeColors.line,
                boxShadow: lit ? [BoxShadow(color: OfficeColors.ember.withAlpha(128), blurRadius: 10, spreadRadius: 1)] : const [],
              ),
            ),
            const SizedBox(height: 6),
            FittedBox(fit: BoxFit.scaleDown, child: Text(label, maxLines: 1, style: TextStyle(fontSize: 13, color: lit ? OfficeColors.ink : OfficeColors.quiet))),
          ]),
        ),
      ),
    );
  }
}
