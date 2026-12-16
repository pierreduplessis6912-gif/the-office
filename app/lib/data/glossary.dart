// The business's own words (docs/decisions/orb-conversational-bi.md, "The business's glossary"): what the owner calls things and what they mean by it. The conversation learns words by asking; this is where they are seen, changed
// and removed. Reads GET /engine/glossary; saving is POST /engine/glossary (a direct, attributed memory); removing is the existing memory withdrawal.
import '../engine/engine_api.dart';

/// An engine that can save a word (the real one over HTTP; the recorded demo cannot).
abstract class GlossaryWriter {
  Future<EngineResponse> saveWord(String term, String meaning);
}

class GlossaryWord {
  const GlossaryWord({required this.id, required this.term, required this.meaning});
  final int id;
  final String term;
  final String meaning;
}

class GlossaryData {
  const GlossaryData({required this.words, required this.max});
  final List<GlossaryWord> words;
  final int max;
}

/// GET /engine/glossary. Anything unreadable gives null, so the page says it could not load rather than showing an empty glossary that is not true.
GlossaryData? parseGlossary(int status, Object? body) {
  if (status != 200 || body is! Map) return null;
  final r = body['result'];
  if (r is! Map || r['terms'] is! List) return null;
  final words = <GlossaryWord>[
    for (final t in r['terms'] as List)
      if (t is Map && t['id'] is int && t['term'] is String && t['meaning'] is String) GlossaryWord(id: t['id'] as int, term: t['term'] as String, meaning: t['meaning'] as String),
  ];
  return GlossaryData(words: words, max: r['max'] is int ? r['max'] as int : 100);
}

/// The same limits the engine applies, checked here so nothing useless is sent. Returns the first problem in words, or null.
String? wordProblem(String term, String meaning) {
  final t = term.trim(), m = meaning.trim();
  if (t.isEmpty) return 'Type the word.';
  if (t.length > 60 || t.contains('=') || RegExp(r'[{}\[\]\n]').hasMatch(t)) return 'The word must be short, with no equals sign or brackets.';
  if (m.isEmpty) return 'Say what it means.';
  if (m.length > 300 || RegExp(r'[{}\[\]\n]').hasMatch(m)) return 'What it means must be one short line, with no brackets.';
  return null;
}
