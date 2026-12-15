// Your team (lib/features/team/team_page.dart, lib/data/team_admin.dart): the owner sees who can sign in and who is invited, what a role may do, and invites by pressing a button; the setup item points there instead of taking a sentence.
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:the_office/data/team_admin.dart';
import 'package:the_office/engine/engine_api.dart';
import 'package:the_office/features/team/team_page.dart';

const Map<String, Object?> _team = <String, Object?>{
  'members': <Object?>[
    <String, Object?>{'id': 1, 'email': 'owner@example.com', 'role': 'owner', 'status': 'active', 'lastSignInAt': '2026-12-15', 'person': <String, Object?>{'name': 'Pierre Owner'}},
    <String, Object?>{'id': 2, 'email': 'gone@example.com', 'role': 'sales', 'status': 'inactive', 'lastSignInAt': null, 'person': null},
  ],
  'invitations': <Object?>[<String, Object?>{'id': 9, 'email': 'thabo@example.com', 'role': 'installer', 'personName': 'Thabo Dube'}],
  'roles': <Object?>['owner', 'admin', 'accountant', 'sales', 'installer'],
};
const Map<String, Object?> _perms = <String, Object?>{'roles': <Object?>[
  <String, Object?>{'role': 'installer', 'capabilities': <Object?>[
    <String, Object?>{'label': 'Jobs and schedule', 'granted': true, 'inUse': true},
    <String, Object?>{'label': 'Payroll', 'granted': false, 'inUse': true},
    <String, Object?>{'label': 'Voice notes', 'granted': true, 'inUse': false},
  ]},
]};

class _TApi extends FixtureEngineApi implements TeamAdmin {
  final List<List<String>> invited = <List<String>>[];
  final List<int> revoked = <int>[];
  int status;
  _TApi({this.status = 201}) : super(<String, EngineResponse>{'read:/team': const EngineResponse(200, _team), 'read:/settings/permissions': const EngineResponse(200, _perms)});

  @override
  Future<EngineResponse> invite(String email, String role, String firstName, String surname) async {
    invited.add(<String>[email, role, firstName, surname]);
    return EngineResponse(status, status == 409 ? <String, Object?>{'error': 'thabo@example.com is already on your team (as installer).'} : <String, Object?>{'invitation': <String, Object?>{}});
  }

  @override
  Future<EngineResponse> revokeInvitation(int id) async {
    revoked.add(id);
    return const EngineResponse(200, <String, Object?>{});
  }
}

Future<void> _show(WidgetTester tester, EngineApi api) async {
  tester.view.physicalSize = const Size(800, 2400);
  tester.view.devicePixelRatio = 1;
  addTearDown(tester.view.reset);
  await tester.pumpWidget(MaterialApp(home: Scaffold(body: TeamPage(key: UniqueKey(), api: api))));
  await tester.pumpAndSettle();
}

void main() {
  test('only a readable team is kept; the owner role is never offered', () {
    expect(parseTeam(500, _team), isNull);
    expect(parseTeam(200, <String, Object?>{'members': 'x'}), isNull);
    final t = parseTeam(200, _team)!;
    expect(t.members.length, 2);
    expect(t.members.first.name, 'Pierre Owner');
    expect(t.members.last.active, isFalse);
    expect(t.invitations.single.name, 'Thabo Dube');
    expect(t.roles, <String>['admin', 'accountant', 'sales', 'installer']);
  });

  test('role abilities list only what is on and in use', () {
    expect(parseRoleAbilities(200, _perms)['installer'], <String>['Jobs and schedule']);
    expect(parseRoleAbilities(403, _perms), isEmpty);
  });

  test('the invite form is checked before anything is sent', () {
    const roles = <String>['sales', 'installer'];
    expect(inviteProblem('a@b.co', 'sales', '', 'Dube', roles), isNotNull);
    expect(inviteProblem('not an email', 'sales', 'Thabo', 'Dube', roles), isNotNull);
    expect(inviteProblem('a@b.co', 'owner', 'Thabo', 'Dube', roles), isNotNull);
    expect(inviteProblem('a@b.co', 'sales', 'Thabo', 'Dube', roles), isNull);
  });

  testWidgets('the team, a switched-off member and a waiting invitation are shown', (tester) async {
    await _show(tester, _TApi());
    expect(find.text('Pierre Owner'), findsOneWidget);
    expect(find.textContaining('switched off'), findsOneWidget);
    expect(find.text('Thabo Dube'), findsOneWidget);
    expect(find.byKey(const ValueKey<String>('team-revoke-9')), findsOneWidget);
  });

  testWidgets('choosing a role says what it may do; an incomplete form sends nothing', (tester) async {
    final api = _TApi();
    await _show(tester, api);
    await tester.tap(find.byKey(const Key('team-send')));
    await tester.pumpAndSettle();
    expect(api.invited, isEmpty);
    expect(find.byKey(const Key('team-message')), findsOneWidget);
    await tester.tap(find.byKey(const Key('team-role')));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Installer').last);
    await tester.pumpAndSettle();
    expect(find.textContaining('Jobs and schedule'), findsOneWidget);
  });

  testWidgets('a complete form invites once and clears; a refusal is said in the server\'s words', (tester) async {
    final api = _TApi();
    await _show(tester, api);
    await tester.enterText(find.byKey(const Key('team-first')), 'Sipho');
    await tester.enterText(find.byKey(const Key('team-last')), 'Zulu');
    await tester.enterText(find.byKey(const Key('team-email')), 'sipho@example.com');
    await tester.tap(find.byKey(const Key('team-role')));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Sales').last);
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('team-send')));
    await tester.pumpAndSettle();
    expect(api.invited, <List<String>>[<String>['sipho@example.com', 'sales', 'Sipho', 'Zulu']]);
    expect(find.textContaining('nothing changes until they do'), findsOneWidget);
    final refused = _TApi(status: 409);
    await _show(tester, refused);
    await tester.enterText(find.byKey(const Key('team-first')), 'Thabo');
    await tester.enterText(find.byKey(const Key('team-last')), 'Dube');
    await tester.enterText(find.byKey(const Key('team-email')), 'thabo@example.com');
    await tester.tap(find.byKey(const Key('team-role')));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Installer').last);
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('team-send')));
    await tester.pumpAndSettle();
    expect(find.textContaining('already on your team'), findsOneWidget);
  });

  testWidgets('a waiting invitation can be withdrawn', (tester) async {
    final api = _TApi();
    await _show(tester, api);
    await tester.tap(find.byKey(const ValueKey<String>('team-revoke-9')));
    await tester.pumpAndSettle();
    expect(api.revoked, <int>[9]);
  });

  testWidgets('an app that cannot invite says so and offers no form', (tester) async {
    await _show(tester, FixtureEngineApi(<String, EngineResponse>{'read:/team': const EngineResponse(200, _team)}));
    expect(find.byKey(const Key('team-send')), findsNothing);
    expect(find.textContaining('not available'), findsOneWidget);
  });
}
