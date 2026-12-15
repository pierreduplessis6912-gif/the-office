// What is left to set up (GET /engine/setup, docs/decisions/engine-onboarding.md O3): the one item the engine offers next, or nothing when everything is on record or the answer cannot be read.

class SetupNext {
  const SetupNext({required this.id, required this.title, required this.ask, required this.example, required this.evidence, required this.remaining});
  final String id;
  final String title;
  final String ask;
  final String example;
  final String evidence;
  final int remaining;
}

SetupNext? parseSetupNext(int status, Object? body) {
  if (status != 200 || body is! Map) return null;
  final r = body['result'];
  if (r is! Map) return null;
  final n = r['next'];
  if (n is! Map) return null;
  String? s(String k) => n[k] is String && (n[k] as String).trim().isNotEmpty ? (n[k] as String).trim() : null;
  final id = s('id'), title = s('title'), ask = s('ask'), example = s('example');
  if (id == null || title == null || ask == null || example == null) return null;
  final rem = r['remaining'];
  return SetupNext(id: id, title: title, ask: ask, example: example, evidence: s('evidence') ?? '', remaining: rem is int ? rem : 1);
}

/// True only when the engine says this business has nothing on record at all (GET /engine/setup, firstRun): the welcome is for that moment. Anything unreadable is false, so the welcome never shows by mistake.
bool parseFirstRun(int status, Object? body) {
  if (status != 200 || body is! Map) return false;
  final r = body['result'];
  return r is Map && r['firstRun'] == true;
}
