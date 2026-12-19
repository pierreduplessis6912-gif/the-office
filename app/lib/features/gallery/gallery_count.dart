// The daily count scenario for the gallery: the real count page against a fixed sample plan (three items at the main store, one on the bakkie). Counts typed here are "sent" to nothing; the books' own quantities are never shown, on purpose.
import 'package:flutter/material.dart';

import '../../core/ui/count_page.dart';
import '../../data/count_plan.dart';
import '../../engine/engine_api.dart';

class SampleCount implements CountApi {
  static const List<Map<String, Object?>> _rows = <Map<String, Object?>>[
    {'itemId': 1, 'name': 'Plywood 18mm sheet', 'unit': 'sheet', 'locationId': 1, 'locationName': 'Main store', 'reason': 'recount', 'daysSinceCount': 15},
    {'itemId': 2, 'name': 'Screws 50mm box', 'unit': 'box', 'locationId': 1, 'locationName': 'Main store', 'reason': 'never_counted'},
    {'itemId': 3, 'name': 'Vinyl plank, oak', 'unit': 'm', 'locationId': 1, 'locationName': 'Main store', 'reason': 'due', 'daysSinceCount': 94},
    {'itemId': 4, 'name': 'Silicone, white', 'unit': 'tube', 'locationId': 2, 'locationName': 'Bakkie 1', 'reason': 'due', 'daysSinceCount': 181},
  ];

  @override
  Future<EngineResponse> countPlan({int? limit}) async => const EngineResponse(200, <String, Object?>{'status': 'ok', 'result': <String, Object?>{'items': _rows, 'dueTotal': 7, 'countedToday': 2}});
}

class CountSamples extends StatelessWidget {
  const CountSamples({super.key});

  @override
  Widget build(BuildContext context) {
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      const Padding(padding: EdgeInsets.only(bottom: 8), child: Text('A day\'s count, one place at a time. Type what is really there; the books are not shown. Sending a place\'s count asks for approval, and whoever approves sees the differences.', style: TextStyle(fontSize: 13))),
      CountPage(api: SampleCount(), embedded: true, onSend: (place, lines) async => true),
    ]);
  }
}
