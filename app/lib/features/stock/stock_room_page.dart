// The Stock room: every item with what can be done to it, the orders on the way (and every earlier one), and every delivery.
import 'package:flutter/material.dart';

import '../../core/ui/found_list.dart' show FoundDoor;
import '../../core/ui/room_page.dart';
import '../../core/ui/same_sort_page.dart';
import '../../core/ui/stock_page.dart';
import '../../data/price_list.dart' show PriceListApi;
import '../../data/same_sort.dart' show SameSortApi;
import '../../data/stock.dart';
import '../../data/stock_line.dart' show StockLineApi;
import '../../engine/engine_api.dart';
import '../../engine/item_page.dart';
import '../../engine/orders_room.dart';
import '../../engine/stock_forms.dart';
import '../../engine/stocktake_page.dart';
import 'now_page.dart';
import 'price_list_page.dart';

class StockRoomPage extends StatelessWidget {
  const StockRoomPage({super.key, required this.api, required this.door, this.onCount, this.start});

  /// The list to begin on.
  final String? start;
  final EngineApi api;
  final FoundDoor door;

  /// The daily count, when the app has one.
  final VoidCallback? onCount;

  Widget _items(BuildContext context) {
    final stock = api;
    return ListView(padding: const EdgeInsets.fromLTRB(20, 8, 20, 88), children: [
      RoomActions([
        ('New item', () => openForm(context, (close) => ItemForm(api: api, onClose: close))),
        if (api is PriceListApi) ('Price list', () => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => PriceListPage(api: api)))),
        if (api is SameSortApi) ('Same sort', () => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => SameSortPage(api: api)))),
        ('New place', () => showNewLocationDialog(context, api)),
        ('Count everything', () => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => StocktakePage(api: api)))),
      ]),
      if (stock is StockApi) StockPage(api: stock as StockApi, embedded: true, onCount: onCount, itemPage: (i) => ItemPage(api: api, itemId: i.id, name: i.name)),
    ]);
  }

  @override
  Widget build(BuildContext context) => RoomPage(name: 'Stock', start: start, tabs: [
        if (api is StockLineApi) RoomTab('stock_now', 'Now', (_) => StockNow(api: api)),
        RoomTab('items', 'Items', _items),
        RoomTab('orders', 'Orders', (_) => OrdersRoom(api: api), all: (_) => FoundScroll(api: api, door: door, kind: 'orders', box: 'A supplier, a number or an item', empty: 'No orders yet.'), allWords: 'Arrived and cancelled ones too'),
        RoomTab('deliveries', 'Deliveries', (_) => FoundScroll(api: api, door: door, kind: 'deliveries', box: 'A supplier, a number or an item', empty: 'No deliveries yet.')),
      ]);
}
