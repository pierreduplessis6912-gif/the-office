// The page after a customer's yes (lib/features/quoting/after_yes_page.dart). Pinned: it starts with the deposit the engine gives, another percentage or an amount is worked out by the engine before it can be asked for, and exactly that is what is sent for approval; then the red button leads on: send it, plan the job, the
// work is done, the balance; no deposit goes straight to the job; what somebody may not do is not offered.
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:the_office/core/ui/day_field.dart';
import 'package:the_office/data/after_yes.dart';
import 'package:the_office/data/approvable.dart';
import 'package:the_office/data/job_days.dart';
import 'package:the_office/engine/engine_api.dart';
import 'package:the_office/engine/engine_fixtures.dart';
import 'package:the_office/features/quoting/after_yes_page.dart';

EngineResponse _ok(Object? result) => EngineResponse(200, <String, Object?>{'status': 'ok', 'result': result});

class _Api extends FixtureEngineApi implements AfterYesApi, PendingOne {
  _Api({this.mayInvoice = true, this.mayJob = true}) : super(engineResponsesFrom(engineFixtureJson));
  final bool mayInvoice, mayJob;
  final List<Map<String, Object?>> proposed = <Map<String, Object?>>[], asked = <Map<String, Object?>>[];
  final List<Map<String, Object?>> drawn = <Map<String, Object?>>[];
  Map<String, Object?>? job, asked0;
  static const int gross = 1000000;

  int get _left => gross - drawn.fold(0, (t, i) => t + (i['grossMinor']! as int));

  @override
  Future<EngineResponse> quoteNext(int quotationId, {int? percent, int? amountMinor}) async {
    asked.add(<String, Object?>{'percent': percent, 'amountMinor': amountMinor});
    final p = amountMinor == null ? percent ?? 80 : null, d = amountMinor ?? gross * p! ~/ 100;
    return _ok(<String, Object?>{
      'quotation': <String, Object?>{'id': 14, 'number': 13, 'status': asked0 == null ? 'accepted' : 'open', 'customerId': 3, 'customer': 'Naidoo', 'what': 'Stick-down vinyl', 'grossMinor': gross},
      if (asked0 != null) 'asked': asked0,
      'percent': p,
      'deposit': drawn.isEmpty && d < gross ? <String, Object?>{'grossMinor': d, 'restMinor': gross - d} : null,
      'depositNot': d >= gross ? 'That is all of it or more, so it is not a deposit. Invoice the whole quotation instead.' : null,
      'leftMinor': _left,
      'invoices': drawn,
      'started': drawn.isNotEmpty,
      'job': job,
      'suggested': <String, Object?>{'description': 'Stick-down vinyl (quotation #13)', 'siteAddress': '12 Palm Road'},
      'people': <Object?>[<String, Object?>{'id': 9, 'name': 'Sipho'}],
      'may': <String, Object?>{'invoice': mayInvoice, 'job': mayJob, 'pay': mayInvoice},
    });
  }

  @override
  Future<EngineResponse> propose(String capability, Map<String, Object?> payload, String transcript) async {
    proposed.add(<String, Object?>{'capability': capability, 'payload': payload});
    return const EngineResponse(200, <String, Object?>{'status': 'held', 'actionId': 7, 'message': 'Waiting for approval.'});
  }

  @override
  Future<EngineResponse> pendingOne(int actionId) async => EngineResponse(200, <String, Object?>{
        'pending': <Object?>[
          <String, Object?>{'id': actionId, 'type': 'engine.x', 'payload': '{}', 'source_transcript': 'x', 'card': <String, Object?>{'title': 'A card', 'lines': <Object?>[<String, Object?>{'label': 'Total', 'value': 'R1.00'}]}},
        ],
      });

  @override
  Future<EngineResponse> confirm(int actionId) async {
    final did = proposed.last, p = (did['payload']! as Map).cast<String, Object?>();
    if (did['capability'] == 'quotation.accept') {
      asked0 = null;
    } else if (did['capability'] == 'quotation.invoice') {
      final amount = p['part'] == 'deposit' ? (p['amountMinor'] as int?) ?? gross * (p['percent']! as int) ~/ 100 : _left;
      drawn.add(<String, Object?>{'id': 60 + drawn.length, 'number': 55 + drawn.length, 'part': p['part'], 'percent': p['percent'], 'grossMinor': amount, 'outstandingMinor': amount, 'credited': false, 'sent': false, 'opened': false});
    } else if (did['capability'] == 'job.create') {
      job = <String, Object?>{'id': 4, 'description': p['description'], 'scheduledOn': p['scheduledOn'], 'endsOn': p['endsOn'], 'who': p['assigneeId'] == 9 ? 'Sipho' : null, 'done': false};
    } else if (did['capability'] == 'job.schedule') {
      job = <String, Object?>{...job!, 'scheduledOn': p['scheduledOn'], 'endsOn': p['endsOn']};
    } else if (did['capability'] == 'payment.record') {
      drawn.firstWhere((i) => i['outstandingMinor'] != 0)['outstandingMinor'] = 0;
    } else {
      job = <String, Object?>{...job!, 'done': true};
    }
    return const EngineResponse(200, <String, Object?>{'status': 'confirmed', 'outcome': <String, Object?>{'documentId': 60}});
  }

  @override
  Future<EngineResponse> read(String path) async {
    if (path.startsWith('/engine/jobs?id=4')) return _ok(<String, Object?>{'jobs': <Object?>[<String, Object?>{'id': 4, 'partyId': 3, 'partyName': 'Naidoo', 'status': 'open', 'documents': <Object?>[<String, Object?>{'id': 14, 'kind': 'quotation', 'number': 13}], ...job!}]});
    if (!path.startsWith('/engine/export/share')) return super.read(path);
    if (!path.contains('look=1')) drawn.last['sent'] = true;
    return _ok(<String, Object?>{if (!path.contains('look=1')) 'url': 'https://x.example/d/invoice-55-abc', 'title': 'Invoice #55', 'to': 'Naidoo', 'businessName': 'X', 'expiresInSeconds': 5184000});
  }
}

String _day(int n) => todayIso(DateTime.now().add(Duration(days: n)));

Future<void> _open(WidgetTester t, _Api api) async {
  t.view.physicalSize = const Size(400, 860);
  t.view.devicePixelRatio = 1;
  addTearDown(t.view.reset);
  t.binding.defaultBinaryMessenger.setMockMethodCallHandler(SystemChannels.platform, (c) async => null);
  addTearDown(() => t.binding.defaultBinaryMessenger.setMockMethodCallHandler(SystemChannels.platform, null));
  await t.pumpWidget(MaterialApp(home: AfterYesPage(api: api, quotationId: 13)));
  await t.pumpAndSettle();
}

Future<void> _tap(WidgetTester t, String key) async {
  await t.ensureVisible(find.byKey(Key(key)));
  await t.pumpAndSettle();
  await t.tap(find.byKey(Key(key)));
  await t.pump(const Duration(milliseconds: 400));
  await t.pumpAndSettle();
}

/// Opens a step it is not at.
Future<void> _unfold(WidgetTester t, String step) => _tap(t, 'step-$step');

String _words(WidgetTester t, String key) => t.widget<Text>(find.byKey(Key(key))).data!;

void main() {
  testWidgets('from the yes to the last invoice, one red button after the other', (t) async {
    final api = _Api();
    await _open(t, api);
    expect(_words(t, 'yes-title'), 'Naidoo');
    expect((_words(t, 'yes-in'), _words(t, 'yes-to-come')), ('Nothing in yet', 'R10,000.00 to come'));
    expect(_words(t, 'step-ask'), 'Ask for the deposit?');
    expect(find.byKey(const Key('step-now')), findsOneWidget, reason: 'one thing is asked at a time');
    expect(_words(t, 'yes-comes-to'), 'R8,000.00 now, R2,000.00 when the work is done');
    expect(_words(t, 'yes-next'), 'Ask for the deposit');
    await _tap(t, 'yes-less');
    expect(api.asked.last['percent'], 75);
    expect(_words(t, 'yes-comes-to'), 'R7,500.00 now, R2,500.00 when the work is done');
    await t.enterText(find.byKey(const Key('yes-percent')), '62');
    await t.pump(const Duration(milliseconds: 50));
    expect(_words(t, 'yes-comes-to'), 'Working it out…', reason: 'an old figure never stands beside a new percentage');
    expect(t.widget<FilledButton>(find.byKey(const Key('yes-go'))).onPressed, isNull);
    await t.pump(const Duration(milliseconds: 400));
    await t.pumpAndSettle();
    await _tap(t, 'yes-go');
    expect(api.proposed.single, <String, Object?>{'capability': 'quotation.invoice', 'payload': <String, Object?>{'quotationId': 14, 'part': 'deposit', 'percent': 62}});
    expect(api.drawn, isEmpty, reason: 'nothing before the approval');
    await _tap(t, 'here-approve');

    expect(_words(t, 'yes-next'), 'Send it to Naidoo');
    expect(_words(t, 'yes-invoice-deposit'), 'Not paid yet, not sent yet');
    await _tap(t, 'yes-go');
    await _tap(t, 'share-copy');
    await _unfold(t, 'deposit');
    expect(_words(t, 'yes-invoice-deposit'), 'Not paid yet, sent');

    expect(_words(t, 'yes-next'), 'Plan the job');
    await _tap(t, 'yes-who-9');
    expect(find.byKey(const Key('days-count')), findsNothing, reason: 'how long is only asked once there is a first day');
    await _tap(t, 'yes-go');
    expect(api.proposed.last, <String, Object?>{'capability': 'job.create', 'payload': <String, Object?>{'partyId': 3, 'description': 'Stick-down vinyl (quotation #13)', 'quotationId': 14, 'siteAddress': '12 Palm Road', 'assigneeId': 9}});
    await _tap(t, 'here-approve');
    expect(_words(t, 'step-note-job'), 'No day yet, Sipho');
    await _unfold(t, 'job');
    expect(_words(t, 'yes-job'), 'No day yet, Sipho');

    expect(_words(t, 'yes-next'), 'They paid the deposit', reason: 'the page says how to go on when the money comes in');
    expect(find.byKey(const Key('yes-work-done')), findsOneWidget, reason: 'the work may be done before they pay');
    await _tap(t, 'yes-go');
    final pay = api.proposed.last['payload']! as Map<String, Object?>;
    expect(api.proposed.last['capability'], 'payment.record');
    expect(<Object?>[pay['partyId'], pay['amountMinor'], pay['allocations']], <Object?>[3, 620000, <Object?>[<String, Object?>{'documentId': 60, 'amountMinor': 620000}]]);
    await _tap(t, 'here-approve');
    expect(_words(t, 'yes-invoice-deposit'), 'Paid');
    await t.drag(find.byType(ListView).first, const Offset(0, 3000));
    await t.pumpAndSettle();
    expect((_words(t, 'yes-in'), _words(t, 'yes-to-come')), ('R6,200.00 in', 'R3,800.00 to come'));
    // the job itself leads on: it asks for its days, over several of them, then it can be opened, and on its last day the work is done
    expect(_words(t, 'yes-next'), 'Choose the days');
    await _tap(t, 'yes-go');
    final from = _day(3);
    t.widget<DayField>(find.byKey(const Key('job-action-text'))).controller.text = from;
    await t.pumpAndSettle();
    await _tap(t, 'days-more');
    await _tap(t, 'days-more');
    expect(_words(t, 'days-count'), '3 days');
    await _tap(t, 'job-action-ok');
    expect(api.proposed.last, <String, Object?>{'capability': 'job.schedule', 'payload': <String, Object?>{'jobId': 4, 'scheduledOn': from, 'endsOn': jobEnd(from, 3, false)}});
    await _tap(t, 'here-approve');
    expect(_words(t, 'yes-job'), '${jobDaysWords(from, jobEnd(from, 3, false))}, Sipho');
    expect(_words(t, 'yes-job-where'), 'In Jobs and on the calendar.');
    expect(_words(t, 'yes-next'), 'Open the job');
    await _tap(t, 'yes-go');
    expect(find.byKey(const Key('job-title')), findsOneWidget);
    expect(find.byKey(const Key('job-next')), findsNothing, reason: 'back is the way to the material and the money');
    api.job = <String, Object?>{...api.job!, 'scheduledOn': _day(-2), 'endsOn': _day(0)};
    await t.pageBack();
    await t.pumpAndSettle();
    expect(_words(t, 'yes-next'), 'The work is done');
    await _tap(t, 'yes-go');
    expect(api.proposed.last, <String, Object?>{'capability': 'job.complete', 'payload': <String, Object?>{'jobId': 4}});
    await _tap(t, 'here-approve');
    expect(_words(t, 'yes-next'), 'Invoice the balance');
    await _tap(t, 'yes-go');
    expect(api.proposed.last, <String, Object?>{'capability': 'quotation.invoice', 'payload': <String, Object?>{'quotationId': 14, 'part': 'balance'}});
    await _tap(t, 'here-approve');
    expect(_words(t, 'yes-next'), 'Send it to Naidoo');
    await _tap(t, 'yes-go');
    await _tap(t, 'share-copy');
    expect(_words(t, 'yes-next'), 'They paid it');
    await _tap(t, 'yes-go');
    await _tap(t, 'here-approve');
    expect(_words(t, 'yes-next'), 'Back to your quotes');
    await t.drag(find.byType(ListView).first, const Offset(0, 3000));
    await t.pumpAndSettle();
    expect((_words(t, 'yes-in'), _words(t, 'yes-to-come')), ('R10,000.00 in', 'All of it'));
  });

  testWidgets('they said on their page that it is paid: the bank is looked at, and that very payment is confirmed', (t) async {
    final api = _Api()..drawn.add(<String, Object?>{'id': 60, 'number': 55, 'part': 'deposit', 'percent': 80, 'grossMinor': 800000, 'outstandingMinor': 800000, 'credited': false, 'sent': true, 'opened': true, 'said': <String, Object?>{'actionId': 44, 'on': '2026-12-28', 'proof': true}});
    api.proposed.add(<String, Object?>{'capability': 'payment.record', 'payload': <String, Object?>{}});   // what their page asked for
    await _open(t, api);
    expect(_words(t, 'yes-said-deposit'), 'They say they paid, and sent a proof');
    expect(_words(t, 'yes-next'), 'Is the money in?');
    await _tap(t, 'yes-go');
    expect(api.proposed, hasLength(1), reason: 'no second payment is asked for');
    await _tap(t, 'here-approve');
    await _unfold(t, 'deposit');
    expect(_words(t, 'yes-invoice-deposit'), 'Paid');
    expect(_words(t, 'yes-next'), 'Plan the job');
  });

  testWidgets('an amount instead of a percentage, and what is not a deposit says why', (t) async {
    final api = _Api();
    await _open(t, api);
    await _tap(t, 'yes-kind');
    await t.enterText(find.byKey(const Key('yes-amount')), '3 500');
    await t.pump(const Duration(milliseconds: 400));
    await t.pumpAndSettle();
    expect(api.asked.last, <String, Object?>{'percent': null, 'amountMinor': 350000});
    await _tap(t, 'yes-go');
    expect((api.proposed.single['payload']! as Map)['amountMinor'], 350000);
    expect((api.proposed.single['payload']! as Map).containsKey('percent'), isFalse);
    await _tap(t, 'here-later');
    await t.enterText(find.byKey(const Key('yes-amount')), '20000');
    await t.pump(const Duration(milliseconds: 400));
    await t.pumpAndSettle();
    expect(_words(t, 'yes-why'), contains('all of it or more'));
    expect(t.widget<FilledButton>(find.byKey(const Key('yes-go'))).onPressed, isNull);
  });

  testWidgets('no deposit goes on to the job, and all of it is invoiced when the work is done', (t) async {
    final api = _Api();
    await _open(t, api);
    await _tap(t, 'yes-none');
    expect(_words(t, 'yes-next'), 'Plan the job');
    await _tap(t, 'yes-go');
    await _tap(t, 'here-approve');
    expect(_words(t, 'yes-next'), 'Choose the days');
    await _tap(t, 'yes-work-done');
    await _tap(t, 'here-approve');
    expect(_words(t, 'yes-next'), 'Invoice all of it');
    await _tap(t, 'yes-go');
    expect((api.proposed.last['payload']! as Map)['part'], 'full');
  });

  testWidgets('planned with no deposit, and opened again: no deposit is asked for after all, and the work comes first on its last day', (t) async {
    final api = _Api()..job = <String, Object?>{'id': 4, 'description': 'Vinyl', 'scheduledOn': _day(-1), 'endsOn': _day(0), 'who': null, 'done': false};
    await _open(t, api);
    expect(_words(t, 'yes-next'), 'The work is done');
  });

  testWidgets('before the yes it asks for the yes, and sends the quote again', (t) async {
    final api = _Api()..asked0 = <String, Object?>{'on': '2026-12-20', 'sent': true, 'opened': true, 'saidYes': false, 'options': 1, 'over': false, 'mayAccept': true};
    await _open(t, api);
    expect(_words(t, 'step-ask'), 'Have they said yes?');
    expect(_words(t, 'step-why'), contains('They opened the quote'));
    expect(find.byKey(const Key('yes-nudge')), findsOneWidget);
    expect(find.byKey(const Key('yes-percent')), findsNothing, reason: 'no money before the yes');
    expect(_words(t, 'yes-next'), 'They said yes');
    await _tap(t, 'yes-go');
    expect(api.proposed.single, <String, Object?>{'capability': 'quotation.accept', 'payload': <String, Object?>{'quotationId': 14}});
    await _tap(t, 'here-approve');
    expect(_words(t, 'yes-next'), 'Ask for the deposit');
  });

  testWidgets('with two options the quote is opened to say which one', (t) async {
    await _open(t, _Api()..asked0 = <String, Object?>{'on': '2026-12-20', 'sent': false, 'opened': false, 'saidYes': false, 'options': 2, 'over': false, 'mayAccept': true});
    expect(_words(t, 'yes-next'), 'Open the quote');
    expect(_words(t, 'step-why'), contains('two options'));
  });

  testWidgets('somebody who may only plan is not asked for money', (t) async {
    await _open(t, _Api(mayInvoice: false));
    expect(find.byKey(const Key('yes-percent')), findsNothing);
    expect(_words(t, 'yes-next'), 'Plan the job');
  });

  test('an answer that cannot be read is nothing, never a guess', () {
    expect(parseAfterYes(404, <String, Object?>{'message': 'x'}), isNull);
    expect(parseAfterYes(200, <String, Object?>{'result': <String, Object?>{'quotation': <String, Object?>{'id': 1}}}), isNull);
  });
}
