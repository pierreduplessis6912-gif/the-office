// Quotations as a room on Everything: the quotes list (each with its Compare button), under the same crumb and daylight page as the other rooms.
import 'package:flutter/material.dart';

import '../../core/ui/found_list.dart' show FoundDoor;
import '../../core/ui/room_page.dart';
import '../../engine/engine_api.dart';
import '../../engine/quotes_room.dart';

class QuotesPage extends StatelessWidget {
  final EngineApi api;
  final FoundDoor door;
  const QuotesPage({super.key, required this.api, required this.door});

  @override
  Widget build(BuildContext context) => RoomPage(name: 'Quotes', tabs: [
        RoomTab('quotes', 'Quotations', (_) => QuotesRoom(api: api), all: (_) => FoundScroll(api: api, door: door, kind: 'quotes', box: 'A customer, a number or an amount', empty: 'No quotations yet.'), allWords: 'Every quotation, replaced ones too'),
      ]);
}
