// The stock room scenario for the gallery: the real stock page against a fixed sample (four items, one low, with places and a few movements). Nothing here reaches the engine.
import 'package:flutter/material.dart';

import '../../core/ui/stock_page.dart';
import '../../data/stock.dart';
import '../../engine/engine_api.dart';

class SampleStock implements StockApi {
  const SampleStock({this.withMoney = true});
  final bool withMoney;

  static const List<Map<String, Object?>> _items = <Map<String, Object?>>[
    {'id': 1, 'sku': 'PLY18', 'name': 'Plywood 18mm sheet', 'unit': 'sheet', 'quantityMilli': 14000, 'reservedMilli': 4000, 'availableMilli': 10000, 'reorderLevelMilli': 6000, 'reorderQtyMilli': 20000, 'belowReorder': false, 'valueMinor': 1260000, 'averageCostMinor': 90000, 'locations': [{'locationName': 'Main store', 'quantityMilli': 12000}, {'locationName': 'Bakkie 1', 'quantityMilli': 2000}]},
    {'id': 2, 'sku': 'SCR50', 'name': 'Screws 50mm box', 'unit': 'box', 'quantityMilli': 3000, 'reservedMilli': 0, 'availableMilli': 3000, 'reorderLevelMilli': 5000, 'reorderQtyMilli': 10000, 'belowReorder': true, 'valueMinor': 27000, 'averageCostMinor': 9000, 'locations': [{'locationName': 'Main store', 'quantityMilli': 3000}]},
    {'id': 3, 'sku': 'VNL-OAK', 'name': 'Vinyl plank, oak', 'unit': 'm', 'quantityMilli': 86500, 'reservedMilli': 30000, 'availableMilli': 56500, 'belowReorder': false, 'valueMinor': 1730000, 'averageCostMinor': 20000, 'locations': [{'locationName': 'Main store', 'quantityMilli': 86500}]},
    {'id': 4, 'sku': 'SIL-W', 'name': 'Silicone, white', 'unit': 'tube', 'quantityMilli': 250, 'reservedMilli': 0, 'availableMilli': 250, 'reorderLevelMilli': 2000, 'belowReorder': true, 'valueMinor': 1500, 'averageCostMinor': 6000, 'locations': [{'locationName': 'Bakkie 1', 'quantityMilli': 250}]},
  ];

  static const List<Map<String, Object?>> _moves = <Map<String, Object?>>[
    {'id': 11, 'kind': 'receive', 'quantityMilli': 20000, 'direction': 'in', 'locationName': 'Main store', 'occurredOn': '2026-12-01'},
    {'id': 12, 'kind': 'issue', 'quantityMilli': 4000, 'direction': 'out', 'locationName': 'Main store', 'occurredOn': '2026-12-08', 'jobRef': 'Mokoena kitchen'},
    {'id': 13, 'kind': 'transfer_out', 'quantityMilli': 2000, 'direction': 'out', 'locationName': 'Main store', 'occurredOn': '2026-12-10'},
    {'id': 14, 'kind': 'transfer_in', 'quantityMilli': 2000, 'direction': 'in', 'locationName': 'Bakkie 1', 'occurredOn': '2026-12-10'},
    {'id': 15, 'kind': 'adjust_out', 'quantityMilli': 1000, 'direction': 'out', 'locationName': 'Main store', 'occurredOn': '2026-12-15', 'reason': 'damage', 'reversedByMoveId': 16},
  ];

  @override
  Future<EngineResponse> stockItems() async => EngineResponse(200, <String, Object?>{
        'status': 'ok',
        'result': <String, Object?>{
          'items': [for (final i in _items) <String, Object?>{...i, if (!withMoney) 'valueMinor': null, if (!withMoney) 'averageCostMinor': null}],
          'totalValueMinor': withMoney ? 3018500 : null,
        },
      });

  @override
  Future<EngineResponse> stockLedger(int itemId) async => const EngineResponse(200, <String, Object?>{'status': 'ok', 'result': {'moves': _moves, 'truncated': false}});
}

class StockSamples extends StatelessWidget {
  const StockSamples({super.key});

  @override
  Widget build(BuildContext context) {
    return const Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      Padding(padding: EdgeInsets.only(bottom: 8), child: Text('Every item with what is on hand, what is promised and whether it is low. Tap one for where it is and what happened to it. Figures come from the Office; nothing is worked out here.', style: TextStyle(fontSize: 13))),
      StockPage(api: SampleStock(), embedded: true),
    ]);
  }
}
