// The door from a calendar entry to its record (lib/features/records/record_door.dart): a document or a customer opens the engine's record page, a job is asked for by its number (open first, then finished) and opens its job page, and a kind with no page gives null. Recorded client, no network.
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:the_office/core/office_theme.dart';
import 'package:the_office/engine/engine_api.dart';
import 'package:the_office/engine/engine_fixtures.dart';
import 'package:the_office/engine/job_page.dart';
import 'package:the_office/engine/record_page.dart';
import 'package:the_office/features/records/record_door.dart';

EngineResponse _jobs(List<Map<String, Object?>> rows) => EngineResponse(200, <String, Object?>{'status': 'ok', 'result': <String, Object?>{'jobs': rows}});

class _Api extends FixtureEngineApi {
  _Api(this.open, this.done) : super(<String, EngineResponse>{});
  final EngineResponse open, done;
  final List<String?> asked = <String?>[];

  @override
  Future<EngineResponse> read(String path) async {
    asked.add(path);
    return path == '/engine/jobs?id=7&status=any' ? open : done;
  }
}

Map<String, Object?> _job(int id, String what) => <String, Object?>{'id': id, 'partyId': 3, 'partyName': 'Mokoena', 'description': what, 'status': 'open'};

Future<void> _show(WidgetTester t, Widget w) async {
  await t.pumpWidget(MaterialApp(theme: officeTheme(), home: w));
  await t.pump();
  await t.pump(const Duration(milliseconds: 900));
}

void main() {
  test('a document and a customer have record pages, a job has a door, anything else has none', () {
    final door = recordDoorFor(_Api(_jobs([]), _jobs([])));
    expect(door('document', 14), isA<RecordPage>());
    expect(door('party', 3), isA<RecordPage>());
    expect(door('job', 7), isA<JobDoor>());
    expect(door('case', 1), isNull);
    expect(door('installer', 1), isNull);
    expect(door('document', 0), isNull);
  });

  testWidgets('a job that is open is found and shown', (t) async {
    final api = _Api(_jobs([_job(7, 'Bathroom refit'), _job(8, 'Gate')]), _jobs([]));
    await _show(t, JobDoor(api: api, id: 7));
    expect(find.byType(JobPage), findsOneWidget);
    expect(find.text('Bathroom refit'), findsWidgets);
    expect(api.asked.first, '/engine/jobs?id=7&status=any');
    expect(api.asked.where((a) => a!.startsWith('/engine/jobs')).length, 1, reason: 'asked once; the rest is who it is for');
    expect(find.byKey(const Key('job-page-menu')), findsOneWidget);
  });

  testWidgets('a job that is finished opens the same way, and offers nothing that is only for an open one', (t) async {
    final api = _Api(_jobs([<String, Object?>{..._job(7, 'Bathroom refit'), 'status': 'done'}]), _jobs([]));
    await _show(t, JobDoor(api: api, id: 7));
    expect(find.byType(JobPage), findsOneWidget);
    await t.tap(find.byKey(const Key('job-page-menu')));
    await t.pumpAndSettle();
    expect(find.text('Note a snag'), findsOneWidget);   // a customer finds a loose strip long after
    expect(find.text('Mark done'), findsNothing);
    expect(find.text('Cancel the job'), findsNothing);
  });

  testWidgets('a job that cannot be found says so plainly', (t) async {
    await _show(t, JobDoor(api: _Api(_jobs([]), _jobs([])), id: 7));
    expect(find.byType(JobPage), findsNothing);
    expect(find.text('I could not find that job just now.'), findsOneWidget);
  });
}
