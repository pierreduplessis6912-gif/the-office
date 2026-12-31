// ReminderTile: one thing to do. A round tick on the left (the tap target is a full 48 px), the words as the person said them, and under them where it lives and when. Done is a soft fill and a line through, on the fade duration; nothing leaves the list abruptly. Late is shown in the orb's own colour, never in alarm red.
import 'package:flutter/material.dart';

import '../../accessibility.dart';
import '../motion.dart';
import '../office_theme.dart';

class ReminderTile extends StatelessWidget {
  const ReminderTile({super.key, required this.text, this.where, this.due, this.isLate = false, this.done = false, this.onTick, this.onMore});
  final String text;

  /// Where it lives: the invoice, job or page it is about, or "General".
  final String? where;

  /// The day in words ("Tomorrow", "3 days late").
  final String? due;
  final bool isLate;
  final bool done;
  final VoidCallback? onTick;

  /// Opens what can be done with it (move the day, drop it).
  final VoidCallback? onMore;

  @override
  Widget build(BuildContext context) {
    final said = [text, if (where != null) where!, if (due != null) due!, if (done) 'done'].join(', ');
    final fade = OfficeMotion.of(context, OfficeMotion.fade);
    final tick = A11yButton(
      label: done ? 'Not done: $text' : 'Mark done: $text',
      onTap: onTick,
      child: InkResponse(
        onTap: onTick,
        radius: 28,
        child: SizedBox(
          width: 48,
          height: 48,
          child: Center(
            child: AnimatedContainer(
              duration: fade,
              curve: OfficeMotion.curve,
              width: 24,
              height: 24,
              decoration: BoxDecoration(
                shape: BoxShape.circle,
                color: done ? OfficeColors.ember.withAlpha(60) : Colors.transparent,
                border: Border.all(color: isLate && !done ? OfficeColors.care : OfficeColors.quiet, width: 1.6),
              ),
              child: done ? const Icon(Icons.check, size: 15, color: OfficeColors.ink) : null,
            ),
          ),
        ),
      ),
    );
    final words = Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      AnimatedDefaultTextStyle(
        duration: fade,
        style: DefaultTextStyle.of(context).style.copyWith(fontSize: 16, height: 1.3, color: done ? OfficeColors.quiet : OfficeColors.ink, decoration: done ? TextDecoration.lineThrough : TextDecoration.none, decorationColor: OfficeColors.quiet),
        child: Text(text),
      ),
      if (where != null || due != null)
        Padding(
          padding: const EdgeInsets.only(top: 3),
          child: Wrap(spacing: 10, children: [
            if (where != null) Text(where!, style: const TextStyle(fontSize: 13, color: OfficeColors.quiet)),
            if (due != null) Text(due!, style: TextStyle(fontSize: 13, fontWeight: isLate ? FontWeight.w600 : FontWeight.w400, color: isLate && !done ? OfficeColors.care : OfficeColors.quiet)),
          ]),
        ),
    ]);
    return Container(
      constraints: const BoxConstraints(minHeight: 60),
      decoration: const BoxDecoration(border: Border(bottom: BorderSide(color: OfficeColors.line, width: 0.8))),
      child: Row(crossAxisAlignment: CrossAxisAlignment.center, children: [
        tick,
        Expanded(
          child: Semantics(
            label: said,
            excludeSemantics: true,
            button: onMore != null,
            onTap: onMore,
            child: InkWell(onTap: onMore, child: Padding(padding: const EdgeInsets.symmetric(vertical: 10), child: words)),
          ),
        ),
      ]),
    );
  }
}
