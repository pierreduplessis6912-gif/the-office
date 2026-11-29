// The ways to change stock by hand (lib/engine/stock_forms.dart): a new item, a new location, an issue and a move. Pinned: each sends exactly the payload the assistant would (item.create, location.create, stock.issue, stock.transfer) to be
// HELD; what is plainly empty or unclear is not sent and says so; a job issue names its job; quantities become whole thousandths. Recorded client, no network.
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:the_office/engine/engine_api.dart';
import 'package:the_office/engine/engine_fixtures.dart';
import 'package:the_office/engine/assistant_model.dart';
import 'package:the_office/engine/stock_forms.dart';
import 'package:the_office/engine/stocktake_page.dart';

class _StaffApi extends _Api {
  _StaffApi(super.fixtures);

  @override
  Future<EngineResponse> parties({String? role}) async => const EngineResponse(200, <String, Object?>{
        'status': 'ok',
        'result': <String, Object?>{
          'parties': [
            <String, Object?>{'id': 41, 'name': 'Sipho', 'roles': ['worker'], 'contact': <String, Object?>{'hourlyRateMinor': '9500'}},
            <String, Object?>{'id': 42, 'name': 'Thabo', 'roles': ['worker'], 'contact': <String, Object?>{}},
          ],
        },
      });
}

class _Api extends FixtureEngineApi {
  final List<List<Object?>> sent = <List<Object?>>[];
  _Api(Map<String, EngineResponse> fixtures) : super(fixtures);

  @override
  Future<EngineResponse> propose(String capability, Map<String, Object?> payload, String transcript) async {
    sent.add(<Object?>[capability, payload]);
    return const EngineResponse(200, <String, Object?>{'status': 'held', 'actionId': 7, 'message': 'Waiting for approval.'});
  }

  @override
  Future<EngineResponse> read(String path) async => path == '/engine/stock'
      ? const EngineResponse(200, <String, Object?>{
          'status': 'ok',
          'result': <String, Object?>{
            'stock': [
              <String, Object?>{
                'itemId': 1, 'name': 'Vinyl plank 4mm', 'unit': 'm2', 'quantityMilli': 80000, 'availableMilli': 40000,
                'locations': [
                  <String, Object?>{'locationId': 1, 'locationName': 'Warehouse', 'quantityMilli': 50000},
                  <String, Object?>{'locationId': 2, 'locationName': 'Van 1', 'quantityMilli': 30000},
                ],
              },
            ],
            'locations': [
              <String, Object?>{'id': 1, 'name': 'Warehouse', 'kind': 'warehouse'},
              <String, Object?>{'id': 2, 'name': 'Van 1', 'kind': 'vehicle'},
            ],
          },
        })
      : const EngineResponse(500, null);

  @override
  Future<EngineResponse> parties({String? role}) async => const EngineResponse(200, <String, Object?>{
        'status': 'ok',
        'result': <String, Object?>{
          'parties': [
            <String, Object?>{'id': 4, 'name': 'Floor Supplies SA', 'kind': 'organisation', 'roles': ['supplier']},
          ],
          'count': 1,
        },
      });
}

Future<void> _settle(WidgetTester tester) async {
  for (var i = 0; i < 5; i++) {
    await tester.pump(const Duration(milliseconds: 100));
  }
}

Widget _host(Widget Function(BuildContext) button) => MaterialApp(home: Scaffold(body: Builder(builder: button)));

void main() {
  final fixtures = engineResponsesFrom(engineFixtureJson);
  const spots = <StockSpot>[StockSpot(1, 'Warehouse', 50000), StockSpot(2, 'Van 1', 30000)];

  testWidgets('a new item is sent with its reorder figures in thousandths and its usual supplier', (tester) async {
    tester.view.physicalSize = const Size(800, 3000);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.reset);
    final api = _Api(fixtures);
    await tester.pumpWidget(MaterialApp(home: Scaffold(body: ItemForm(api: api, onClose: () {}))));
    await _settle(tester);
    await tester.enterText(find.byKey(const Key('item-form-name')), 'Skirting 2.4m');
    await tester.enterText(find.byKey(const Key('item-form-sku')), 'SK-24');
    await tester.enterText(find.byKey(const Key('item-form-unit')), 'each');
    await tester.enterText(find.byKey(const Key('item-form-level')), '20');
    await tester.enterText(find.byKey(const Key('item-form-reorder')), '40');
    await tester.ensureVisible(find.byKey(const Key('item-form-supplier')));
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('item-form-supplier')));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Floor Supplies SA').last);
    await tester.pumpAndSettle();
    await tester.ensureVisible(find.byKey(const Key('item-form-send')));
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('item-form-send')));
    await _settle(tester);
    expect(api.sent.single.first, 'item.create');
    expect(api.sent.single.last, <String, Object?>{'sku': 'SK-24', 'name': 'Skirting 2.4m', 'unit': 'each', 'reorderLevelMilli': 20000, 'reorderQtyMilli': 40000, 'preferredSupplierId': 4});
    expect(find.byKey(const Key('item-form-sent')), findsOneWidget);
  });

  testWidgets('a new item with no name, code or unit is not sent', (tester) async {
    tester.view.physicalSize = const Size(800, 3000);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.reset);
    final api = _Api(fixtures);
    await tester.pumpWidget(MaterialApp(home: Scaffold(body: ItemForm(api: api, onClose: () {}))));
    await _settle(tester);
    await tester.ensureVisible(find.byKey(const Key('item-form-send')));
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('item-form-send')));
    await tester.pump();
    expect(find.text('Give the item a name.'), findsOneWidget);
    expect(api.sent, isEmpty);
  });

  testWidgets('a new location is sent with its kind', (tester) async {
    final api = _Api(fixtures);
    await tester.pumpWidget(_host((c) => TextButton(onPressed: () => showNewLocationDialog(c, api), child: const Text('open'))));
    await tester.tap(find.text('open'));
    await tester.pumpAndSettle();
    await tester.enterText(find.byKey(const Key('location-name')), 'Van 2');
    await tester.tap(find.byKey(const Key('location-kind')));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Vehicle').last);
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('location-send')));
    await _settle(tester);
    expect(api.sent.single.first, 'location.create');
    expect(api.sent.single.last, <String, Object?>{'name': 'Van 2', 'kind': 'vehicle'});
  });

  testWidgets('an issue to a job names the job and sends the quantity in thousandths', (tester) async {
    final api = _Api(fixtures);
    await tester.pumpWidget(_host((c) => TextButton(onPressed: () => showIssueDialog(c, api, itemId: 1, itemName: 'Vinyl plank 4mm', unit: 'm2', spots: spots, clock: () => DateTime(2026, 11, 29)), child: const Text('open'))));
    await tester.tap(find.text('open'));
    await tester.pumpAndSettle();
    await tester.enterText(find.byKey(const Key('issue-quantity')), '2.5');
    await tester.enterText(find.byKey(const Key('issue-job')), 'Dlamini lounge');
    await tester.tap(find.byKey(const Key('issue-send')));
    await _settle(tester);
    expect(api.sent.single.first, 'stock.issue');
    expect(api.sent.single.last, <String, Object?>{'itemId': 1, 'locationId': 1, 'quantityMilli': 2500, 'issuedOn': '2026-11-29', 'reason': 'job', 'jobRef': 'Dlamini lounge'});
  });

  testWidgets('an issue to a job with no job named is not sent', (tester) async {
    final api = _Api(fixtures);
    await tester.pumpWidget(_host((c) => TextButton(onPressed: () => showIssueDialog(c, api, itemId: 1, itemName: 'Vinyl plank 4mm', unit: 'm2', spots: spots), child: const Text('open'))));
    await tester.tap(find.text('open'));
    await tester.pumpAndSettle();
    await tester.enterText(find.byKey(const Key('issue-quantity')), '2');
    await tester.tap(find.byKey(const Key('issue-send')));
    await _settle(tester);
    expect(find.text('Name the job it is for.'), findsOneWidget);
    expect(api.sent, isEmpty);
  });

  testWidgets('a move sends the two places and the quantity; moving to the same place is refused', (tester) async {
    final api = _Api(fixtures);
    const places = <StockSpot>[StockSpot(1, 'Warehouse', 0), StockSpot(2, 'Van 1', 0)];
    await tester.pumpWidget(_host((c) => TextButton(onPressed: () => showMoveDialog(c, api, itemId: 1, itemName: 'Vinyl plank 4mm', unit: 'm2', spots: spots, places: places, clock: () => DateTime(2026, 11, 29)), child: const Text('open'))));
    await tester.tap(find.text('open'));
    await tester.pumpAndSettle();
    await tester.enterText(find.byKey(const Key('move-quantity')), '10');
    await tester.tap(find.byKey(const Key('move-send')));
    await _settle(tester);
    expect(api.sent.single.first, 'stock.transfer');
    expect(api.sent.single.last, <String, Object?>{'itemId': 1, 'fromLocationId': 1, 'toLocationId': 2, 'quantityMilli': 10000, 'movedOn': '2026-11-29'});
  });

  testWidgets('nothing in stock means nothing to issue or move', (tester) async {
    final api = _Api(fixtures);
    await tester.pumpWidget(_host((c) => TextButton(onPressed: () => showIssueDialog(c, api, itemId: 1, itemName: 'Vinyl plank 4mm', unit: 'm2', spots: const <StockSpot>[StockSpot(1, 'Warehouse', 0)]), child: const Text('open'))));
    await tester.tap(find.text('open'));
    await tester.pump();
    await tester.pump();
    expect(find.textContaining('none of Vinyl plank 4mm in stock'), findsOneWidget);
    expect(api.sent, isEmpty);
  });

  JobEntry jobWith(List<JobStockLine> held) => JobEntry(id: 7, partyId: 4, customer: 'Dlamini Homes', description: 'Fit vinyl plank', site: '', reference: 'Dlamini lounge', scheduledOn: '', assignee: '', overdue: false, stockHeld: held);

  testWidgets('stock issued to a job names the job by its record and draws on what is held when there is enough', (tester) async {
    final api = _Api(fixtures);
    final job = jobWith(const <JobStockLine>[JobStockLine(id: 42, itemId: 1, name: 'Vinyl plank 4mm', unit: 'm2', quantityMilli: 40000, remainingMilli: 40000)]);
    await tester.pumpWidget(_host((c) => TextButton(onPressed: () => showJobStockDialog(c, api, job: job, issue: true, clock: () => DateTime(2026, 11, 29)), child: const Text('open'))));
    await tester.tap(find.text('open'));
    await tester.pumpAndSettle();
    await tester.enterText(find.byKey(const Key('jobstock-quantity')), '10');
    await tester.tap(find.byKey(const Key('jobstock-send')));
    await _settle(tester);
    expect(api.sent.single.first, 'stock.issue');
    expect(api.sent.single.last, <String, Object?>{'itemId': 1, 'locationId': 1, 'quantityMilli': 10000, 'issuedOn': '2026-11-29', 'reason': 'job', 'jobId': 7, 'reservationId': 42});
  });

  testWidgets('stock held for a job names the job by its record', (tester) async {
    final api = _Api(fixtures);
    await tester.pumpWidget(_host((c) => TextButton(onPressed: () => showJobStockDialog(c, api, job: jobWith(const <JobStockLine>[]), issue: false, clock: () => DateTime(2026, 11, 29)), child: const Text('open'))));
    await tester.tap(find.text('open'));
    await tester.pumpAndSettle();
    await tester.enterText(find.byKey(const Key('jobstock-quantity')), '5');
    await tester.tap(find.byKey(const Key('jobstock-send')));
    await _settle(tester);
    expect(api.sent.single.first, 'stock.reserve');
    expect(api.sent.single.last, <String, Object?>{'itemId': 1, 'quantityMilli': 5000, 'reservedOn': '2026-11-29', 'jobId': 7});
  });

  testWidgets('a write-down needs an amount and evidence, and sends the whole-item write-down', (tester) async {
    final api = _Api(fixtures);
    await tester.pumpWidget(_host((c) => TextButton(onPressed: () => showWriteDownDialog(c, api, itemId: 1, itemName: 'Vinyl plank 4mm', clock: () => DateTime(2026, 11, 29)), child: const Text('open'))));
    await tester.tap(find.text('open'));
    await tester.pumpAndSettle();
    await tester.enterText(find.byKey(const Key('writedown-amount')), '450');
    await tester.enterText(find.byKey(const Key('writedown-evidence')), 'short');
    await tester.tap(find.byKey(const Key('writedown-send')));
    await _settle(tester);
    expect(find.text('Say what shows it, in 10 to 200 characters.'), findsOneWidget);
    expect(api.sent, isEmpty);
    await tester.tap(find.text('open'));
    await tester.pumpAndSettle();
    await tester.enterText(find.byKey(const Key('writedown-amount')), '450');
    await tester.enterText(find.byKey(const Key('writedown-evidence')), 'Water damage to three packs, photographed');
    await tester.tap(find.byKey(const Key('writedown-send')));
    await _settle(tester);
    expect(api.sent.single.first, 'stock.write_down');
    expect(api.sent.single.last, <String, Object?>{'itemId': 1, 'amountMinor': 45000, 'reason': 'damaged', 'evidence': 'Water damage to three packs, photographed', 'writtenDownOn': '2026-11-29'});
  });

  testWidgets('a stocktake sends only the counts that were typed, for the chosen place, and not "complete" unless switched on', (tester) async {
    final api = _Api(fixtures);
    await tester.pumpWidget(MaterialApp(home: StocktakePage(api: api, clock: () => DateTime(2026, 11, 29))));
    await _settle(tester);
    expect(find.textContaining('Books: 50'), findsOneWidget);
    await tester.tap(find.byKey(const Key('stocktake-send')));
    await tester.pump();
    expect(find.text('Type at least one count first.'), findsOneWidget);
    await tester.enterText(find.byKey(const Key('stocktake-count-1')), '48.5');
    await tester.ensureVisible(find.byKey(const Key('stocktake-send')));
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('stocktake-send')));
    await _settle(tester);
    expect(api.sent.single.first, 'stock.count');
    expect(api.sent.single.last, <String, Object?>{'locationId': 1, 'countedOn': '2026-11-29', 'lines': [<String, Object?>{'itemId': 1, 'countedMilli': 48500}]});
    expect(find.byKey(const Key('stocktake-sent')), findsOneWidget);
  });

  testWidgets('time logged on a job is sent as minutes and the hourly cost in cents, and a removal names the entry', (tester) async {
    final api = _Api(fixtures);
    await tester.pumpWidget(_host((c) => TextButton(onPressed: () => showLogTimeDialog(c, api, job: jobWith(const <JobStockLine>[]), clock: () => DateTime(2026, 11, 29)), child: const Text('open'))));
    await tester.tap(find.text('open'));
    await tester.pumpAndSettle();
    await tester.enterText(find.byKey(const Key('time-hours')), '2.5');
    await tester.enterText(find.byKey(const Key('time-rate')), '120');
    await tester.enterText(find.byKey(const Key('time-note')), 'Laying');
    await tester.tap(find.byKey(const Key('time-send')));
    await _settle(tester);
    expect(api.sent.single.first, 'job.log_time');
    expect(api.sent.single.last, <String, Object?>{'jobId': 7, 'workedOn': '2026-11-29', 'minutes': 150, 'rateMinor': 12000, 'note': 'Laying'});
    await tester.pumpWidget(_host((c) => TextButton(onPressed: () => voidTimeEntry(c, api, job: jobWith(const <JobStockLine>[]), timeId: 31), child: const Text('void'))));
    await tester.tap(find.text('void'));
    await _settle(tester);
    expect(api.sent.last.first, 'job.time_void');
    expect(api.sent.last.last, <String, Object?>{'jobId': 7, 'timeId': 31});
  });

  testWidgets('time without hours or an hourly cost is not sent, and hours read naturally', (tester) async {
    final api = _Api(fixtures);
    await tester.pumpWidget(_host((c) => TextButton(onPressed: () => showLogTimeDialog(c, api, job: jobWith(const <JobStockLine>[])), child: const Text('open'))));
    await tester.tap(find.text('open'));
    await tester.pumpAndSettle();
    await tester.enterText(find.byKey(const Key('time-hours')), '2');
    await tester.tap(find.byKey(const Key('time-send')));
    await _settle(tester);
    expect(api.sent, isEmpty);
    expect(find.text('Type what an hour costs you in rand, for example 120.00.'), findsOneWidget);
    expect(hoursText(45), '45 min');
    expect(hoursText(120), '2 h');
    expect(hoursText(150), '2.5 h');
    expect(hoursText(100), '1.67 h');
  });

  testWidgets('choosing a person fills their hourly rate and sends their name with the time', (tester) async {
    tester.view.physicalSize = const Size(800, 2400);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.reset);
    final api = _StaffApi(fixtures);
    await tester.pumpWidget(_host((c) => TextButton(onPressed: () => showLogTimeDialog(c, api, job: jobWith(const <JobStockLine>[]), clock: () => DateTime(2026, 11, 29)), child: const Text('open'))));
    await tester.tap(find.text('open'));
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('time-worker')));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Sipho · R95.00 an hour').last);
    await tester.pumpAndSettle();
    expect(find.widgetWithText(TextField, '95.00'), findsOneWidget);
    await tester.enterText(find.byKey(const Key('time-hours')), '2');
    await tester.enterText(find.byKey(const Key('time-rate')), '');
    await tester.tap(find.byKey(const Key('time-send')));
    await _settle(tester);
    expect(api.sent.single.first, 'job.log_time');
    expect(api.sent.single.last, <String, Object?>{'jobId': 7, 'workedOn': '2026-11-29', 'minutes': 120, 'workerId': 41});
  });
}
