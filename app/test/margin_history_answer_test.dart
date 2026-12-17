import 'package:flutter_test/flutter_test.dart';
import 'package:the_office/data/margin_history_answer.dart';
import 'package:the_office/data/orb_reply.dart';

Map<String, Object?> ok(Map<String, Object?> result) => {'status': 'ok', 'understood': {'capability': 'reports.margin_history'}, 'result': result};

void main() {
  final full = ok({
    'found': true,
    'description': 'Mokoena lounge',
    'costShown': true,
    'thisJob': {'materialsOnlyPercent': 31, 'withLabourPercent': 22},
    'products': [
      {
        'name': 'Laminate 8mm',
        'count': 2,
        'overallMaterialsOnlyPercent': 27,
        'overallWithLabourPercent': 18,
        'note': null,
        'otherJobs': [
          {'description': 'Dlamini bedroom', 'partyName': 'Dlamini', 'materialsOnlyPercent': 29, 'withLabourPercent': 20},
          {'description': 'Nkosi hall', 'partyName': 'Nkosi', 'materialsOnlyPercent': 25, 'withLabourPercent': null},
        ],
      }
    ],
    'withheld': [],
    'notes': [],
  });

  test('puts this job beside the usual, per product, with the earlier jobs behind it', () {
    final a = parseMarginHistory(200, full)!;
    expect(a.title, 'Mokoena lounge, against your usual');
    expect(a.views.map((v) => v.label), ['With labour', 'Materials only']);
    expect(a.views[0].headline, 'This job 22%');
    expect(a.views[1].headline, 'This job 31%');
    final row = a.views[1].rows.single;
    expect(row.label, 'Laminate 8mm · 2 other finished jobs');
    expect(row.value, 'usual 27%');
    expect(row.sources.map((s) => s.value), ['29%', '25%']);
    expect(a.capability, 'reports.margin_history');
  });

  test('without labour logged there is one view only', () {
    final r = (full['result'] as Map<String, Object?>);
    final only = ok({...r, 'thisJob': {'materialsOnlyPercent': 31, 'withLabourPercent': null}});
    expect(parseMarginHistory(200, only)!.views.map((v) => v.label), ['Materials only']);
  });

  test('one earlier job is not called usual, and the engine\'s own note is kept', () {
    final one = ok({
      'found': true,
      'description': 'Hall',
      'thisJob': {'materialsOnlyPercent': 30, 'withLabourPercent': null},
      'products': [
        {'name': 'Vinyl', 'overallMaterialsOnlyPercent': null, 'otherJobs': [{'description': 'Old hall', 'partyName': 'X', 'materialsOnlyPercent': 28}], 'note': 'Only one other finished job used Vinyl, so this is one comparison, not a pattern.'}
      ],
      'withheld': [],
      'notes': [],
    });
    final a = parseMarginHistory(200, one)!;
    expect(a.views.single.rows.single.value, 'not enough jobs to call it usual');
    expect(a.notes, contains('Only one other finished job used Vinyl, so this is one comparison, not a pattern.'));
  });

  test('a member who may not see costs gets the engine\'s reason and no figures', () {
    final w = ok({'found': true, 'description': 'Hall', 'thisJob': null, 'products': [], 'withheld': ['how this job compares with your earlier ones'], 'notes': []});
    final a = parseMarginHistory(200, w)!;
    expect(a.views, isEmpty);
    expect(a.notes.single, startsWith('Left out: how this job compares'));
  });

  test('not tied to a job, and an unreadable reply', () {
    expect(parseMarginHistory(200, ok({'found': false, 'reason': 'not_tied_to_a_job'}))!.notes.single, contains('not tied to a job'));
    expect(parseMarginHistory(500, full), isNull);
    expect(parseMarginHistory(200, 'nonsense'), isNull);
  });

  test('a spoken sentence that reaches margin history is drawn by this parser', () {
    final a = parseOrbReply(200, full);
    expect(a!.title, 'Mokoena lounge, against your usual');
  });
}
