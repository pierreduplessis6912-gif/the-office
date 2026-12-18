// The calendar scenario for the gallery: a busy week (a job, reminders with and without a time, what you owe and what is owed to you), shown by the real look-only calendar page against fixed sample days (the week of 14 December 2026, "today" being Thursday 17th). Sample words only.
import 'package:flutter/material.dart';

import '../../core/ui/calendar_page.dart';
import '../../data/calendar.dart';
import '../../engine/engine_api.dart';

final DateTime _today = DateTime(2026, 12, 17);

class SampleCalendar implements CalendarApi {
  static const List<Map<String, Object?>> _rows = <Map<String, Object?>>[
    {'kind': 'bill_due', 'day': '2026-12-14', 'title': 'Floornet: bill 881', 'label': 'You owe', 'late': true, 'amountMinor': 345000},
    {'kind': 'invoice_due', 'day': '2026-12-16', 'title': 'Mokoena: invoice #17', 'label': 'Owed to you', 'late': true, 'amountMinor': 1240000},
    {'kind': 'reminder', 'day': '2026-12-17', 'title': 'Chase Mokoena about the gate code', 'label': 'Mokoena', 'late': false},
    {'kind': 'job', 'day': '2026-12-17', 'title': 'Mokoena: Lounge floor', 'label': 'Sipho', 'late': false},
    {'kind': 'reminder', 'day': '2026-12-17', 'time': '14:00', 'title': 'Order trims', 'label': 'Mkize: invoice 31', 'late': false},
    {'kind': 'reminder', 'day': '2026-12-18', 'time': '08:00', 'title': 'Call the accountant', 'late': false},
    {'kind': 'reminder', 'day': '2026-12-18', 'time': '08:00', 'title': 'Get silicone for the shower', 'label': 'Naidoo: bathroom refit', 'late': false},
    {'kind': 'job', 'day': '2026-12-18', 'title': 'Patel Builders: Shopfront', 'label': 'Sipho', 'late': false},
  ];

  @override
  Future<EngineResponse> calendar({required String from, required String to, String? asOf}) async {
    final entries = _rows.where((r) => (r['day'] as String).compareTo(from) >= 0 && (r['day'] as String).compareTo(to) <= 0).toList();
    return EngineResponse(200, <String, Object?>{'status': 'ok', 'result': <String, Object?>{'entries': entries}});
  }
}

class CalendarSamples extends StatelessWidget {
  const CalendarSamples({super.key});

  @override
  Widget build(BuildContext context) {
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      const Padding(padding: EdgeInsets.only(bottom: 8), child: Text('Look only. Reminders with their time, jobs, what you owe and what is owed to you, a week at a time. Swipe or use the arrows; tap an entry to see it. In the app, a tap offers to open it where it lives.', style: TextStyle(fontSize: 13))),
      CalendarPage(api: SampleCalendar(), embedded: true, now: () => _today),
    ]);
  }
}
