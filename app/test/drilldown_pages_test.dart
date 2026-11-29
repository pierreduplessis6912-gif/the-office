// The drill-down pages (lib/engine/record_page.dart, item_page.dart, job_page.dart). Pinned: a record opens with its title, figures, lines and a tap on a connected record opens that one; a record the engine will not show says so; an item shows on
// hand, where it is, what is promised and every movement, and a movement from a goods receipt opens that document; a job shows the stock held and issued under its reference and nothing for a job with no reference. Read only, recorded answers.
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:the_office/engine/assistant_model.dart';
import 'package:the_office/engine/engine_api.dart';
import 'package:the_office/engine/engine_fixtures.dart';
import 'package:the_office/engine/item_page.dart';
import 'package:the_office/engine/job_page.dart';
import 'package:the_office/engine/record_page.dart';

class _Api extends FixtureEngineApi {
  final Map<String, EngineResponse> reads;
  final Map<String, EngineResponse> records;
  _Api(Map<String, EngineResponse> fixtures, {this.reads = const <String, EngineResponse>{}, this.records = const <String, EngineResponse>{}}) : super(fixtures);
  @override
  Future<EngineResponse> read(String path) async => reads[path] ?? const EngineResponse(500, null);
  @override
  Future<EngineResponse> record(String kind, int id) async => records['$kind/$id'] ?? const EngineResponse(404, null);
  final List<List<Object?>> sentForApproval = <List<Object?>>[];
  @override
  Future<EngineResponse> propose(String capability, Map<String, Object?> payload, String transcript) async {
    sentForApproval.add(<Object?>[capability, payload]);
    return const EngineResponse(200, <String, Object?>{'status': 'held', 'actionId': 9});
  }
}

EngineResponse _ok(Map<String, Object?> result) => EngineResponse(200, <String, Object?>{'status': 'ok', 'result': result});

EngineResponse _record(String title, {List<Object?> relations = const <Object?>[]}) => _ok(<String, Object?>{
      'ref': <String, Object?>{'kind': 'document', 'id': 1},
      'version': 1,
      'title': title,
      'fields': <Object?>[
        <String, Object?>{'key': 'status', 'label': 'Status', 'value': 'open'},
        <String, Object?>{'key': 'currency', 'label': 'Currency', 'value': 'ZAR'},
        <String, Object?>{'key': 'grossMinor', 'label': 'Total', 'value': 128800},
      ],
      'collections': <String, Object?>{
        'lines': <Object?>[
          <String, Object?>{'lineNo': 1, 'description': 'Vinyl plank 4mm', 'quantityMilli': 100000, 'unit': 'm2', 'unitPriceMinor': 28000, 'taxBp': 1500},
        ],
      },
      'relations': relations,
      'actions': <Object?>[],
      'history': <Object?>[
        <String, Object?>{'eventId': 5, 'type': 'purchase_order.created', 'at': '2026-11-10', 'actor': 'owner@example.com'},
      ],
    });

Future<void> _show(WidgetTester tester, Widget page) async {
  await tester.pumpWidget(MaterialApp(home: page));
  for (var i = 0; i < 4; i++) {
    await tester.pump(const Duration(milliseconds: 100));
  }
}

void main() {
  final fixtures = engineResponsesFrom(engineFixtureJson);

  testWidgets('a record shows its title, figures and lines; a connected record opens on a tap', (tester) async {
    final api = _Api(fixtures, records: <String, EngineResponse>{
      'document/1': _record('Purchase order #1', relations: <Object?>[
        <String, Object?>{'role': 'receipt', 'ref': <String, Object?>{'kind': 'document', 'id': 2}, 'label': 'Goods receipt'},
      ]),
      'document/2': _record('Goods receipt #1'),
    });
    await _show(tester, RecordPage(api: api, kind: 'document', id: 1));
    expect(find.text('Purchase order #1'), findsWidgets);
    expect(find.textContaining('Vinyl plank 4mm'), findsOneWidget);
    expect(find.text('R1,288.00'), findsOneWidget);
    await tester.tap(find.text('Goods receipt'));
    for (var i = 0; i < 6; i++) {
      await tester.pump(const Duration(milliseconds: 100));
    }
    expect(find.text('Goods receipt #1'), findsWidgets);
  });

  testWidgets('a record the engine will not show says so', (tester) async {
    await _show(tester, RecordPage(api: _Api(fixtures), kind: 'document', id: 99));
    expect(find.byKey(const Key('record-unavailable')), findsOneWidget);
  });

  testWidgets('an item shows what is on hand, where, what is promised and every movement', (tester) async {
    tester.view.physicalSize = const Size(800, 3000);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.reset);
    final api = _Api(fixtures, reads: <String, EngineResponse>{
      '/engine/stock?itemId=1': _ok(<String, Object?>{
        'stock': <Object?>[
          <String, Object?>{'itemId': 1, 'sku': 'VP-4', 'name': 'Vinyl plank 4mm', 'unit': 'm2', 'quantityMilli': 80000, 'reservedMilli': 40000, 'availableMilli': 40000, 'valueMinor': 2240000, 'averageCostMinor': 28000, 'belowReorder': false, 'locations': <Object?>[
            <String, Object?>{'locationId': 1, 'locationName': 'Warehouse', 'quantityMilli': 50000},
            <String, Object?>{'locationId': 2, 'locationName': 'Van 1', 'quantityMilli': 30000},
          ]},
        ],
      }),
      '/engine/stock/ledger?itemId=1': _ok(<String, Object?>{
        'moves': <Object?>[
          <String, Object?>{'id': 1, 'kind': 'receive', 'direction': 'in', 'quantityMilli': 80000, 'valueMinor': 2240000, 'locationName': 'Warehouse', 'occurredOn': '2026-11-17', 'sourceDocumentId': 4},
        ],
      }),
      '/engine/stock/reservations?itemId=1': _ok(<String, Object?>{
        'reservations': <Object?>[
          <String, Object?>{'id': 40, 'itemId': 1, 'quantityMilli': 40000, 'remainingMilli': 40000, 'forRef': 'Dlamini lounge', 'reservedOn': '2026-11-18'},
        ],
      }),
    }, records: <String, EngineResponse>{'document/4': _record('Goods receipt #1')});
    await _show(tester, ItemPage(api: api, itemId: 1, name: 'Vinyl plank 4mm'));
    expect(find.byKey(const Key('item-title')), findsOneWidget);
    expect(find.text('Warehouse'), findsOneWidget);
    expect(find.text('Van 1'), findsOneWidget);
    expect(find.textContaining('Dlamini lounge'), findsOneWidget);
    expect(find.text('Received'), findsOneWidget);
    await tester.ensureVisible(find.text('Received'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Received'));
    for (var i = 0; i < 6; i++) {
      await tester.pump(const Duration(milliseconds: 100));
    }
    expect(find.text('Goods receipt #1'), findsWidgets);
  });

  testWidgets('an item the engine cannot read says so', (tester) async {
    await _show(tester, ItemPage(api: _Api(fixtures), itemId: 7, name: 'Gone'));
    expect(find.byKey(const Key('item-unavailable')), findsOneWidget);
  });

  JobEntry job({List<JobStockLine> issued = const <JobStockLine>[], List<JobStockLine> held = const <JobStockLine>[], int? cost}) => JobEntry(
        id: 1, partyId: 4, customer: 'Dlamini Homes', description: 'Fit vinyl plank', site: '14 Acacia Road', reference: 'Dlamini lounge', scheduledOn: '2026-11-30', assignee: '', overdue: false, linked: 0,
        status: 'open', stockIssued: issued, stockHeld: held, stockCostMinor: cost,
        documents: const <JobDocument>[JobDocument(5, 'quotation', 1)]);

  testWidgets('a job shows the stock held and issued as the engine read it, marks stock tied only by name, and lists its documents', (tester) async {
    tester.view.physicalSize = const Size(800, 2400);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.reset);
    final api = _Api(fixtures, records: <String, EngineResponse>{'document/5': _record('Quotation #1')});
    await _show(tester, JobPage(api: api, job: job(
      issued: const <JobStockLine>[
        JobStockLine(id: 5, itemId: 2, name: 'Floor adhesive 5L', unit: 'each', quantityMilli: 12000, valueMinor: 540000, occurredOn: '2026-11-26', tied: 'job'),
        JobStockLine(id: 6, itemId: 2, name: 'Floor adhesive 5L', unit: 'each', quantityMilli: 1000, valueMinor: 45000, occurredOn: '2026-11-27', tied: 'name'),
      ],
      held: const <JobStockLine>[JobStockLine(id: 42, itemId: 1, name: 'Vinyl plank 4mm', unit: 'm2', quantityMilli: 40000, remainingMilli: 10000, tied: 'job')],
      cost: 585000,
    )));
    expect(find.byKey(const Key('job-title')), findsOneWidget);
    expect(find.textContaining('Floor adhesive 5L · 12 each · 2026-11-26 · cost R5,400.00'), findsOneWidget);
    expect(find.textContaining('· by name'), findsOneWidget);
    expect(find.textContaining('Vinyl plank 4mm · 10 m2 still held (of 40)'), findsOneWidget);
    expect(find.text('Stock cost to this job: R5,850.00'), findsOneWidget);
    expect(find.byKey(const Key('job-doc-5')), findsOneWidget);
    await tester.tap(find.byKey(const Key('job-doc-5')));
    for (var i = 0; i < 6; i++) {
      await tester.pump(const Duration(milliseconds: 100));
    }
    expect(find.text('Quotation #1'), findsWidgets);
  });

  testWidgets('a job lists the time worked on it with its cost and a total', (tester) async {
    tester.view.physicalSize = const Size(800, 2400);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.reset);
    final j = JobEntry(
      id: 1, partyId: 4, customer: 'Dlamini Homes', description: 'Fit vinyl plank', site: '', reference: '', scheduledOn: '', assignee: '', overdue: false,
      time: const <JobTimeLine>[JobTimeLine(id: 31, workedOn: '2026-11-27', minutes: 150, rateMinor: 12000, costMinor: 30000, note: 'Laying')], labourMinutes: 150, labourCostMinor: 30000);
    await _show(tester, JobPage(api: _Api(fixtures), job: j));
    expect(find.text('2026-11-27 · 2.5 h · Laying · R300.00'), findsOneWidget);
    expect(find.text('Total 2.5 h · labour cost R300.00'), findsOneWidget);
    expect(find.byKey(const Key('job-log-time')), findsOneWidget);
    expect(find.byKey(const Key('job-time-void-31')), findsOneWidget);
  });

  testWidgets('a job with no stock says so, and offers to issue or hold some', (tester) async {
    await _show(tester, JobPage(api: _Api(fixtures), job: job()));
    expect(find.byKey(const Key('job-no-stock')), findsOneWidget);
    expect(find.byKey(const Key('job-issue-stock')), findsOneWidget);
    expect(find.byKey(const Key('job-hold-stock')), findsOneWidget);
  });

  testWidgets('an open purchase order offers Receive goods, and what is typed goes for approval as a proposal', (tester) async {
    final po = _ok(<String, Object?>{
      'ref': <String, Object?>{'kind': 'document', 'id': 3},
      'version': 1,
      'title': 'Purchase order #1',
      'fields': <Object?>[
        <String, Object?>{'key': 'kind', 'label': 'Kind', 'value': 'purchase_order'},
        <String, Object?>{'key': 'status', 'label': 'Status', 'value': 'open'},
      ],
      'collections': <String, Object?>{
        'progress': <Object?>[
          <String, Object?>{'lineNo': 1, 'description': 'Vinyl plank 4mm', 'orderedMilli': 100000, 'receivedMilli': 0, 'remainingMilli': 100000, 'stockedMilli': 0, 'itemId': 1},
        ],
      },
      'relations': <Object?>[],
      'actions': <Object?>[],
      'history': <Object?>[],
    });
    final api = _Api(fixtures, records: <String, EngineResponse>{'document/3': po});
    await _show(tester, RecordPage(api: api, kind: 'document', id: 3));
    expect(find.textContaining('still to come 100'), findsOneWidget);
    await tester.tap(find.byKey(const Key('action-receive-goods')));
    await tester.pump(const Duration(milliseconds: 300));
    await tester.enterText(find.byKey(const Key('receive-line-1')), '80');
    await tester.tap(find.byKey(const Key('receive-send')));
    for (var i = 0; i < 5; i++) {
      await tester.pump(const Duration(milliseconds: 100));
    }
    expect(api.sentForApproval.length, 1);
    expect(api.sentForApproval.first.first, 'goods.receive');
    final payload = api.sentForApproval.first.last as Map<String, Object?>;
    expect(payload['orderId'], 3);
    expect((payload['lines'] as List).first, <String, Object?>{'lineNo': 1, 'quantityMilli': 80000});
  });

  testWidgets('a received purchase order offers no Receive goods; a goods receipt offers Put into stock', (tester) async {
    Map<String, Object?> rec(String kind, String status) => <String, Object?>{
          'ref': <String, Object?>{'kind': 'document', 'id': 3},
          'version': 1,
          'title': 'Doc',
          'fields': <Object?>[
            <String, Object?>{'key': 'kind', 'label': 'Kind', 'value': kind},
            <String, Object?>{'key': 'status', 'label': 'Status', 'value': status},
          ],
          'collections': <String, Object?>{},
          'relations': <Object?>[],
          'actions': <Object?>[],
          'history': <Object?>[],
        };
    await _show(tester, RecordPage(api: _Api(fixtures, records: <String, EngineResponse>{'document/3': _ok(rec('purchase_order', 'received'))}), kind: 'document', id: 3));
    expect(find.byKey(const Key('action-receive-goods')), findsNothing);
    await _show(tester, RecordPage(key: UniqueKey(), api: _Api(fixtures, records: <String, EngineResponse>{'document/3': _ok(rec('goods_receipt', 'received'))}), kind: 'document', id: 3));
    expect(find.byKey(const Key('action-into-stock')), findsOneWidget);
  });
}
