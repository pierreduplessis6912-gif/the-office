// The pack rooms (lib/engine/pack_rooms.dart): the inbox, leads, service cases, vehicles and tools, and who is off. Each shows what the engine worked out, in the engine's order and words, says plainly when it is empty or cannot be read,
// marks what needs a person (a message nobody has matched, a case with nobody on it, a service overdue, a clash), and only reads. Recorded client, no network.
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:the_office/engine/engine_api.dart';
import 'package:the_office/engine/pack_rooms.dart';
import 'package:the_office/engine/voice_player.dart';

class _FakePlayer implements VoicePlayer {
  final List<List<int>> played = <List<int>>[];
  bool stopped = false, disposed = false, canPlay = true;
  @override
  Future<bool> play(List<int> bytes, {String mimeType = 'audio/mp4'}) async {
    played.add(bytes);
    return canPlay;
  }

  @override
  Future<void> stop() async => stopped = true;
  @override
  Future<void> dispose() async => disposed = true;
}

class _PApi extends FixtureEngineApi {
  final EngineResponse answer;
  final List<String> asked = <String>[];
  _PApi(this.answer) : super(<String, EngineResponse>{});

  EngineResponse? overview;
  final List<List<int>> matched = <List<int>>[];
  EngineResponse matchAnswer = const EngineResponse(200, <String, Object?>{'status': 'ok'});

  List<Map<String, Object?>> customers = <Map<String, Object?>>[];
  List<int>? fileBytes;
  final List<int> fileAsked = <int>[];
  final List<int?> attachmentAsked = <int?>[];

  @override
  Future<List<int>?> messageFile(int messageId, {int? file}) async {
    fileAsked.add(messageId);
    attachmentAsked.add(file);
    return fileBytes;
  }

  @override
  Future<EngineResponse> parties({String? role}) async => EngineResponse(200, <String, Object?>{'status': 'ok', 'result': <String, Object?>{'parties': customers}});

  @override
  Future<EngineResponse> matchMessage({required int messageId, required int partyId}) async {
    matched.add(<int>[messageId, partyId]);
    return matchAnswer;
  }

  @override
  Future<EngineResponse> read(String path) async {
    asked.add(path);
    if (path.startsWith('/engine/overview') && overview != null) return overview!;
    return answer;
  }
}

EngineResponse _ok(Map<String, Object?> result) => EngineResponse(200, <String, Object?>{'status': 'ok', 'result': result});

Future<_PApi> _show(WidgetTester tester, EngineResponse answer, Widget Function(EngineApi) room) async {
  final api = _PApi(answer);
  await tester.pumpWidget(MaterialApp(home: Scaffold(body: room(api))));
  await tester.pumpAndSettle();
  return api;
}

void main() {
  testWidgets('inbox: only a photo with a kept file offers to show it, and a file that is not there says so', (tester) async {
    final api = await _show(
      tester,
      _ok(<String, Object?>{
        'messages': [
          <String, Object?>{'id': 5, 'channel': 'photo', 'direction': 'in', 'fromName': 'Thandi', 'body': 'A photo of the gate', 'captureId': 12, 'match': <String, Object?>{'partyId': 3}},
          <String, Object?>{'id': 6, 'channel': 'email', 'direction': 'in', 'fromName': 'Sam', 'body': 'Hello', 'captureId': null, 'match': <String, Object?>{'partyId': 3}},
        ],
        'unmatchedCount': 0,
      }),
      (a) => InboxRoom(api: a),
    );
    expect(find.byKey(const Key('inbox-menu-0')), findsOneWidget);
    expect(find.byKey(const Key('inbox-menu-1')), findsNothing);
    await tester.tap(find.byKey(const Key('inbox-menu-0')));
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('inbox-action-0-0')));
    await tester.pumpAndSettle();
    expect(api.fileAsked, <int>[5]);
    expect(find.byKey(const Key('message-file-missing')), findsOneWidget);
  });

  testWidgets('inbox: a kept voice note is played from the engine\'s file, stopped, and a phone that cannot play says so', (tester) async {
    final fake = _FakePlayer();
    voicePlayerFactory = () => fake;
    addTearDown(() => voicePlayerFactory = () => const NoVoicePlayer());
    final api = await _show(
      tester,
      _ok(<String, Object?>{
        'messages': [
          <String, Object?>{'id': 8, 'channel': 'voice', 'direction': 'in', 'fromName': 'Thandi', 'body': 'Gate is 2m wide', 'captureId': 14, 'match': <String, Object?>{'partyId': 3}},
        ],
        'unmatchedCount': 0,
      }),
      (a) => InboxRoom(api: a),
    );
    api.fileBytes = <int>[1, 2, 3];
    await tester.tap(find.byKey(const Key('inbox-menu-0')));
    await tester.pumpAndSettle();
    expect(find.text('Play the voice note'), findsOneWidget);
    await tester.tap(find.byKey(const Key('inbox-action-0-0')));
    await tester.pumpAndSettle();
    expect(api.fileAsked, <int>[8]);
    await tester.tap(find.byKey(const Key('message-voice-toggle')));
    await tester.pumpAndSettle();
    expect(fake.played, <List<int>>[<int>[1, 2, 3]]);
    await tester.tap(find.byKey(const Key('message-voice-toggle')));
    await tester.pumpAndSettle();
    expect(fake.stopped, isTrue);
    fake.canPlay = false;
    await tester.tap(find.byKey(const Key('message-voice-toggle')));
    await tester.pumpAndSettle();
    expect(find.byKey(const Key('message-voice-problem')), findsOneWidget);
  });

  testWidgets('inbox: an email\'s kept attachments are listed; an image opens, another kind says what it is', (tester) async {
    final api = await _show(
      tester,
      _ok(<String, Object?>{
        'messages': [
          <String, Object?>{'id': 9, 'channel': 'email', 'direction': 'in', 'fromName': 'Supplier', 'body': 'Quote attached.', 'files': [<String, Object?>{'name': 'site.jpg', 'mime': 'image/jpeg', 'size': 2500}, <String, Object?>{'name': 'quote.docx', 'mime': 'application/msword', 'size': 120400}], 'match': <String, Object?>{'partyId': 3}},
        ],
        'unmatchedCount': 0,
      }),
      (a) => InboxRoom(api: a),
    );
    api.fileBytes = <int>[1, 2, 3];
    await tester.tap(find.byKey(const Key('inbox-menu-0')));
    await tester.pumpAndSettle();
    expect(find.text('See site.jpg'), findsOneWidget);
    expect(find.text('quote.docx (121 KB)'), findsOneWidget);
    await tester.tap(find.byKey(const Key('inbox-action-0-0')));
    await tester.pumpAndSettle();
    expect(api.fileAsked, <int>[9]);
    expect(api.attachmentAsked, <int?>[0]);
    Navigator.of(tester.element(find.byType(Scaffold).last)).pop();
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('inbox-menu-0')));
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('inbox-action-0-1')));
    await tester.pumpAndSettle();
    expect(find.byKey(const Key('message-attachment-note')), findsOneWidget);
    expect(api.attachmentAsked, <int?>[0], reason: 'a file this phone cannot open is not downloaded');
  });

  testWidgets('inbox: a voice note whose file is not there says so', (tester) async {
    final api = await _show(
      tester,
      _ok(<String, Object?>{
        'messages': [
          <String, Object?>{'id': 8, 'channel': 'voice', 'direction': 'in', 'fromName': 'Thandi', 'body': 'Gate', 'captureId': 14, 'match': <String, Object?>{'partyId': 3}},
        ],
        'unmatchedCount': 0,
      }),
      (a) => InboxRoom(api: a),
    );
    expect(api, isNotNull);
    await tester.tap(find.byKey(const Key('inbox-menu-0')));
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('inbox-action-0-0')));
    await tester.pumpAndSettle();
    expect(find.byKey(const Key('message-voice-missing')), findsOneWidget);
  });

  testWidgets('inbox: shows each message, marks one nobody has matched, and says how many wait', (tester) async {
    final api = await _show(
      tester,
      _ok(<String, Object?>{
        'messages': [
          <String, Object?>{'id': 2, 'channel': 'whatsapp', 'direction': 'in', 'fromName': 'Zandile Ngcobo', 'fromAddress': '+27839999999', 'body': 'Hi, quote for 40m2 vinyl please', 'match': null},
          <String, Object?>{'id': 1, 'channel': 'sms', 'direction': 'in', 'fromName': 'Mokoena', 'body': 'Is the floor still on for Monday?', 'match': <String, Object?>{'partyId': 1, 'jobId': null, 'basis': 'contact'}},
          <String, Object?>{'id': 3, 'channel': 'sms', 'direction': 'in', 'body': ''},
        ],
        'truncated': false,
        'unmatchedCount': 1,
      }),
      (api) => InboxRoom(api: api),
    );
    expect(api.asked, <String>['/engine/inbox']);
    expect(find.byKey(const Key('inbox-row-0')), findsOneWidget);
    expect(find.byKey(const Key('inbox-row-1')), findsOneWidget);
    expect(find.byKey(const Key('inbox-row-2')), findsNothing, reason: 'a message with no words is left out');
    expect(find.text('Waiting for you'), findsOneWidget);
    expect(find.text('1 waiting to be matched to a customer'), findsOneWidget);
    expect(find.text('Hi, quote for 40m2 vinyl please'), findsOneWidget);
  });

  testWidgets('leads: shows open leads with their stage and estimate, and the pipeline', (tester) async {
    final api = await _show(
      tester,
      _ok(<String, Object?>{
        'leads': [
          <String, Object?>{'id': 1, 'name': 'Zandile Ngcobo', 'stage': 'quoted', 'status': 'open', 'description': 'Vinyl in a flat', 'source': 'referral', 'estimateMinor': 3800000},
          <String, Object?>{'id': 2, 'name': '', 'stage': 'new'},
        ],
        'pipeline': <String, Object?>{
          'new': <String, Object?>{'count': 0, 'estimateMinor': 0},
          'contacted': <String, Object?>{'count': 0, 'estimateMinor': 0},
          'quoted': <String, Object?>{'count': 1, 'estimateMinor': 3800000},
        },
        'truncated': false,
      }),
      (api) => LeadsRoom(api: api),
    );
    expect(api.asked, <String>['/engine/leads?status=open']);
    expect(find.byKey(const Key('leads-row-0')), findsOneWidget);
    expect(find.byKey(const Key('leads-row-1')), findsNothing, reason: 'a lead with no name is left out');
    expect(find.text('quoted'), findsOneWidget);
    expect(find.text('1 quoted'), findsOneWidget);
    expect(find.textContaining('Vinyl in a flat'), findsOneWidget);
  });

  testWidgets('cases: a case with nobody on it says so', (tester) async {
    await _show(
      tester,
      _ok(<String, Object?>{
        'cases': [
          <String, Object?>{'id': 1, 'partyName': 'Mokoena Properties', 'description': 'Vinyl lifting at the door', 'assigneeName': null, 'daysOpen': 4, 'place': <String, Object?>{'address': '12 Palm Road', 'pin': null, 'theirs': false}},
          <String, Object?>{'id': 2, 'partyName': 'Patel Builders', 'description': 'Skirting loose', 'assigneeName': 'Themba Fitter', 'daysOpen': 1},
        ],
        'truncated': false,
      }),
      (api) => CasesRoom(api: api),
    );
    expect(find.textContaining('nobody is on it'), findsOneWidget);
    expect(find.textContaining('Themba Fitter'), findsOneWidget);
    expect(find.textContaining('4 days open'), findsOneWidget);
    expect(find.byKey(const Key('cases-place-0')), findsOneWidget, reason: 'its address opens the map');
    expect(find.byKey(const Key('cases-place-1')), findsNothing);
  });

  testWidgets('assets: says when a service was due, is due, or is not scheduled', (tester) async {
    await _show(
      tester,
      _ok(<String, Object?>{
        'assets': [
          <String, Object?>{'id': 1, 'name': 'Hilux bakkie', 'kind': 'vehicle', 'identifier': 'ND 123-456', 'serviceState': 'overdue', 'nextServiceDue': '2026-07-01', 'daysToService': -157},
          <String, Object?>{'id': 2, 'name': 'Table saw', 'kind': 'machine', 'serviceState': 'not_scheduled'},
          <String, Object?>{'id': 3, 'name': 'Van', 'kind': 'vehicle', 'serviceState': 'due_soon', 'nextServiceDue': '2026-12-10', 'daysToService': 5},
        ],
        'truncated': false,
      }),
      (api) => AssetsRoom(api: api),
    );
    expect(find.textContaining('Service was due 1 Jul 2026'), findsOneWidget);
    expect(find.textContaining('ND 123-456'), findsOneWidget);
    expect(find.textContaining('No service schedule'), findsOneWidget);
    expect(find.textContaining('Service due 10 Dec 2026 (in 5 days)'), findsOneWidget);
  });

  testWidgets('capacity: clashes first, then who is off', (tester) async {
    await _show(
      tester,
      _ok(<String, Object?>{
        'conflicts': [
          <String, Object?>{'installerId': 3, 'installer': 'Themba Fitter', 'date': '2026-12-08', 'kind': 'off_but_booked', 'jobIds': [1]},
          <String, Object?>{'installerId': 3, 'installer': 'Themba Fitter', 'date': '2026-12-09', 'kind': 'double_booked', 'jobIds': [1, 2]},
        ],
        'installers': [
          <String, Object?>{
            'id': 3,
            'name': 'Themba Fitter',
            'days': <Object?>[],
            'timeOff': [<String, Object?>{'id': 1, 'from': '2026-12-08', 'to': '2026-12-08', 'note': 'Doctor'}],
          },
        ],
        'unassigned': [<String, Object?>{'id': 5, 'date': '2026-12-10', 'customer': 'Patel', 'description': 'Tiles'}],
      }),
      (api) => CapacityRoom(api: api),
    );
    expect(find.text('Themba Fitter on 8 Dec 2026'), findsOneWidget);
    expect(find.text('Booked on a day off'), findsOneWidget);
    expect(find.text('Two jobs on one day'), findsOneWidget);
    expect(find.textContaining('Off on 8 Dec 2026'), findsOneWidget);
    expect(find.text('2 clashes · 1 dated job with nobody on them'), findsOneWidget);
  });

  testWidgets('tapping a matched message opens how that customer is doing', (tester) async {
    final api = _PApi(_ok(<String, Object?>{
      'messages': [
        <String, Object?>{'id': 2, 'channel': 'whatsapp', 'direction': 'in', 'fromName': 'Zandile', 'body': 'Quote please', 'match': null},
        <String, Object?>{'id': 1, 'channel': 'sms', 'direction': 'in', 'fromName': 'Mokoena', 'body': 'Is Monday on?', 'match': <String, Object?>{'partyId': 1, 'jobId': null, 'basis': 'contact'}},
      ],
    }));
    api.overview = _ok(<String, Object?>{
      'party': <String, Object?>{'id': 1, 'name': 'Mokoena', 'roles': ['customer']},
      'money': <String, Object?>{'owing': <String, Object?>{'minor': 150000}},
      'quotations': <String, Object?>{'openCount': 1},
      'jobs': <String, Object?>{'openCount': 1, 'open': [<String, Object?>{'description': 'Lay vinyl in the lounge', 'scheduledOn': '2026-12-10'}]},
    });
    await tester.pumpWidget(MaterialApp(home: Scaffold(body: InboxRoom(api: api))));
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('inbox-row-0')));
    await tester.pumpAndSettle();
    expect(api.asked.where((p) => p.startsWith('/engine/overview')), isEmpty);
    await tester.tapAt(const Offset(2, 2));
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('inbox-row-1')));
    await tester.pumpAndSettle();
    expect(api.asked, contains('/engine/overview?party=1'));
    expect(find.text('Owes R1,500.00'), findsOneWidget);
    expect(find.text('1 open quotation'), findsOneWidget);
    expect(find.textContaining('Lay vinyl in the lounge'), findsOneWidget);
  });

  testWidgets('a waiting message: the person picks the customer, the choice is sent, and the room reloads; backing out sends nothing', (tester) async {
    final api = _PApi(_ok(<String, Object?>{
      'messages': [<String, Object?>{'id': 7, 'channel': 'whatsapp', 'direction': 'in', 'fromName': 'Zandile', 'body': 'Quote please', 'match': null}],
    }));
    api.customers = <Map<String, Object?>>[<String, Object?>{'id': 4, 'name': 'Zandile Ngcobo', 'roles': ['customer']}, <String, Object?>{'id': 5, 'name': 'A Supplier', 'roles': ['supplier']}];
    await tester.pumpWidget(MaterialApp(home: Scaffold(body: InboxRoom(api: api))));
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('inbox-row-0')));
    await tester.pumpAndSettle();
    expect(find.byKey(const Key('match-customer-4')), findsOneWidget);
    expect(find.byKey(const Key('match-customer-5')), findsNothing);
    await tester.tapAt(const Offset(2, 2));
    await tester.pumpAndSettle();
    expect(api.matched, isEmpty);
    final before = api.asked.length;
    await tester.tap(find.byKey(const Key('inbox-row-0')));
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('match-customer-4')));
    await tester.pumpAndSettle();
    expect(api.matched, <List<int>>[<int>[7, 4]]);
    expect(api.asked.length, greaterThan(before));
  });

  testWidgets('a refused match is said plainly', (tester) async {
    final api = _PApi(_ok(<String, Object?>{
      'messages': [<String, Object?>{'id': 7, 'channel': 'sms', 'direction': 'in', 'fromName': 'Z', 'body': 'Hi', 'match': null}],
    }));
    api.customers = <Map<String, Object?>>[<String, Object?>{'id': 4, 'name': 'Zandile', 'roles': ['customer']}];
    api.matchAnswer = const EngineResponse(403, <String, Object?>{'error': 'forbidden', 'message': 'You may not do that.'});
    await tester.pumpWidget(MaterialApp(home: Scaffold(body: InboxRoom(api: api))));
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('inbox-row-0')));
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('match-customer-4')));
    await tester.pumpAndSettle();
    expect(find.text('You may not do that.'), findsOneWidget);
  });

  test('overview: a section the person may not read is simply absent; no name means not read', () {
    final v = parseOverview(200, <String, Object?>{'status': 'ok', 'result': <String, Object?>{'party': <String, Object?>{'name': 'Mokoena'}, 'cases': <String, Object?>{'openCount': 2, 'open': []}}});
    expect(v!.lines, <String>['2 open service cases']);
    expect(parseOverview(200, <String, Object?>{'status': 'ok', 'result': <String, Object?>{}}), isNull);
    expect(parseOverview(403, <String, Object?>{}), isNull);
  });

  testWidgets('says plainly when a room is empty', (tester) async {
    await _show(tester, _ok(<String, Object?>{'cases': <Object?>[], 'truncated': false}), (api) => CasesRoom(api: api));
    expect(find.byKey(const Key('cases-empty')), findsOneWidget);
  });

  testWidgets('says plainly when it cannot be read, and tries again on request', (tester) async {
    final api = await _show(tester, EngineResponse(500, <String, Object?>{'status': 'error'}), (api) => LeadsRoom(api: api));
    expect(find.byKey(const Key('leads-failed')), findsOneWidget);
    await tester.tap(find.byKey(const Key('leads-retry')));
    await tester.pumpAndSettle();
    expect(api.asked.length, 2);
  });

  test('an answer that is not an engine answer is not read', () {
    expect(parseInbox(200, <String, Object?>{'status': 'error'}), isNull);
    expect(parseLeads(403, <String, Object?>{'status': 'ok', 'result': <String, Object?>{}}), isNull);
    expect(parseCases(200, 'nonsense'), isNull);
    expect(parseAssets(200, null), isNull);
    expect(parseCapacity(200, <String, Object?>{'status': 'ok', 'result': 5}), isNull);
  });
}
