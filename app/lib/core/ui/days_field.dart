// The days of a job in a form: the first one, then for how many days, and the last one said underneath. Whether the weekend is worked is only asked when one lies in it.
import 'package:flutter/material.dart';

import '../../data/job_days.dart';
import '../office_theme.dart';
import '../plain_words.dart';
import 'day_field.dart';

class DaysField extends StatelessWidget {
  const DaysField({super.key, required this.choice, this.dayKey});
  final JobDaysChoice choice;
  final Key? dayKey;

  Widget _round(Key key, IconData icon, String says, VoidCallback? onTap) => IconButton.outlined(key: key, tooltip: says, constraints: const BoxConstraints(minWidth: 48, minHeight: 48), icon: Icon(icon), onPressed: onTap);

  @override
  Widget build(BuildContext context) => ListenableBuilder(
        listenable: choice,
        builder: (context, _) => Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
          DayField(key: dayKey, controller: choice.first, label: 'First day', optional: true),
          if (choice.chosen) ...[
            const SizedBox(height: 14),
            const Text('How long it takes', style: TextStyle(fontSize: 14, color: OfficeColors.quiet)),
            const SizedBox(height: 4),
            Row(children: [
              _round(const Key('days-less'), Icons.remove, 'One day less', choice.count > 1 ? () => choice.step(-1) : null),
              Expanded(child: Text(choice.count == 1 ? '1 day' : '${choice.count} days', key: const Key('days-count'), textAlign: TextAlign.center, style: officeFigure(size: 22))),
              _round(const Key('days-more'), Icons.add, 'One day more', choice.count < JobDaysChoice.most ? () => choice.step(1) : null),
            ]),
            if (choice.last != null) Padding(padding: const EdgeInsets.only(top: 6), child: Text('The last day is ${dayWords(choice.last!)}', key: const Key('days-last'), style: const TextStyle(fontSize: 15))),
            if (choice.touchesWeekend) Material(type: MaterialType.transparency, child: SwitchListTile(key: const Key('days-weekends'), contentPadding: EdgeInsets.zero, title: const Text('Work on the weekend too', style: TextStyle(fontSize: 15)), value: choice.weekends, onChanged: (v) => choice.weekends = v)),
          ],
        ]),
      );
}

/// Asks for the days of a job that is already there. Null when they went back; otherwise what job.schedule needs beside the job.
Future<Map<String, Object?>?> askDays(BuildContext context, {String? from, String? to, bool weekends = false}) => showDialog<Map<String, Object?>>(context: context, builder: (_) => _AskDays(from: from, to: to, weekends: weekends));

class _AskDays extends StatefulWidget {
  const _AskDays({required this.from, required this.to, required this.weekends});
  final String? from, to;
  final bool weekends;

  @override
  State<_AskDays> createState() => _AskDaysState();
}

class _AskDaysState extends State<_AskDays> {
  late final JobDaysChoice _choice = JobDaysChoice(from: widget.from, to: widget.to, weekends: widget.weekends);

  @override
  void dispose() {
    _choice.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => AlertDialog(
        title: const Text('The days of the job'),
        scrollable: true,
        content: SizedBox(width: 320, child: DaysField(choice: _choice, dayKey: const Key('job-action-text'))),
        actions: [
          TextButton(key: const Key('job-action-cancel'), onPressed: () => Navigator.of(context).pop(), child: const Text('Back')),
          FilledButton(key: const Key('job-action-ok'), onPressed: () => Navigator.of(context).pop(_choice.moved), child: const Text('Continue')),
        ],
      );
}
