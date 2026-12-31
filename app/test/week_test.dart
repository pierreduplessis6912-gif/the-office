// The week, who is where (lib/features/jobs/week_page.dart). Pinned: a job slides under the finger to another day and another person, and exactly that is asked for; somebody who is off, another customer and rain on work outside are said at once; a past day cannot be planned; a job with no day is put on the first open one.
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:the_office/core/office_theme.dart';
import 'package:the_office/data/approvable.dart';
import 'package:the_office/data/jobs_week.dart';
import 'package:the_office/engine/engine_api.dart';
import 'package:the_office/engine/engine_fixtures.dart';
import 'package:the_office/features/jobs/week_page.dart';

const List<String> _d = <String>['2027-03-08', '2027-03-09', '2027-03-10', '2027-03-11', '2027-03-12', '2027-03-13', '2027-03-14'];
Map<String, Object?> _job(int id, String who, int? person, List<String> days, {bool outside = false}) => <String, Object?>{'id': id, 'customer': who, 'what': outside ? 'Pine deck' : 'Vinyl', 'assigneeId': person, 'from': days.firstOrNull, 'to': days.lastOrNull, 'days': days, 'weekends': false, 'outside': outside};

class _Api extends FixtureEngineApi implements PendingOne {
  _Api() : super(engineResponsesFrom(engineFixtureJson));
  final List<Map<String, Object?>> proposed = <Map<String, Object?>>[];

  @override
  Future<EngineResponse> read(String path) async {
    if (!path.startsWith('/engine/jobs/week')) return super.read(path);
    return EngineResponse(200, <String, Object?>{'status': 'ok', 'result': <String, Object?>{
      'from': _d.first, 'today': _d[1],
      'days': <Object?>[for (final (i, d) in _d.indexed) <String, Object?>{'on': d, 'maxC': 25, 'workMm': i == 2 ? 14 : 0, 'sky': i == 2 ? 'rain' : 'sun'}],
      'people': <Object?>[<String, Object?>{'id': 1, 'name': 'Sipho', 'off': <String>[]}, <String, Object?>{'id': 2, 'name': 'Themba', 'off': <String>[_d[4]]}],
      'jobs': <Object?>[_job(10, 'Ward', 1, <String>[_d[1]], outside: true), _job(11, 'James', 2, <String>[_d[1], _d[2]])],
      'noDay': <Object?>[_job(12, 'Adams', null, <String>[])],
      'more': 0,
    }});
  }

  @override
  Future<EngineResponse> propose(String capability, Map<String, Object?> payload, String transcript) async {
    proposed.add(<String, Object?>{'capability': capability, 'payload': payload});
    return const EngineResponse(200, <String, Object?>{'status': 'held', 'actionId': 7, 'message': 'Waiting for approval.'});
  }

  @override
  Future<EngineResponse> pendingOne(int actionId) async => const EngineResponse(200, <String, Object?>{
        'pending': <Object?>[<String, Object?>{'id': 7, 'type': 'engine.x', 'payload': '{}', 'source_transcript': 'x', 'card': <String, Object?>{'title': 'A card', 'lines': <Object?>[<String, Object?>{'label': 'Job', 'value': 'Deck'}]}}],
      });
}

void main() {
  Future<_Api> open(WidgetTester t) async {
    final api = _Api();
    t.view.physicalSize = const Size(390, 1000);
    t.view.devicePixelRatio = 1;
    addTearDown(t.view.reset);
    await t.pumpWidget(MaterialApp(theme: officeTheme(), home: Scaffold(body: WeekList(api: api))));
    await t.pumpAndSettle();
    return api;
  }

  String says(WidgetTester t, [String key = 'week-says']) => t.widget<Text>(find.byKey(Key(key))).data!;
  Finder block(int id) => find.byKey(ValueKey<String>('week-job-$id'));
  Future<void> slide(WidgetTester t, int id, Offset by) async {
    final g = await t.startGesture(t.getCenter(block(id)));
    for (var i = 1; i <= 10; i++) {
      await g.moveBy(by / 10);
      await t.pump(const Duration(milliseconds: 16));
    }
    await g.up();
    await t.pumpAndSettle();
  }

  testWidgets('slid under the finger: rain, off, another customer, and an open spot, which is what is asked for', (t) async {
    final api = await open(t);
    const day = 70.0;
    await slide(t, 10, const Offset(day, 0));
    expect(says(t), contains('Rain is expected: 14 mm'));
    await slide(t, 10, const Offset(day, 0));
    expect(says(t), 'Thursday with Sipho.');
    expect(says(t, 'week-why'), contains('Dry, and Sipho is free.'));
    final down = t.getCenter(block(11)).dy - t.getCenter(block(10)).dy;
    await slide(t, 10, Offset(day, down));
    expect(says(t), 'Themba is off then.');
    await slide(t, 10, const Offset(-day, 0));
    expect(says(t), 'Thursday with Themba.');
    expect(api.proposed, isEmpty, reason: 'sliding asks for nothing');
    await t.ensureVisible(find.byKey(const Key('week-plan')));
    await t.tap(find.byKey(const Key('week-plan')));
    await t.pumpAndSettle();
    expect(api.proposed.single, <String, Object?>{'capability': 'job.schedule', 'payload': <String, Object?>{'jobId': 10, 'scheduledOn': _d[3], 'assigneeId': 2}});
  });

  testWidgets('without sliding: tapped, moved with the buttons, and never into the past', (t) async {
    await open(t);
    await t.tap(block(10));
    await t.pumpAndSettle();
    expect(t.widget<FilledButton>(find.byKey(const Key('week-plan'))).onPressed, isNull, reason: 'nothing has moved');
    await t.tap(find.byKey(const Key('week-earlier')));
    await t.pumpAndSettle();
    expect(says(t), 'That day is past.');
    expect(t.widget<FilledButton>(find.byKey(const Key('week-plan'))).onPressed, isNull);
    await t.tap(find.byKey(const Key('week-best')));
    await t.pumpAndSettle();
    expect(says(t), 'Tuesday with Sipho.', reason: 'where it was is still the best');
  });

  testWidgets('a job with no day goes on the first open one', (t) async {
    await open(t);
    await t.tap(find.byKey(const Key('week-noday-12')));
    await t.pumpAndSettle();
    expect(says(t), 'Wednesday with Sipho.');
  });

  test('days of a job step over the weekend unless it works weekends', () {
    expect(daysFrom('2027-03-12', 2, false), <String>['2027-03-12', '2027-03-15']);
    expect(daysFrom('2027-03-12', 2, true), <String>['2027-03-12', '2027-03-13']);
  });
}
