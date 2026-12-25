// Your team (docs/decisions/engine-onboarding.md, "People and roles"): who can sign in, who is invited, what each role may do, and an invite form. Owner only (the server refuses anyone else). The owner presses the button:
// nothing here is proposed by the orb. An invitation changes nothing until the person signs in with that Google account and accepts, and it can be withdrawn.
import 'package:flutter/material.dart';

import '../../data/team_admin.dart';
import '../../engine/engine_api.dart';

class TeamPage extends StatefulWidget {
  const TeamPage({super.key, required this.api});
  final EngineApi api;

  @override
  State<TeamPage> createState() => _TeamPageState();
}

class _TeamPageState extends State<TeamPage> {
  TeamData? _team;
  Map<String, List<String>> _abilities = const <String, List<String>>{};
  bool _failed = false;
  bool _busy = false;
  String? _message;
  final TextEditingController _first = TextEditingController(), _last = TextEditingController(), _email = TextEditingController();
  String? _role;

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void dispose() {
    _first.dispose();
    _last.dispose();
    _email.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    try {
      final t = await widget.api.read('/team');
      final p = await widget.api.read('/settings/permissions');
      if (!mounted) return;
      final team = parseTeam(t.status, t.body);
      setState(() {
        _team = team;
        _failed = team == null;
        _abilities = parseRoleAbilities(p.status, p.body);
      });
    } catch (_) {
      if (mounted) setState(() => _failed = true);
    }
  }

  Future<void> _invite() async {
    final api = widget.api;
    final team = _team;
    if (api is! TeamAdmin || team == null || _busy) return;
    final role = _role ?? '';
    final problem = inviteProblem(_email.text, role, _first.text, _last.text, team.roles);
    if (problem != null) {
      setState(() => _message = problem);
      return;
    }
    setState(() { _busy = true; _message = null; });
    String? said;
    try {
      final r = await (api as TeamAdmin).invite(_email.text, role, _first.text, _last.text);
      final body = r.body;
      if (r.status == 200 || r.status == 201) {
        said = 'Invited. They can sign in with that Google account and accept; nothing changes until they do.';
        _first.clear(); _last.clear(); _email.clear();
      } else {
        said = body is Map && body['error'] is String ? body['error'] as String : 'I could not send that invitation just now.';
      }
    } catch (_) {
      said = 'I could not send that invitation just now.';
    }
    if (!mounted) return;
    setState(() { _busy = false; _message = said; });
    await _load();
  }

  Future<void> _revoke(int id) async {
    final api = widget.api;
    if (api is! TeamAdmin || _busy) return;
    setState(() => _busy = true);
    try {
      await (api as TeamAdmin).revokeInvitation(id);
    } catch (_) {/* the reload shows what is true */}
    if (!mounted) return;
    setState(() => _busy = false);
    await _load();
  }

  String _label(String role) => role.isEmpty ? role : role[0].toUpperCase() + role.substring(1);

  @override
  Widget build(BuildContext context) {
    final team = _team;
    if (team == null && !_failed) return const Center(child: CircularProgressIndicator());
    if (team == null) return const Center(child: Padding(padding: EdgeInsets.all(24), child: Text('I could not load your team just now. Only the owner can see it.')));
    final canInvite = widget.api is TeamAdmin;
    return ListView(padding: const EdgeInsets.fromLTRB(16, 16, 16, 88), children: <Widget>[
      Text('Your team', style: Theme.of(context).textTheme.titleLarge),
      const SizedBox(height: 4),
      const Text('The people who can sign in. You decide who, and what each may see and do.'),
      const SizedBox(height: 12),
      for (final m in team.members)
        Card(child: ListTile(
          key: ValueKey<String>('team-member-${m.id}'),
          title: Text(m.name ?? m.email),
          subtitle: Text('${m.name == null ? '' : '${m.email}\n'}${_label(m.role)}${m.active ? '' : ' (switched off)'}${m.active && !m.signedIn ? ', has not signed in yet' : ''}'),
          isThreeLine: m.name != null,
        )),
      if (team.invitations.isNotEmpty) ...<Widget>[
        const SizedBox(height: 8),
        Text('Waiting to accept', style: Theme.of(context).textTheme.titleMedium),
        for (final i in team.invitations)
          Card(child: ListTile(
            key: ValueKey<String>('team-invite-${i.id}'),
            title: Text(i.name ?? i.email),
            subtitle: Text('${i.name == null ? '' : '${i.email}, '}${_label(i.role)}'),
            trailing: canInvite ? TextButton(key: ValueKey<String>('team-revoke-${i.id}'), onPressed: _busy ? null : () => _revoke(i.id), child: const Text('Withdraw')) : null,
          )),
      ],
      const SizedBox(height: 16),
      Text('Invite someone', style: Theme.of(context).textTheme.titleMedium),
      if (!canInvite) const Padding(padding: EdgeInsets.only(top: 4), child: Text('Inviting is not available in this version of the app.')),
      if (canInvite) ...<Widget>[
        TextField(key: const Key('team-first'), controller: _first, enabled: !_busy, decoration: const InputDecoration(labelText: 'First name')),
        TextField(key: const Key('team-last'), controller: _last, enabled: !_busy, decoration: const InputDecoration(labelText: 'Surname')),
        TextField(key: const Key('team-email'), controller: _email, enabled: !_busy, keyboardType: TextInputType.emailAddress, decoration: const InputDecoration(labelText: 'Google email address')),
        const SizedBox(height: 8),
        DropdownButtonFormField<String>(
          isExpanded: true, key: const Key('team-role'),
          initialValue: _role,
          decoration: const InputDecoration(labelText: 'What they will do'),
          items: <DropdownMenuItem<String>>[for (final r in team.roles) DropdownMenuItem<String>(value: r, child: Text(_label(r)))],
          onChanged: _busy ? null : (v) => setState(() => _role = v),
        ),
        if (_role != null && (_abilities[_role] ?? const <String>[]).isNotEmpty)
          Padding(padding: const EdgeInsets.only(top: 6), child: Text('${_label(_role!)}: ${_abilities[_role]!.join(', ')}.', key: const Key('team-abilities'), style: const TextStyle(fontSize: 12))),
        const SizedBox(height: 8),
        FilledButton(key: const Key('team-send'), onPressed: _busy ? null : _invite, child: Text(_busy ? 'Working…' : 'Send invitation')),
        if (_message != null) Padding(padding: const EdgeInsets.only(top: 8), child: Text(_message!, key: const Key('team-message'))),
      ],
    ]);
  }
}
