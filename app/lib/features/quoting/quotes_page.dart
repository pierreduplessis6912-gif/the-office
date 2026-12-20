// Quotations as a room on Everything: the quotes list (each with its Compare button), under the same crumb and daylight page as the other rooms.
import 'package:flutter/material.dart';

import '../../core/office_theme.dart';
import '../../core/ui/crumb.dart';
import '../../engine/engine_api.dart';
import '../../engine/quotes_room.dart';

class QuotesPage extends StatelessWidget {
  final EngineApi api;
  const QuotesPage({super.key, required this.api});

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: OfficeColors.daylight,
      body: SafeArea(
        child: Column(children: [
          Padding(padding: const EdgeInsets.fromLTRB(20, 12, 20, 0), child: Crumb(path: const <String>['Home', 'Everything', 'Quotations'], onBack: (_) => Navigator.of(context).maybePop())),
          Expanded(child: QuotesRoom(api: api)),
        ]),
      ),
    );
  }
}
