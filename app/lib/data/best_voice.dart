// Which of the phone's own voices speaks (docs/decisions/orb-hearing.md, section 3). A voice that sends the words to the phone maker's network is never chosen: answers hold customers' names and amounts.
const Map<String, int> _english = <String, int>{'en-za': 3, 'en-gb': 2, 'en-au': 1, 'en-ie': 1, 'en-nz': 1};

int _quality(String q) => switch (q.toLowerCase()) { 'very high' || '500' => 5, 'high' || '400' => 4, 'normal' || '300' => 3, 'low' || '200' => 2, _ => 1 };

/// The best installed English voice, the one nearest home among equals; null when there is none to choose.
Map<String, String>? bestVoice(Iterable<Object?> all) {
  Map<String, String>? best;
  var top = -1;
  for (final v in all) {
    if (v is! Map) continue;
    final name = '${v['name'] ?? ''}', locale = '${v['locale'] ?? ''}'.replaceAll('_', '-');
    if (name.isEmpty || !locale.toLowerCase().startsWith('en')) continue;
    if ('${v['network_required']}' == '1' || '${v['network_required']}' == 'true' || '${v['features'] ?? ''}'.contains('notInstalled')) continue;
    final score = _quality('${v['quality'] ?? ''}') * 10 + (_english[locale.toLowerCase()] ?? 0);
    if (score > top) {
      top = score;
      best = <String, String>{'name': name, 'locale': '${v['locale']}'};
    }
  }
  return best;
}
