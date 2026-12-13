// lib/data/read_cache.dart: the last good answer to each read, in memory only. Pinned: only a 200 is kept; an answer older than the limit is not offered; the oldest goes first when full; clear empties it.
import 'package:flutter_test/flutter_test.dart';
import 'package:the_office/data/read_cache.dart';
import 'package:the_office/engine/engine_api.dart';

void main() {
  const ok = EngineResponse(200, <String, Object?>{'status': 'ok'});

  test('keeps a 200 and offers it back with its age', () {
    var now = DateTime(2026, 12, 13, 10);
    final cache = ReadCache(now: () => now);
    cache.put('/a', ok);
    now = now.add(const Duration(seconds: 30));
    final held = cache.peek('/a');
    expect(held, isNotNull);
    expect(held!.response.status, 200);
    expect(held.age, const Duration(seconds: 30));
  });

  test('keeps nothing that is not a 200, so an error is never shown as an answer', () {
    final cache = ReadCache();
    cache.put('/a', const EngineResponse(403, <String, Object?>{'error': 'no'}));
    cache.put('/b', const EngineResponse(500, null));
    expect(cache.length, 0);
    expect(cache.peek('/a'), isNull);
  });

  test('does not offer an answer older than the limit, and drops it', () {
    var now = DateTime(2026, 12, 13, 10);
    final cache = ReadCache(maxAge: const Duration(minutes: 5), now: () => now);
    cache.put('/a', ok);
    now = now.add(const Duration(minutes: 5, seconds: 1));
    expect(cache.peek('/a'), isNull);
    expect(cache.length, 0);
  });

  test('a newer answer replaces an older one for the same read', () {
    final cache = ReadCache();
    cache.put('/a', const EngineResponse(200, <String, Object?>{'n': 1}));
    cache.put('/a', const EngineResponse(200, <String, Object?>{'n': 2}));
    expect(cache.length, 1);
    expect((cache.peek('/a')!.response.body as Map)['n'], 2);
  });

  test('when full the oldest read goes first', () {
    final cache = ReadCache(maxEntries: 2);
    cache.put('/a', ok);
    cache.put('/b', ok);
    cache.put('/c', ok);
    expect(cache.peek('/a'), isNull);
    expect(cache.peek('/b'), isNotNull);
    expect(cache.peek('/c'), isNotNull);
  });

  test('clear empties it', () {
    final cache = ReadCache();
    cache.put('/a', ok);
    cache.clear();
    expect(cache.length, 0);
    expect(cache.peek('/a'), isNull);
  });
}
