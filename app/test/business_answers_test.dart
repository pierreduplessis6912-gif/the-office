import 'package:flutter_test/flutter_test.dart';
import 'package:the_office/data/orb_reply.dart';

Map<String, Object?> ok(String cap, Map<String, Object?> result) => <String, Object?>{'status': 'ok', 'understood': <String, Object?>{'capability': cap}, 'result': result};

void main() {
  test('aged receivables: ages that hold nothing are left out, each name opens to its invoices', () {
    final a = parseOrbReply(200, ok('reports.aged_receivables', <String, Object?>{
      'asOf': '2026-12-14', 'totalMinor': 300000,
      'buckets': <String, Object?>{'notDue': 100000, 'd1to30': 0, 'd31to60': 200000, 'd61to90': 0, 'over90': 0},
      'rows': <Object?>[<String, Object?>{'partyName': 'Pillay Interiors', 'totalMinor': 200000, 'items': <Object?>[<String, Object?>{'number': 4, 'dueOn': '2026-09-27', 'daysLate': 78, 'outstandingMinor': 200000}]}],
    }));
    expect(a!.title, 'What customers owe');
    final rows = a.views.single.rows;
    expect(rows.map((r) => r.label), <String>['Not due yet', '31 to 60 days late', 'Pillay Interiors']);
    expect(rows.last.sources.single.label, contains('78 days late'));
    expect(a.capability, 'reports.aged_receivables');
  });
  test('aged payables says it is bills, and says plainly when nothing is owed', () {
    final a = parseOrbReply(200, ok('reports.aged_payables', <String, Object?>{'asOf': '2026-12-14', 'totalMinor': 0, 'buckets': <String, Object?>{'notDue': 0}, 'rows': <Object?>[]}));
    expect(a!.title, contains('suppliers'));
    expect(a.views.single.headline, 'Nothing outstanding');
    expect(a.notes.single, contains('2026-12-14'));
  });
  test('profit by job: each job opens to what it earned and cost; costs withheld are said so', () {
    final job = <String, Object?>{'description': 'Fit vinyl plank, Pillay lounge', 'status': 'done', 'incomeMinor': 2728000, 'expensesMinor': 0, 'stockCostMinor': 1059166, 'labourMinutes': 360, 'labourMinor': 72000};
    final a = parseOrbReply(200, ok('reports.job_profit', <String, Object?>{'stockCostShown': true, 'totals': <String, Object?>{'incomeMinor': 2728000, 'profitMinor': 1596834}, 'rows': <Object?>[job]}));
    expect(a!.views.single.rows.single.sources.map((s) => s.label), contains('Labour (360 min logged)'));
    final hidden = parseOrbReply(200, ok('reports.job_profit', <String, Object?>{'stockCostShown': false, 'totals': <String, Object?>{'incomeMinor': 2728000}, 'rows': <Object?>[job]}));
    expect(hidden!.notes.single, contains('left out'));
    expect(hidden.views.single.rows.single.sources.map((s) => s.label), isNot(contains('Stock issued')));
  });
  test('this month against last: the engine\'s own sentences are the notes', () {
    final t = <String, Object?>{'incomeMinor': 10, 'costOfSalesMinor': 0, 'expensesMinor': 5, 'profitMinor': 5};
    final a = parseOrbReply(200, ok('reports.change', <String, Object?>{'current': <String, Object?>{'totals': t}, 'previous': <String, Object?>{'totals': t}, 'findings': <Object?>[<String, Object?>{'statement': 'Income went up by R13,900.00.'}]}));
    expect(a!.notes.single, 'Income went up by R13,900.00.');
    expect(a.views.single.rows.length, 4);
  });
  test('the monthly trend lists each month, and nothing at all is not drawn', () {
    final a = parseOrbReply(200, ok('reports.monthly', <String, Object?>{'months': <Object?>[<String, Object?>{'month': '2026-10', 'incomeMinor': 1, 'costOfSalesMinor': 0, 'expensesMinor': 0, 'profitMinor': 1}]}));
    expect(a!.views.single.rows.single.label, '2026-10');
    final none = parseOrbReply(200, ok('reports.monthly', <String, Object?>{'months': <Object?>[]}));
    expect(none, isNull);
  });
}
