// DayField: a day in a form. It reads "25 Dec 2026" and a tap opens the calendar; nobody types a date. The controller holds the engine's own form (2026-12-25), or nothing.
import 'package:flutter/material.dart';

import '../../accessibility.dart';
import '../office_theme.dart';
import '../plain_words.dart';

class DayField extends StatelessWidget {
  const DayField({super.key, required this.controller, required this.label, this.optional = false});
  final TextEditingController controller;
  final String label;

  /// True when the day may be left out: a chosen one can then be taken away again.
  final bool optional;

  Future<void> _pick(BuildContext context) async {
    FocusManager.instance.primaryFocus?.unfocus();
    final now = DateTime.now(), held = DateTime.tryParse(controller.text) ?? now;
    final d = await showDatePicker(context: context, initialDate: held, firstDate: DateTime(2000), lastDate: DateTime(now.year + 10, 12, 31), helpText: label);
    if (d != null) controller.text = '${d.year}-${'${d.month}'.padLeft(2, '0')}-${'${d.day}'.padLeft(2, '0')}';
  }

  @override
  Widget build(BuildContext context) => ListenableBuilder(
        listenable: controller,
        builder: (context, _) {
          final empty = controller.text.trim().isEmpty;
          final words = '$label${optional ? ' (optional)' : ''}';
          return Row(children: [
            Expanded(
              child: A11yButton(
                label: empty ? '$words, not chosen' : '$words, ${dayWords(controller.text)}',
                onTap: () => _pick(context),
                child: InkWell(
                  onTap: () => _pick(context),
                  child: InputDecorator(
                    isEmpty: empty,
                    decoration: InputDecoration(labelText: words, suffixIcon: const Icon(Icons.calendar_today_outlined, size: 20, color: OfficeColors.quiet)),
                    child: empty ? null : Text(dayWords(controller.text), style: const TextStyle(fontSize: 16)),
                  ),
                ),
              ),
            ),
            if (optional && !empty) IconButton(tooltip: 'No day', icon: const Icon(Icons.close, size: 20), onPressed: controller.clear),
          ]);
        },
      );
}
