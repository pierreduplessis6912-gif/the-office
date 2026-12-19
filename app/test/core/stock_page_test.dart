// The stock room (lib/core/ui/stock_page.dart, stock_item_page.dart, lib/data/stock.dart). Pinned: quantities in thousandths read as a person says them; the list shows engine figures and flags low items the engine flagged; money shows only when the engine sent it; an item opens to where it is and its history in plain words, newest first; a failed load says so and changes nothing.
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:the_office/core/office_theme.dart';
import 'package:the_office/core/ui/stock_page.dart';
import 'package:the_office/data/stock.dart';
import 'package:the_office/engine/engine_api.dart';
import 'package:the_office/features/gallery/gallery_stock.dart';

class _Failing implements StockApi {
  @override
  Future<EngineResponse> stockItems() async => const EngineResponse(500, <String, Object?>{});
  @override
  Future<EngineResponse> stockLedger(int itemId) async => const EngineResponse(500, <String, Object?>{});
}

class _HistoryFails extends SampleStock {
  @override
  Future<EngineResponse> stockLedger(int itemId) async => const EngineResponse(500, <String, Object?>{});
}

Future<void> _show(WidgetTester t, StockApi api) async {
  t.view.physicalSize = const Size(1080, 9000);
  t.view.devicePixelRatio = 3;
  addTearDown(t.view.reset);
  await t.pumpWidget(MaterialApp(theme: officeTheme(), home: StockPage(api: api)));
  await t.pump();
  await t.pump(const Duration(milliseconds: 900));
}

void main() {
  test('quantities in thousandths read as a person says them', () {
    expect(qtyText(12000), '12');
    expect(qtyText(2500), '2.5');
    expect(qtyText(250), '0.25');
    expect(qtyText(0), '0');
    expect(qtyText(-1500), '-1.5');
  });

  test('stock is read as the engine sent it, and bad rows are skipped', () {
    final v = parseStock(200, <String, Object?>{
      'status': 'ok',
      'result': <String, Object?>{
        'items': <Object?>[
          <String, Object?>{'id': 1, 'name': 'Plywood', 'unit': 'sheet', 'quantityMilli': 14000, 'reservedMilli': 4000, 'belowReorder': true, 'valueMinor': 100},
          <String, Object?>{'id': 'x', 'name': 'Broken'},
        ],
        'totalValueMinor': 100,
      },
    });
    expect(v!.items.length, 1);
    expect(v.items.first.held, '14 sheet on hand, 4 promised');
    expect(v.lowCount, 1);
    expect(stockStory(v), '1 item, 1 low. Worth R1.00 at cost.');
    expect(parseStock(500, <String, Object?>{}), isNull);
  });

  test('a person who may not see money gets no value line', () {
    final v = parseStock(200, <String, Object?>{
      'status': 'ok',
      'result': <String, Object?>{
        'items': <Object?>[<String, Object?>{'id': 1, 'name': 'Plywood', 'quantityMilli': 1000, 'valueMinor': null}],
        'totalValueMinor': null,
      },
    });
    expect(stockStory(v!), '1 item, none low.');
    expect(v.items.first.valueMinor, isNull);
  });

  test('movements read in plain words, and an undone one says so', () {
    final h = parseLedger(200, <String, Object?>{
      'status': 'ok',
      'result': <String, Object?>{
        'moves': <Object?>[
          <String, Object?>{'id': 1, 'kind': 'receive', 'quantityMilli': 20000, 'direction': 'in', 'locationName': 'Main store', 'occurredOn': '2026-12-01'},
          <String, Object?>{'id': 2, 'kind': 'issue', 'quantityMilli': 4000, 'direction': 'out', 'locationName': 'Main store', 'occurredOn': '2026-12-08', 'jobRef': 'Mokoena kitchen', 'reversedByMoveId': 3},
        ],
        'truncated': false,
      },
    });
    expect(h!.moves.first.story, 'Used 4 from Main store for Mokoena kitchen, since undone');
    expect(h.moves.last.story, 'Received 20 at Main store');
  });

  testWidgets('the list shows every item, flags the low ones and the total', (t) async {
    await _show(t, const SampleStock());
    expect(find.text('Plywood 18mm sheet'), findsOneWidget);
    expect(find.text('14 sheet on hand, 4 promised'), findsOneWidget);
    expect(find.byKey(const Key('stock-low')), findsNWidgets(2));
    expect(find.textContaining('Worth R30,185.00 at cost'), findsOneWidget);
  });

  testWidgets('without money the page shows no value', (t) async {
    await _show(t, const SampleStock(withMoney: false));
    expect(find.textContaining('Worth'), findsNothing);
  });

  testWidgets('low only hides the rest', (t) async {
    await _show(t, const SampleStock());
    await t.tap(find.byKey(const Key('stock-low-only')));
    await t.pump();
    expect(find.text('Plywood 18mm sheet'), findsNothing);
    expect(find.text('Screws 50mm box'), findsOneWidget);
  });

  testWidgets('an item opens to where it is and what happened to it', (t) async {
    await _show(t, const SampleStock());
    await t.tap(find.byKey(const Key('stock-item-1')));
    await t.pump();
    await t.pump(const Duration(milliseconds: 900));
    expect(find.text('Bakkie 1', skipOffstage: false), findsOneWidget);
    expect(find.text('Used 4 from Main store for Mokoena kitchen', skipOffstage: false), findsOneWidget);
    expect(find.text('Took off 1 at Main store (damage), since undone', skipOffstage: false), findsOneWidget);
    expect(find.text('Worth at cost', skipOffstage: false), findsOneWidget);
  });

  testWidgets('a history that fails to load says so', (t) async {
    await _show(t, _HistoryFails());
    await t.tap(find.byKey(const Key('stock-item-1')));
    await t.pump();
    await t.pump(const Duration(milliseconds: 900));
    expect(find.byKey(const Key('stock-history-failed'), skipOffstage: false), findsOneWidget);
  });

  testWidgets('a stock list that fails to load says so and shows no items', (t) async {
    await _show(t, _Failing());
    expect(find.textContaining('could not load the stock'), findsOneWidget);
    expect(find.byKey(const Key('stock-low-only')), findsNothing);
  });
}
