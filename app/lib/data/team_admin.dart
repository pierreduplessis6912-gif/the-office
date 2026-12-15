// Your team (docs/decisions/engine-onboarding.md, "People and roles"): who can sign in, who has been invited, and what each role may do. The team and its roles belong to the PLATFORM, not the engine, so this reads GET /team and
// GET /settings/permissions and invites through POST /team/invite, all owner only. Access is granted by the owner pressing a button, never by a sentence the orb read.
import '../engine/engine_api.dart';

/// An engine that can change the team (the real one over HTTP; the recorded demo cannot).
abstract class TeamAdmin {
  Future<EngineResponse> invite(String email, String role, String firstName, String surname);
  Future<EngineResponse> revokeInvitation(int id);
}

class TeamMember {
  const TeamMember({required this.id, required this.email, required this.role, required this.active, this.name, required this.signedIn});
  final int id;
  final String email;
  final String role;
  final bool active;
  final String? name;
  final bool signedIn;
}

class TeamInvitation {
  const TeamInvitation({required this.id, required this.email, required this.role, this.name});
  final int id;
  final String email;
  final String role;
  final String? name;
}

class TeamData {
  const TeamData({required this.members, required this.invitations, required this.roles});
  final List<TeamMember> members;
  final List<TeamInvitation> invitations;

  /// The roles an owner can give, in the order the server lists them (the owner role is never offered).
  final List<String> roles;
}

/// GET /team. Anything unreadable gives null, so the page says it could not load rather than showing a wrong team.
TeamData? parseTeam(int status, Object? body) {
  if (status != 200 || body is! Map) return null;
  final ms = body['members'], inv = body['invitations'], roles = body['roles'];
  if (ms is! List || inv is! List || roles is! List) return null;
  final members = <TeamMember>[];
  for (final m in ms) {
    if (m is! Map || m['id'] is! int || m['email'] is! String || m['role'] is! String) continue;
    final person = m['person'];
    final name = person is Map && person['name'] is String && (person['name'] as String).trim().isNotEmpty ? (person['name'] as String).trim() : null;
    members.add(TeamMember(id: m['id'] as int, email: m['email'] as String, role: m['role'] as String, active: m['status'] == 'active', name: name, signedIn: m['lastSignInAt'] is String));
  }
  final invitations = <TeamInvitation>[];
  for (final i in inv) {
    if (i is! Map || i['id'] is! int || i['email'] is! String || i['role'] is! String) continue;
    invitations.add(TeamInvitation(id: i['id'] as int, email: i['email'] as String, role: i['role'] as String, name: i['personName'] is String ? i['personName'] as String : null));
  }
  return TeamData(members: members, invitations: invitations, roles: <String>[for (final r in roles) if (r is String && r != 'owner') r]);
}

/// GET /settings/permissions: for each role, the plain names of what it may do right now (only switches that something uses and that are on). Unreadable gives an empty map.
Map<String, List<String>> parseRoleAbilities(int status, Object? body) {
  final out = <String, List<String>>{};
  if (status != 200 || body is! Map || body['roles'] is! List) return out;
  for (final r in body['roles'] as List) {
    if (r is! Map || r['role'] is! String || r['capabilities'] is! List) continue;
    out[r['role'] as String] = <String>[
      for (final c in r['capabilities'] as List)
        if (c is Map && c['granted'] == true && c['inUse'] == true && c['label'] is String) c['label'] as String,
    ];
  }
  return out;
}

/// What the invite form sends, checked here so nothing useless is sent (the server checks the same again). Returns the first problem in words, or null.
String? inviteProblem(String email, String role, String firstName, String surname, List<String> roles) {
  if (firstName.trim().isEmpty || surname.trim().isEmpty) return 'Give their first name and surname.';
  if (!RegExp(r'^[^@\s]+@[^@\s]+\.[^@\s]+$').hasMatch(email.trim())) return 'Give the Google email address they will sign in with.';
  if (!roles.contains(role)) return 'Choose what they will do.';
  return null;
}
