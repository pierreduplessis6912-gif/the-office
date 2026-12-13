// lib/data/margin_answer.dart: the engine's margin answer read into what the orb draws. Pinned: with labour and materials only are both offered when time is logged; with none logged only materials only is offered and labour is named as not factored in (and not the final margin); a member who may not see costs gets the income and what was left out; an invoice with no job says why; an unreadable answer is null; every figure is the engine's own.
import 'package:flutter_test/flutter_test.dart';
import 'package:the_office/data/margin_answer.dart';

Map<String, Object?> _ok(Map<String, Object?> result) => <String, Object?>{'status': 'ok', 'result': result};

Map<String, Object?> _full({bool logged = true}) => _ok(<String, Object?>{
      'found': true,
      'jobId': 3,
      'description': 'Lounge floor',
      'incomeMinor': 200000,
      'documents': <Object?>[<String, Object?>{'id': 7, 'kind': 'invoice'}, <String, Object?>{'id': 8, 'kind': 'expense'}],
      'costShown': true,
      'materialsOnly': <String, Object?>{'costMinor': 80000, 'profitMinor': 120000, 'marginPercent': 60, 'expensesMinor': 30000, 'stockMinor': 50000},
      'withLabour': logged ? <String, Object?>{'costMinor': 98000, 'profitMinor': 102000, 'marginPercent': 51, 'labourMinor': 18000, 'labourMinutes': 90} : null,
      'labourLogged': logged,
      'notFactored': logged ? <Object?>[] : <Object?>['labour'],
      'withheld': <Object?>[],
      'warnings': <Object?>[],
      'sources': <String, Object?>{
        'stock': <Object?>[<String, Object?>{'moveId': 4, 'name': 'Vinyl', 'valueMinor': 50000, 'occurredOn': '2026-11-27'}],
        'time': logged ? <Object?>[<String, Object?>{'id': 2, 'workedOn': '2026-11-28', 'minutes': 90, 'costMinor': 18000}] : <Object?>[],
      },
    });

void main() {
  test('time logged: both views, with labour first, and every figure the engine gave', () {
    final a = parseMargin(200, _full())!;
    expect(a.views.map((v) => v.label).toList(), <String>['With labour', 'Materials only']);
    expect(a.views[0].headline, contains('51%'));
    expect(a.views[1].headline, contains('60%'));
    expect(a.notes, isEmpty);
    final labour = a.views[0].rows.firstWhere((r) => r.label.startsWith('Labour'));
    expect(labour.label, contains('90 min'));
    expect(labour.sources.single.label, contains('2026-11-28'));
    final stock = a.views[0].rows.firstWhere((r) => r.label.startsWith('Stock'));
    expect(stock.sources.single.label, contains('Vinyl'));
    expect(a.views[1].rows.any((r) => r.label.startsWith('Labour')), isFalse);
  });

  test('no time logged: materials only, and the answer says labour is not factored in', () {
    final a = parseMargin(200, _full(logged: false))!;
    expect(a.views.map((v) => v.label).toList(), <String>['Materials only']);
    expect(a.notes.single, contains('labour is not factored'));
    expect(a.notes.single, contains('not the final margin'));
  });

  test('a member who may not see costs: income only, and what was left out is said', () {
    final a = parseMargin(200, _ok(<String, Object?>{'found': true, 'description': 'Lounge floor', 'incomeMinor': 200000, 'documents': <Object?>[], 'costShown': false, 'withheld': <Object?>['what the materials and the labour cost, because this member may not see stock values'], 'warnings': <Object?>[], 'materialsOnly': null, 'withLabour': null}))!;
    expect(a.views.single.label, 'Income only');
    expect(a.notes.single, startsWith('Left out:'));
    expect(a.views.single.headline.contains('%'), isFalse);
  });

  test('an invoice with no job says why, and an unreadable answer is null', () {
    final a = parseMargin(200, _ok(<String, Object?>{'found': false, 'reason': 'not_tied_to_a_job'}))!;
    expect(a.views, isEmpty);
    expect(a.notes.single, contains('not tied to a job'));
    expect(parseMargin(403, <String, Object?>{'error': 'no'}), isNull);
    expect(parseMargin(200, null), isNull);
    expect(parseMargin(200, <String, Object?>{'status': 'refused'}), isNull);
  });

  test('nothing invoiced: the percent is not invented', () {
    final r = (_full()['result'] as Map<String, Object?>);
    (r['materialsOnly'] as Map<String, Object?>)['marginPercent'] = null;
    expect(parseMargin(200, _full().map((k, v) => MapEntry(k, k == 'result' ? r : v)))!.views.last.headline, contains('not worked out'));
  });
}
