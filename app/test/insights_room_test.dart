// The insights room (lib/engine/insights_room.dart). Pinned: the aged balances show the engine's totals and each age, a customer opens to its invoices and an invoice opens its record; the job list shows profit and margin from the engine and
// opens to its parts; when the engine leaves cost out (no permission) the room says so instead of showing a profit; a section the member may not read is not shown; an unreadable one says so; "how is this worked out" shows the engine's wording.
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:the_office/engine/engine_api.dart';
import 'package:the_office/engine/engine_fixtures.dart';
import 'package:the_office/engine/insights_room.dart';

EngineResponse _ok(Map<String, Object?> r) => EngineResponse(200, <String, Object?>{'status': 'ok', 'result': r});

class _Api extends FixtureEngineApi {
  final Map<String, EngineResponse> reads;
  _Api(Map<String, EngineResponse> fixtures, this.reads) : super(fixtures);
  @override
  Future<EngineResponse> read(String path) async => reads[path] ?? const EngineResponse(500, null);
  @override
  Future<EngineResponse> record(String kind, int id) async => const EngineResponse(404, null);
}

Map<String, Object?> _aged() => <String, Object?>{
      'asOf': '2026-11-30', 'totalMinor': 445000, 'measure': 'aged_receivables',
      'buckets': <String, Object?>{'notDue': 115000, 'd1to30': 100000, 'd31to60': 115000, 'd61to90': 0, 'over90': 115000},
      'rows': [
        <String, Object?>{
          'partyId': 9, 'partyName': 'Dlamini', 'totalMinor': 230000, 'buckets': <String, Object?>{},
          'items': [<String, Object?>{'ref': <String, Object?>{'kind': 'document', 'id': 31}, 'number': 4, 'dueOn': '2026-10-01', 'dueRecorded': false, 'daysLate': 60, 'bucket': 'd31to60', 'outstandingMinor': 115000}],
        },
      ],
    };

Map<String, Object?> _jobs({bool shown = true}) => <String, Object?>{
      'stockCostShown': shown, 'measure': 'job_profit',
      'totals': <String, Object?>{'incomeMinor': 200000, 'costMinor': shown ? 70000 : null, 'profitMinor': shown ? 130000 : null},
      'rows': [
        <String, Object?>{
          'jobId': 1, 'description': 'Lounge floor', 'partyName': 'Mokoena', 'status': 'open', 'incomeMinor': 200000, 'expensesMinor': 20000, 'stockCostMinor': shown ? 50000 : null, 'paidMinor': 0,
          'profitMinor': shown ? 130000 : null, 'marginPercent': shown ? 65 : null, 'varianceToQuoteMinor': 10000, 'documents': [<String, Object?>{'id': 31, 'kind': 'invoice'}],
        },
      ],
    };

Future<void> _show(WidgetTester tester, Map<String, EngineResponse> reads) async {
  tester.view.physicalSize = const Size(800, 3000);
  tester.view.devicePixelRatio = 1.0;
  addTearDown(tester.view.reset);
  await tester.pumpWidget(MaterialApp(home: Scaffold(body: InsightsRoom(api: _Api(engineResponsesFrom(engineFixtureJson), reads)))));
  for (var i = 0; i < 5; i++) {
    await tester.pump(const Duration(milliseconds: 100));
  }
}

void main() {
  final measures = _ok(<String, Object?>{'measures': [<String, Object?>{'id': 'aged_receivables', 'label': 'Owed', 'definition': 'Each unpaid invoice grouped by days past due.'}]});

  testWidgets('aged balances and job profit are shown as the engine worked them out, and open to the records behind them', (tester) async {
    await _show(tester, <String, EngineResponse>{'/engine/reports/aged-receivables': _ok(_aged()), '/engine/reports/aged-payables': _ok(_aged()), '/engine/reports/job-profit': _ok(_jobs()), '/engine/measures': measures});
    expect(find.byKey(const Key('owed-total')), findsOneWidget);
    expect(find.text('R4,450.00'), findsWidgets);
    expect(find.byKey(const Key('owed-over90')), findsOneWidget);
    expect(find.text('Profit so far R1,300.00 on R2,000.00 invoiced'), findsOneWidget);
    await tester.tap(find.byKey(const Key('insights-job-1')));
    await tester.pumpAndSettle();
    expect(find.text('Stock used, at cost'), findsOneWidget);
    expect(find.text('65% margin'), findsOneWidget);
    await tester.tap(find.byKey(const Key('owed-party-9')));
    await tester.pumpAndSettle();
    expect(find.textContaining('60 days late · due 1 Oct 2026 (30 days after issue)'), findsOneWidget);
  });

  testWidgets('without permission to see costs the room says so and shows no profit', (tester) async {
    await _show(tester, <String, EngineResponse>{'/engine/reports/aged-receivables': _ok(_aged()), '/engine/reports/aged-payables': _ok(_aged()), '/engine/reports/job-profit': _ok(_jobs(shown: false)), '/engine/measures': measures});
    expect(find.byKey(const Key('insights-jobs-hidden')), findsOneWidget);
    expect(find.textContaining('Profit so far'), findsNothing);
  });

  testWidgets('a section the member may not read is not shown, and an unreadable one says so', (tester) async {
    await _show(tester, <String, EngineResponse>{'/engine/reports/aged-receivables': const EngineResponse(403, null), '/engine/reports/aged-payables': const EngineResponse(500, null), '/engine/reports/job-profit': _ok(_jobs()), '/engine/measures': measures});
    expect(find.byKey(const Key('owed-total')), findsNothing);
    expect(find.byKey(const Key('insights-owe-error')), findsOneWidget);
    expect(find.byKey(const Key('insights-job-1')), findsOneWidget);
  });

  testWidgets('the info button shows the engine\'s wording for the measure', (tester) async {
    await _show(tester, <String, EngineResponse>{'/engine/reports/aged-receivables': _ok(_aged()), '/engine/reports/aged-payables': _ok(_aged()), '/engine/reports/job-profit': _ok(_jobs()), '/engine/measures': measures});
    await tester.tap(find.byKey(const Key('insights-info-owed')));
    await tester.pumpAndSettle();
    expect(find.text('Each unpaid invoice grouped by days past due.'), findsOneWidget);
  });

  testWidgets('this period against the last, the monthly trend, and the double-count warning are shown as the engine gave them', (tester) async {
    final change = _ok(<String, Object?>{
      'current': <String, Object?>{'from': '2026-11-01', 'to': '2026-11-29', 'totals': <String, Object?>{'incomeMinor': 600000, 'costOfSalesMinor': 100000, 'expensesMinor': 150000, 'profitMinor': 350000}},
      'previous': <String, Object?>{'from': '2026-10-03', 'to': '2026-10-31', 'totals': <String, Object?>{'incomeMinor': 500000, 'costOfSalesMinor': 100000, 'expensesMinor': 200000, 'profitMinor': 200000}},
      'change': <String, Object?>{
        'income': <String, Object?>{'amountMinor': 100000, 'percent': 20, 'direction': 'up'},
        'costOfSales': <String, Object?>{'amountMinor': 0, 'percent': 0, 'direction': 'unchanged'},
        'expenses': <String, Object?>{'amountMinor': -50000, 'percent': -25, 'direction': 'down'},
        'profit': <String, Object?>{'amountMinor': 150000, 'percent': 75, 'direction': 'up'},
      },
      'findings': [<String, Object?>{'statement': 'Income went up by R1,000.00 (20%): R5,000.00 before, R6,000.00 now.', 'certainty': 'calculated', 'basis': ['profit and loss']}],
      'notEstablished': ['Why any figure changed: the books record what was booked, not the reason.'],
    });
    final trend = _ok(<String, Object?>{
      'months': [
        <String, Object?>{'month': '2026-10', 'incomeMinor': 500000, 'costOfSalesMinor': 100000, 'expensesMinor': 200000, 'profitMinor': 200000},
        <String, Object?>{'month': '2026-11', 'incomeMinor': 600000, 'costOfSalesMinor': 100000, 'expensesMinor': 150000, 'profitMinor': 350000},
      ],
    });
    final jobs = _jobs();
    ((jobs['rows'] as List).first as Map<String, Object?>)
      ..['labourMinor'] = 48000
      ..['labourMinutes'] = 240
      ..['warnings'] = [<String, Object?>{'kind': 'materials_and_stock', 'text': 'Materials bought for this job (R200.00) and stock issued to it (R500.00) are both counted as cost. If they are the same goods, one of them is counted twice.'}];
    await _show(tester, <String, EngineResponse>{'/engine/reports/change': change, '/engine/reports/monthly?months=6': trend, '/engine/reports/aged-receivables': _ok(_aged()), '/engine/reports/aged-payables': _ok(_aged()), '/engine/reports/job-profit': _ok(jobs), '/engine/measures': measures});
    expect(find.byKey(const Key('change-profitMinor')), findsOneWidget);
    expect(find.text('R3,500.00'), findsWidgets);
    expect(find.text('up 75%'), findsOneWidget);
    expect(find.text('down 25%'), findsOneWidget);
    expect(find.textContaining('Income went up by R1,000.00'), findsOneWidget);
    expect(find.byKey(const Key('change-not-established')), findsOneWidget);
    expect(find.byKey(const Key('trend-profit-2026-11')), findsOneWidget);
    await tester.tap(find.byKey(const Key('insights-job-1')));
    await tester.pumpAndSettle();
    expect(find.text('R480.00'), findsOneWidget);
    expect(find.byKey(const Key('insights-warning-1')), findsOneWidget);
  });
}
