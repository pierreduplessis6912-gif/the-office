// What the owner can say (GET /engine/try-it, docs/decisions/engine-onboarding.md O4): the examples the engine offers this member, from day one and as the business grows. Anything unreadable is an empty list.

class TryItExample {
  const TryItExample({required this.id, required this.say, required this.proposes, required this.milestone});
  final String id;
  final String say;
  /// true when saying it makes a proposal to approve; false when it is a question
  final bool proposes;
  final String? milestone;
}

List<TryItExample> parseTryIt(int status, Object? body) {
  if (status != 200 || body is! Map) return const <TryItExample>[];
  final r = body['result'];
  if (r is! Map || r['items'] is! List) return const <TryItExample>[];
  final out = <TryItExample>[];
  for (final i in r['items'] as List) {
    if (i is! Map) continue;
    final id = i['id'], say = i['say'];
    if (id is! String || say is! String || say.trim().isEmpty) continue;
    out.add(TryItExample(id: id, say: say.trim(), proposes: i['kind'] == 'propose', milestone: i['milestone'] is String ? i['milestone'] as String : null));
  }
  return out;
}
