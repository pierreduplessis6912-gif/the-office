// Where a job or a customer is, asked of the orb (docs/decisions/on-the-map.md): the engine's sentence, each place, and one tap to the map. Nothing is opened by itself.
import '../core/orb_answer.dart';

OrbAnswer? parsePlaces(Map<String, Object?> r) {
  final list = r['places'], says = r['says'];
  if (list is! List || says is! String) return null;
  final maps = <({String label, Uri url})>[], rows = <AnswerRow>[];
  for (final p in list) {
    if (p is! Map || p['url'] is! String) continue;
    final what = p['what'] is String ? p['what'] as String : '${p['of'] ?? ''}', url = Uri.tryParse(p['url'] as String);
    if (url == null || !url.isScheme('https') || url.host != 'www.google.com') continue;
    rows.add(AnswerRow(what, p['address'] is String ? p['address'] as String : 'A spot on the map'));
    maps.add((label: list.length == 1 ? 'Open the map' : 'Map: $what', url: url));
  }
  return OrbAnswer('Where it is', <AnswerView>[if (rows.length > 1) AnswerView('${rows.length} places', '', rows)], <String>[says], words: says, maps: maps, footer: 'From your records. Nothing was recorded.');
}
