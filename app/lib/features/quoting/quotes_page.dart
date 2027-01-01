// Quotations as a room on Everything: the quotes list (each with its Compare button), under the same crumb and daylight page as the other rooms.
import 'package:flutter/material.dart';

import '../../core/ui/found_list.dart' show FoundDoor;
import '../../core/ui/room_page.dart';
import '../../data/quote_path.dart' show QuotePathApi;
import '../../engine/engine_api.dart';
import '../../engine/quotes_room.dart';
import 'path_page.dart';

class QuotesPage extends StatelessWidget {
  final EngineApi api;
  final FoundDoor door;
  const QuotesPage({super.key, required this.api, required this.door, this.post});

  /// The post of finished work (another feature, joined in live_home.dart).
  final Widget Function(int jobId)? post;

  @override
  Widget build(BuildContext context) => RoomPage(name: 'Quotes', tabs: [
        if (api is QuotePathApi) RoomTab('path', 'Quote to paid', (_) => QuotePathList(api: api, post: post)),
        RoomTab('quotes', 'All quotes', (_) => QuotesRoom(api: api), all: (_) => FoundScroll(api: api, door: door, kind: 'quotes', box: 'A customer, a number or an amount', empty: 'No quotations yet.'), allWords: 'Replaced ones too'),
      ]);
}
