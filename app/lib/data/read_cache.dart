// The last good answer to each engine read, kept in MEMORY ONLY for the life of one signed-in session, so a room can show something real the moment it opens and refresh behind it
// (docs/decisions/app-architecture.md, speed rule 1). It is never written to the phone's storage: a lost phone holds no business figures. Only a successful answer (200) is kept; a
// stored answer older than [maxAge] is not offered; the oldest entries go first once [maxEntries] is reached; and ANY write to the engine clears everything, so a figure from before an approval
// is never shown as current after it.
import '../engine/engine_api.dart';

class CachedRead {
  final EngineResponse response;
  final Duration age;
  const CachedRead(this.response, this.age);
}

class _Entry {
  final EngineResponse response;
  final DateTime at;
  const _Entry(this.response, this.at);
}

class ReadCache {
  final int maxEntries;
  final Duration maxAge;
  final DateTime Function() _now;
  final Map<String, _Entry> _entries = <String, _Entry>{};

  ReadCache({this.maxEntries = 64, this.maxAge = const Duration(minutes: 10), DateTime Function()? now}) : _now = now ?? DateTime.now;

  int get length => _entries.length;

  void put(String key, EngineResponse response) {
    if (response.status != 200) return;
    _entries.remove(key);
    _entries[key] = _Entry(response, _now());
    while (_entries.length > maxEntries) {
      _entries.remove(_entries.keys.first);
    }
  }

  CachedRead? peek(String key) {
    final entry = _entries[key];
    if (entry == null) return null;
    final age = _now().difference(entry.at);
    if (age > maxAge) {
      _entries.remove(key);
      return null;
    }
    return CachedRead(entry.response, age);
  }

  void clear() => _entries.clear();
}
