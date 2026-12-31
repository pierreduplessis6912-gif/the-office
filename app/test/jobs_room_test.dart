// The jobs room (lib/engine/jobs_room.dart) and the make-a-job form (lib/engine/job_form.dart). Pinned: the room groups the engine's rows (overdue by the engine's flag, this week, later, no date yet) and
// moves nothing; a read that cannot be understood says so; the form lists only customers (and installers for the optional person), sends exactly the job.create payload to be HELD, refuses an empty
// customer, an empty piece of work and a date that is not a date without sending, and shows the engine's own reason on a refusal; the approval lines read a job in words. Recorded client, no network.
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:the_office/engine/assistant_model.dart';
import 'package:the_office/engine/engine_api.dart';
import 'package:the_office/engine/engine_fixtures.dart';
import 'package:the_office/engine/job_actions.dart';
import 'package:the_office/engine/job_form.dart';
import 'package:the_office/engine/jobs_room.dart';

import 'set_day.dart';

EngineResponse _ok(Map<String, Object?> result) => EngineResponse(200, <String, Object?>{'status': 'ok', 'result': result});

class _JApi extends FixtureEngineApi {
  final EngineResponse answer;
  final EngineResponse jobsAnswer;
  _JApi(Map<String, EngineResponse> fixtures, this.answer, this.jobsAnswer) : super(fixtures);

  @override
  Future<EngineResponse> jobs({String? status}) async {
    asked.add(status);
    return jobsAnswer;
  }

  final List<String?> asked = <String?>[];

  @override
  Future<EngineResponse> propose(String capability, Map<String, Object?> payload, String transcript) async {
    await super.propose(capability, payload, transcript);
    return answer;
  }

  @override
  Future<EngineResponse> parties({String? role}) async => _ok(<String, Object?>{
        'parties': [
          <String, Object?>{'id': 3, 'name': 'Mokoena', 'kind': 'person', 'roles': ['customer']},
          <String, Object?>{'id': 4, 'name': 'Timber Supplies', 'kind': 'organisation', 'roles': ['supplier']},
          <String, Object?>{'id': 5, 'name': 'Sipho', 'kind': 'person', 'roles': ['installer']},
        ],
        'count': 3,
      });
}

const _held = EngineResponse(200, <String, Object?>{'status': 'held', 'actionId': 7, 'message': 'Waiting for approval.'});
Map<String, Object?> _job(int id, String what, {String? on, bool overdue = false, String? who, String? site, Map<String, Object?>? money, List<Object?>? snags, bool workDone = false}) => <String, Object?>{
      'id': id, 'partyId': 3, 'partyName': 'Mokoena', 'description': what, 'siteAddress': site, 'reference': null, 'scheduledOn': on, 'assigneeId': null, 'assigneeName': who, 'status': 'open', 'markedDone': workDone, 'overdue': overdue, 'snags': snags ?? <Object?>[], 'openSnags': (snags ?? <Object?>[]).where((s) => s is Map && s['open'] == true).length, 'money': money ?? <String, Object?>{'quotedMinor': 0, 'invoicedMinor': 0, 'paidMinor': 0, 'spentMinor': 0, 'leftOverMinor': 0, 'linked': 0},
    };
final _jobs = _ok(<String, Object?>{
  'jobs': [
    _job(2, 'Bedroom blinds', on: '2026-11-12', overdue: true),
    _job(1, 'Lounge floor', on: '2026-11-20', who: 'Sipho', site: '12 Palm Rd', money: <String, Object?>{'quotedMinor': 115000, 'invoicedMinor': 115000, 'paidMinor': 50000, 'spentMinor': 23000, 'leftOverMinor': 27000, 'linked': 3}, snags: [<String, Object?>{'id': 31, 'note': 'Scratch near the door', 'open': true}, <String, Object?>{'id': 32, 'note': 'Fixed already', 'open': false}]),
    _job(4, 'Patio', on: '2026-12-10'),
    _job(3, 'Quote visit'),
    <String, Object?>{'partyName': 'x'},
  ],
  'count': 4,
});

Future<void> _room(WidgetTester tester, EngineApi api) async {
  // as tall as a phone: the lists end with room for the orb
  tester.view.physicalSize = const Size(2400, 3600);
  addTearDown(tester.view.reset);
  await tester.pumpWidget(MaterialApp(home: Scaffold(body: JobsRoom(key: UniqueKey(), api: api, clock: () => DateTime(2026, 11, 17)))));
  await tester.pump();
  await tester.pump();
}

Future<void> _form(WidgetTester tester, EngineApi api) async {
  // as tall as a phone: the lists end with room for the orb
  tester.view.physicalSize = const Size(2400, 3600);
  addTearDown(tester.view.reset);
  await tester.pumpWidget(MaterialApp(home: Scaffold(body: JobForm(key: UniqueKey(), api: api, onClose: () {}))));
  await tester.pump();
  await tester.pump();
}

Future<void> _pickCustomer(WidgetTester tester) async {
  await tester.tap(find.byKey(const Key('job-form-customer')));
  await tester.pumpAndSettle();
  await tester.tap(find.text('Mokoena').last);
  await tester.pumpAndSettle();
}

Future<void> _send(WidgetTester tester) async {
  await tester.ensureVisible(find.byKey(const Key('job-form-send')));
  await tester.tap(find.byKey(const Key('job-form-send')));
  await tester.pump();
  await tester.pump();
}

void main() {
  actionTests();
  final fixtures = engineResponsesFrom(engineFixtureJson);

  testWidgets('the room groups the rows and a row without a description is left out', (tester) async {
    await _room(tester, _JApi(fixtures, _held, _jobs));
    expect(find.byKey(const Key('jobs-group-overdue')), findsOneWidget);
    expect(find.byKey(const Key('jobs-group-week')), findsOneWidget);
    expect(find.byKey(const Key('jobs-group-later')), findsOneWidget);
    expect(find.byKey(const Key('jobs-group-undated')), findsOneWidget);
    for (final id in [1, 2, 3, 4]) {
      expect(find.byKey(Key('job-row-$id')), findsOneWidget);
    }
    expect(find.text('Mokoena · Lounge floor'), findsOneWidget);
    expect(find.text('With Sipho'), findsOneWidget);
    expect(find.text('12 Palm Rd'), findsOneWidget);
    expect(find.byKey(const Key('job-money-1')), findsOneWidget);
    expect(find.text('Quoted R1,150.00 · Invoiced R1,150.00 · Paid R500.00 · Spent R230.00 · Left over R270.00'), findsOneWidget);
    expect(find.byKey(const Key('job-money-2')), findsNothing);
    expect(find.text('Snag: Scratch near the door'), findsOneWidget);
    expect(find.textContaining('Fixed already'), findsNothing);
    await _room(tester, _AApi(fixtures, _held, _ok(<String, Object?>{'jobs': [_job(1, 'Hall', on: '2026-11-20', snags: [<String, Object?>{'id': 31, 'note': 'Scratch', 'open': true}, <String, Object?>{'id': 32, 'note': 'Gap', 'open': true}])], 'count': 1})));
    expect(find.text('Snag: Gap'), findsOneWidget);   // two on one job, side by side
    expect(tester.takeException(), isNull);
    await _room(tester, _JApi(fixtures, _held, _jobs));
    expect(find.text('Overdue'), findsWidgets);
    expect(find.text('No date yet'), findsWidgets);
  });

  testWidgets('many overdue jobs do not bury the one that starts today, and a job is found by its customer', (tester) async {
    final many = _ok(<String, Object?>{
      'jobs': [for (var i = 1; i <= 20; i++) _job(i, 'Old work $i', on: '2026-10-${(i + 9).toString().padLeft(2, '0')}', overdue: true), _job(40, 'Stairs for today', on: '2026-11-17'), _job(41, 'Nobody gave a day')],
      'count': 22,
    });
    await _room(tester, _JApi(fixtures, _held, many));
    expect(find.text('Overdue, the newest 2 of 20'), findsOneWidget);
    expect(find.byKey(const Key('job-row-20')), findsOneWidget);
    expect(find.byKey(const Key('job-row-1')), findsNothing);
    expect(find.byKey(const Key('job-row-40')), findsOneWidget);
    expect(find.byKey(const Key('job-row-41')), findsOneWidget);
    await tester.enterText(find.byKey(const Key('jobs-find')), 'work 3');
    await tester.pump();
    expect(find.byKey(const Key('job-row-3')), findsOneWidget);
    expect(find.byKey(const Key('job-row-40')), findsNothing);
    await tester.enterText(find.byKey(const Key('jobs-find')), 'zanzibar');
    await tester.pump();
    expect(find.byKey(const Key('jobs-none-fit')), findsOneWidget);
    await tester.enterText(find.byKey(const Key('jobs-find')), '');
    await tester.pump();
    await tester.tap(find.byKey(const Key('jobs-all-late')));
    await tester.pump();
    expect(find.byKey(const Key('job-row-1'), skipOffstage: false), findsOneWidget);
  });

  // Pierre, 2026-12-30: "You search for Koos, it's not there. Why is that?" The app kept the first 50 rows of any list, the oldest first.
  testWidgets('a job behind sixty old ones is on the list, and one that was not sent is looked for', (tester) async {
    final many = _ok(<String, Object?>{
      'jobs': [for (var i = 1; i <= 60; i++) _job(i, 'Old work $i', on: '2026-0${1 + (i - 1) ~/ 20}-${((i - 1) % 20 + 1).toString().padLeft(2, '0')}', overdue: true), _job(97, 'Budget laminate', on: '2026-11-16', overdue: true), _job(98, 'Stairs', on: '2026-11-18')],
      'count': 62,
    });
    final far = _ok(<String, Object?>{'jobs': [_job(5, 'Old work 5', overdue: true), <String, Object?>{..._job(300, 'Finished long ago', on: '2025-02-01'), 'status': 'done'}], 'count': 2});
    await _room(tester, _JApi(<String, EngineResponse>{...fixtures, 'read:/engine/jobs?status=any&text=long+ago': far}, _held, many));
    expect(find.text('Overdue, the newest 2 of 61'), findsOneWidget);
    expect(find.byKey(const Key('job-row-97')), findsOneWidget);
    expect(find.byKey(const Key('job-row-98')), findsOneWidget);
    await tester.enterText(find.byKey(const Key('jobs-find')), 'laminate');
    await tester.pump();
    expect(find.byKey(const Key('job-row-97')), findsOneWidget);
    await tester.enterText(find.byKey(const Key('jobs-find')), 'long ago');
    await tester.pump();
    expect(find.text('Looking through every job…'), findsOneWidget);
    await tester.pump(const Duration(milliseconds: 400));
    await tester.pump();
    expect(find.byKey(const Key('job-row-300')), findsOneWidget);
    expect(find.text('Done or cancelled'), findsOneWidget);
  });

  testWidgets('an empty list and an unreadable answer say so', (tester) async {
    await _room(tester, _JApi(fixtures, _held, _ok(<String, Object?>{'jobs': <Object?>[], 'count': 0})));
    expect(find.byKey(const Key('jobs-empty')), findsOneWidget);
    await _room(tester, _JApi(fixtures, _held, const EngineResponse(500, <String, Object?>{})));
    expect(find.byKey(const Key('jobs-error')), findsOneWidget);
  });

  testWidgets('the plus opens the form', (tester) async {
    await _room(tester, _JApi(fixtures, _held, _jobs));
    await tester.tap(find.byKey(const Key('jobs-add')));
    await tester.pump();
    await tester.pump();
    expect(find.byKey(const Key('job-form-send')), findsOneWidget);
  });

  testWidgets('the form lists only customers and installers and sends the exact payload to be held', (tester) async {
    final api = _JApi(fixtures, _held, _jobs);
    await _form(tester, api);
    await tester.tap(find.byKey(const Key('job-form-customer')));
    await tester.pumpAndSettle();
    expect(find.text('Timber Supplies'), findsNothing);
    await tester.tap(find.text('Mokoena').last);
    await tester.pumpAndSettle();
    await tester.enterText(find.byKey(const Key('job-form-what')), ' Lounge floor ');
    await tester.enterText(find.byKey(const Key('job-form-site')), '12 Palm Rd');
    await setDay(tester, 'job-form-date', '2026-11-20');
    await tester.enterText(find.byKey(const Key('job-form-reference')), 'PO-7');
    await tester.ensureVisible(find.byKey(const Key('job-form-installer')));
    await tester.tap(find.byKey(const Key('job-form-installer')));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Sipho').last);
    await tester.pumpAndSettle();
    await _send(tester);
    expect(api.proposed.length, 1);
    expect(api.proposed.first['capability'], 'job.create');
    expect(api.proposed.first['payload'], <String, Object?>{'partyId': 3, 'description': 'Lounge floor', 'siteAddress': '12 Palm Rd', 'scheduledOn': '2026-11-20', 'assigneeId': 5, 'reference': 'PO-7'});
    expect(find.byKey(const Key('job-form-sent')), findsOneWidget);
  });

  testWidgets('only the customer and the work are needed, and the rest is left out of the payload', (tester) async {
    final api = _JApi(fixtures, _held, _jobs);
    await _form(tester, api);
    await _pickCustomer(tester);
    await tester.enterText(find.byKey(const Key('job-form-what')), 'Patio');
    await _send(tester);
    expect(api.proposed.first['payload'], <String, Object?>{'partyId': 3, 'description': 'Patio'});
  });

  testWidgets('no customer or no work is not sent, and a job over several days says its last one', (tester) async {
    final api = _JApi(fixtures, _held, _jobs);
    await _form(tester, api);
    await _send(tester);
    expect(find.byKey(const Key('job-form-problem')), findsOneWidget);
    await _pickCustomer(tester);
    await _send(tester);
    expect(find.text('Say what the work is.'), findsOneWidget);
    await tester.enterText(find.byKey(const Key('job-form-what')), 'Patio');
    expect(api.proposed, isEmpty);
    await setDay(tester, 'job-form-date', '2026-11-20');   // a Friday
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('days-more')));
    await tester.pumpAndSettle();
    await _send(tester);
    expect(api.proposed.single['payload'], <String, Object?>{'partyId': 3, 'description': 'Patio', 'scheduledOn': '2026-11-20', 'endsOn': '2026-11-23'});
  });

  testWidgets("the engine's own reason is shown on a refusal and nothing is marked sent", (tester) async {
    final api = _JApi(fixtures, const EngineResponse(409, <String, Object?>{'status': 'error', 'message': 'There is already an open job like that for Mokoena (job 1). Nothing was added.'}), _jobs);
    await _form(tester, api);
    await _pickCustomer(tester);
    await tester.enterText(find.byKey(const Key('job-form-what')), 'Lounge floor');
    await _send(tester);
    expect(find.textContaining('already an open job'), findsOneWidget);
    expect(find.byKey(const Key('job-form-sent')), findsNothing);
  });

  test('approval lines read a job in words', () {
    HeldAction held(String type, Map<String, Object?> payload) => HeldAction(id: 1, type: type, payload: payload, transcript: '');
    expect(heldTitle('engine.job.create'), 'Make a job');
    expect(heldTitle('engine.job.schedule'), 'Schedule a job');
    expect(heldTitle('engine.job.assign'), 'Put someone on a job');
    expect(heldTitle('engine.job.cancel'), 'Cancel a job');
    expect(heldTitle('engine.job.complete'), 'Mark a job done');
    expect(heldTitle('engine.job.snag_raise'), 'Note a snag');
    expect(heldTitle('engine.job.snag_close'), 'Close a snag');
    expect(heldLines(held('engine.job.snag_raise', <String, Object?>{'jobId': 2, 'note': 'Scratch'})).map((l) => l.value).toList(), ['Job #2', 'Scratch']);
    expect(heldLines(held('engine.job.snag_close', <String, Object?>{'jobId': 2, 'snagId': 31})).map((l) => l.value).toList(), ['Job #2', 'Snag #31']);
    expect(heldTitle('engine.job.link'), 'Tie money to a job');
    expect(heldLines(held('engine.job.link', <String, Object?>{'jobId': 2, 'documentId': 9})).map((l) => l.value).toList(), ['Job #2', 'Document #9']);
    final made = heldLines(held('engine.job.create', <String, Object?>{'partyId': 3, 'description': 'Lounge floor', 'siteAddress': '12 Palm Rd', 'scheduledOn': '2026-11-20', 'assigneeId': 5}), names: <int, String>{3: 'Mokoena', 5: 'Sipho'});
    expect(made.map((l) => '${l.label}: ${l.value}').toList(), ['Customer: Mokoena', 'Work: Lounge floor', 'Site: 12 Palm Rd', 'On: 2026-11-20', 'Person: Sipho']);
    expect(heldLines(held('engine.job.schedule', <String, Object?>{'jobId': 2, 'scheduledOn': null})).map((l) => l.value).toList(), ['Job #2', 'No date (off the calendar)']);
    expect(heldLines(held('engine.job.assign', <String, Object?>{'jobId': 2, 'assigneeId': null})).map((l) => l.value).toList(), ['Job #2', 'Nobody (taken off)']);
    expect(heldLines(held('engine.job.cancel', <String, Object?>{'jobId': 2, 'reason': 'Changed her mind'})).map((l) => l.value).toList(), ['Job #2', 'Changed her mind']);
  });
}

class _AApi extends _JApi {
  _AApi(super.fixtures, super.answer, super.jobsAnswer);

  @override
  Future<EngineResponse> invoices() async => _ok(<String, Object?>{
        'invoices': [
          <String, Object?>{'id': 21, 'number': 5, 'partyName': 'Mokoena', 'issuedOn': '2026-11-05', 'grossMinor': 115000, 'outstandingMinor': 115000},
          <String, Object?>{'id': 22, 'number': 6, 'partyName': 'Dlamini', 'issuedOn': '2026-11-05', 'grossMinor': 5000, 'outstandingMinor': 5000},
        ],
        'owingMinor': 120000,
      });
}

Future<void> _pick(WidgetTester tester, int job, JobAction a) async {
  await tester.ensureVisible(find.byKey(Key('job-menu-$job')));
  await tester.pumpAndSettle();
  await tester.tap(find.byKey(Key('job-menu-$job')));
  await tester.pumpAndSettle();
  await tester.tap(find.byKey(Key('job-menu-$job-${a.name}')));
  await tester.pumpAndSettle();
}

void actionTests() {
  final fixtures = engineResponsesFrom(engineFixtureJson);

  testWidgets('mark done proposes job.complete', (tester) async {
    final api = _AApi(fixtures, _held, _jobs);
    await _room(tester, api);
    await _pick(tester, 1, JobAction.done);
    expect(api.proposed.last['capability'], 'job.complete');
    expect(api.proposed.last['payload'], <String, Object?>{'jobId': 1});
    expect(find.text('Sent. It is waiting under Approve.'), findsOneWidget);
  });

  testWidgets('work that is done with a snag open stands on its own, first, and cannot be marked done again', (tester) async {
    final api = _AApi(fixtures, _held, _ok(<String, Object?>{'jobs': [_job(2, 'Bedroom blinds', on: '2026-11-12', overdue: true), _job(1, 'Lounge floor', on: '2026-11-10', workDone: true, snags: [<String, Object?>{'id': 31, 'note': 'Scratch near the door', 'open': true}])], 'count': 2}));
    await _room(tester, api);
    expect(find.text('Work done, still to fix'), findsOneWidget);
    expect(tester.getTopLeft(find.byKey(const Key('job-row-1'))).dy, lessThan(tester.getTopLeft(find.byKey(const Key('job-row-2'))).dy));
    await tester.tap(find.byKey(const Key('job-menu-1')));
    await tester.pumpAndSettle();
    expect(find.byKey(const Key('job-menu-1-done')), findsNothing);
    expect(find.byKey(const Key('job-menu-1-closeSnag')), findsOneWidget);
  });

  testWidgets('note a snag sends the note and an empty one is not sent', (tester) async {
    final api = _AApi(fixtures, _held, _jobs);
    await _room(tester, api);
    await _pick(tester, 1, JobAction.snag);
    await tester.tap(find.byKey(const Key('next-go')));
    await tester.pumpAndSettle();
    expect(api.proposed, isEmpty);
    expect(find.text('Say what is wrong.'), findsOneWidget);
    await tester.enterText(find.byKey(const Key('snag-note')), 'Gap at the skirting');
    // something that is not on the list, in his own words: one more of it, and what is still in the box counts too
    await tester.enterText(find.byKey(const Key('snag-own')), 'Quarter round');
    await tester.testTextInput.receiveAction(TextInputAction.done);
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('more-need-0')));
    await tester.enterText(find.byKey(const Key('snag-own')), 'Wood filler');
    await tester.tap(find.byKey(const Key('next-go')));
    await tester.pumpAndSettle();
    expect(api.proposed.single['capability'], 'job.snag_raise');
    expect(api.proposed.single['payload'], <String, Object?>{'jobId': 1, 'note': 'Gap at the skirting', 'needs': <Object?>[<String, Object?>{'words': 'Quarter round', 'quantityMilli': 2000}, <String, Object?>{'words': 'Wood filler', 'quantityMilli': 1000}]});
  });

  testWidgets('close a snag lists the open ones and sends the chosen number', (tester) async {
    final api = _AApi(fixtures, _held, _jobs);
    await _room(tester, api);
    await _pick(tester, 1, JobAction.closeSnag);
    expect(find.text('Scratch near the door'), findsWidgets);
    expect(find.text('Fixed already'), findsNothing);
    await tester.tap(find.byKey(const Key('job-action-pick-31')));
    await tester.pumpAndSettle();
    expect(api.proposed.single['capability'], 'job.snag_close');
    expect(api.proposed.single['payload'], <String, Object?>{'jobId': 1, 'snagId': 31});
  });

  testWidgets('change the days: one or several of them, or none', (tester) async {
    final api = _AApi(fixtures, _held, _jobs);
    await _room(tester, api);
    Future<void> ok() async {
      await tester.tap(find.byKey(const Key('job-action-ok')));
      await tester.pumpAndSettle();
    }

    await _pick(tester, 1, JobAction.move);
    await setDay(tester, 'job-action-text', '2026-11-24');
    await ok();
    await _pick(tester, 1, JobAction.move);
    await setDay(tester, 'job-action-text', '2026-11-26');   // a Thursday
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('days-more')));
    await tester.pumpAndSettle();
    expect(find.byKey(const Key('days-weekends')), findsNothing);
    await tester.tap(find.byKey(const Key('days-more')));
    await tester.pumpAndSettle();
    expect(find.text('The last day is 30 Nov 2026'), findsOneWidget);
    await tester.tap(find.byKey(const Key('days-weekends')));
    await tester.pumpAndSettle();
    expect(find.text('The last day is 28 Nov 2026'), findsOneWidget);
    await ok();
    await _pick(tester, 1, JobAction.move);
    await setDay(tester, 'job-action-text', '');
    await ok();
    expect(api.proposed.map((p) => p['payload']).toList(), [<String, Object?>{'jobId': 1, 'scheduledOn': '2026-11-24', 'endsOn': null}, <String, Object?>{'jobId': 1, 'scheduledOn': '2026-11-26', 'endsOn': '2026-11-28', 'weekends': true}, <String, Object?>{'jobId': 1, 'scheduledOn': null}]);
  });

  testWidgets('cancel needs a reason', (tester) async {
    final api = _AApi(fixtures, _held, _jobs);
    await _room(tester, api);
    await _pick(tester, 2, JobAction.cancel);
    await tester.tap(find.byKey(const Key('job-action-ok')));
    await tester.pumpAndSettle();
    expect(api.proposed, isEmpty);
    await _pick(tester, 2, JobAction.cancel);
    await tester.enterText(find.byKey(const Key('job-action-text')), 'Changed her mind');
    await tester.tap(find.byKey(const Key('job-action-ok')));
    await tester.pumpAndSettle();
    expect(api.proposed.single['capability'], 'job.cancel');
    expect(api.proposed.single['payload'], <String, Object?>{'jobId': 2, 'reason': 'Changed her mind'});
  });

  testWidgets("tie offers only this customer's invoices and sends the chosen document", (tester) async {
    final api = _AApi(fixtures, _held, _jobs);
    await _room(tester, api);
    await _pick(tester, 1, JobAction.tie);
    expect(find.byKey(const Key('job-action-pick-21')), findsOneWidget);
    expect(find.byKey(const Key('job-action-pick-22')), findsNothing);
    await tester.tap(find.byKey(const Key('job-action-pick-21')));
    await tester.pumpAndSettle();
    expect(api.proposed.single['capability'], 'job.link');
    expect(api.proposed.single['payload'], <String, Object?>{'jobId': 1, 'documentId': 21});
  });

  testWidgets("the engine's refusal is shown", (tester) async {
    final api = _AApi(fixtures, const EngineResponse(409, <String, Object?>{'status': 'error', 'message': 'That job has an open snag.'}), _jobs);
    await _room(tester, api);
    await _pick(tester, 1, JobAction.done);
    expect(find.text('That job has an open snag.'), findsOneWidget);
  });

  testWidgets('the Done chip asks for done jobs, and a finished one can still get a snag, and nothing that is only for an open one', (tester) async {
    final api = _AApi(fixtures, _held, _jobs);
    await _room(tester, api);
    await tester.tap(find.byKey(const Key('jobs-show-done')));
    await tester.pump();
    await tester.pump();
    expect(api.asked.last, 'done');
    expect(jobActionsFor(parseJobList(200, <String, Object?>{'status': 'ok', 'result': <String, Object?>{'jobs': <Object?>[<String, Object?>{..._job(9, 'Hall'), 'status': 'done'}]}})!.single), <JobAction>[JobAction.snag, JobAction.tie]);
    expect(jobActionsFor(parseJobList(200, <String, Object?>{'status': 'ok', 'result': <String, Object?>{'jobs': <Object?>[<String, Object?>{..._job(9, 'Hall'), 'status': 'cancelled'}]}})!.single), isEmpty);
  });
}
