// The first page of Jobs (lib/features/jobs/jobs_now_list.dart). Pinned: it begins where something is asked, says how many, one question on each card, and that question asks for exactly one thing; what cannot be read is said.
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:the_office/core/office_theme.dart';
import 'package:the_office/core/ui/rooms_page.dart';
import 'package:the_office/data/approvable.dart';
import 'package:the_office/data/jobs_now.dart';
import 'package:the_office/engine/engine_api.dart';
import 'package:the_office/engine/engine_fixtures.dart';
import 'package:the_office/features/jobs/jobs_now_list.dart';

Map<String, Object?> _job(int id, String customer, String badge, String act, {bool care = true}) => <String, Object?>{'jobId': id, 'customer': customer, 'what': 'Floor', 'who': 'Sipho', 'badge': badge, 'act': act, 'care': care};

class _Api extends FixtureEngineApi implements JobsNowApi, PendingOne {
  _Api({this.ok = true, this.ask = true}) : super(engineResponsesFrom(engineFixtureJson));
  final bool ok;
  bool ask;
  final List<Map<String, Object?>> proposed = <Map<String, Object?>>[];

  @override
  Future<EngineResponse> jobsNow() async => !ok
      ? const EngineResponse(500, <String, Object?>{})
      : EngineResponse(200, <String, Object?>{'status': 'ok', 'result': <String, Object?>{
          'ask': <Object?>[if (ask) _job(4, 'Koos', '1 day over', 'finished')],
          'late': <Object?>[_job(5, 'Nkosi', '37 days late', 'day')],
          'today': <Object?>[_job(6, 'Mrs Naidoo', 'Today', 'open', care: false)],
          'counts': <String, Object?>{'ask': ask ? 1 : 0, 'late': 1, 'today': 1, 'week': 3, 'open': 9},
        }});

  @override
  Future<EngineResponse> propose(String capability, Map<String, Object?> payload, String transcript) async {
    proposed.add(<String, Object?>{'capability': capability, 'payload': payload});
    return const EngineResponse(200, <String, Object?>{'status': 'held', 'actionId': 7, 'message': 'Waiting for approval.'});
  }

  @override
  Future<EngineResponse> pendingOne(int actionId) async => const EngineResponse(200, <String, Object?>{
        'pending': <Object?>[<String, Object?>{'id': 7, 'type': 'engine.x', 'payload': '{}', 'source_transcript': 'x', 'card': <String, Object?>{'title': 'A card', 'lines': <Object?>[<String, Object?>{'label': 'Job', 'value': 'Floor'}]}}],
      });

  @override
  Future<EngineResponse> confirm(int actionId) async {
    ask = false;
    return const EngineResponse(200, <String, Object?>{'status': 'confirmed', 'outcome': <String, Object?>{'jobId': 4}});
  }
}

void main() {
  Future<void> open(WidgetTester t, _Api api) async {
    await t.pumpWidget(MaterialApp(theme: officeTheme(), home: Scaffold(body: JobsNowList(api: api))));
    await t.pumpAndSettle();
  }

  String title(WidgetTester t) => t.widget<Text>(find.byKey(const Key('jobs-now-title'))).data!;

  testWidgets('it begins with what is asked, and a yes takes it off', (t) async {
    final api = _Api();
    await open(t, api);
    expect(title(t), 'One job needs an answer');
    expect(find.text('Koos'), findsOneWidget);
    expect(find.text('Nkosi'), findsNothing);
    await t.tap(find.byKey(const Key('job-now-do-4')));
    await t.pumpAndSettle();
    expect(api.proposed.single, <String, Object?>{'capability': 'job.complete', 'payload': <String, Object?>{'jobId': 4}});
    await t.tap(find.byKey(const Key('here-approve')));
    await t.pumpAndSettle();
    expect(find.text('Koos'), findsNothing);
    expect(title(t), 'One job today', reason: 'nothing is asked any more');
    await t.tap(find.byKey(const Key('jobs-now-1')));
    await t.pumpAndSettle();
    expect((title(t), find.text('New day').evaluate().length), ('One job is late', 1));
  });

  testWidgets('what cannot be read is said, never shown as no jobs', (t) async {
    await open(t, _Api(ok: false));
    expect(find.textContaining('could not be read'), findsOneWidget);
    expect(find.text('Nothing to answer'), findsNothing);
  });

  testWidgets('a room is a tile with how much waits in it; the rest is a row', (t) async {
    var opened = '';
    await t.pumpWidget(MaterialApp(theme: officeTheme(), home: RoomsPage(rooms: [RoomEntry('Jobs', () => opened = 'jobs', icon: Icons.handyman_outlined, note: '2 today', waits: 3), RoomEntry('Settings', () => opened = 'settings')])));
    await t.pumpAndSettle();
    expect(find.text('3'), findsOneWidget);
    await t.tap(find.text('2 today'));
    expect(opened, 'jobs');
    await t.tap(find.text('Settings'));
    expect(opened, 'settings');
  });
}
