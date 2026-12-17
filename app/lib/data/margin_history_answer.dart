// Reads the engine's "margin against your own earlier jobs" answer (GET /engine/reports/margin-history, or the same capability reached through a spoken sentence) into what the orb draws. Nothing is worked out here: every percentage is the engine's, and so is every note about what could not be compared. Pinned by app/test/margin_history_answer_test.dart.
import '../core/orb_answer.dart';

Map<String, Object?>? _map(Object? v) => v is Map<String, Object?> ? v : (v is Map ? v.cast<String, Object?>() : null);
List<Map<String, Object?>> _list(Object? v) => v is List ? [for (final x in v) if (_map(x) != null) _map(x)!] : const <Map<String, Object?>>[];
List<String> _strings(Object? v) => v is List ? [for (final x in v) if (x is String && x.trim().isNotEmpty) x.trim()] : const <String>[];
String _pct(Object? v) => v is num ? '${v.round()}%' : 'not worked out';

OrbAnswer? parseMarginHistory(int status, Object? body) {
  final b = _map(body);
  if (status != 200 || b == null || b['status'] != 'ok') return null;
  final r = _map(b['result']);
  if (r == null) return null;
  if (r['found'] != true) {
    final why = r['reason'] == 'not_tied_to_a_job'
        ? 'This invoice is not tied to a job, so there is nothing to compare it with. Tie it to a job and ask again.'
        : 'That job is not available, so there is nothing to compare it with.';
    return OrbAnswer('Against your usual', const <AnswerView>[], <String>[why], capability: 'reports.margin_history');
  }
  final job = '${r['description'] ?? 'the job'}';
  final notes = <String>[for (final w in _strings(r['withheld'])) 'Left out: $w', ..._strings(r['notes'])];
  final mine = _map(r['thisJob']);
  final products = _list(r['products']);
  for (final p in products) {
    final n = p['note'];
    if (n is String && n.trim().isNotEmpty) notes.add(n.trim());
  }
  if (mine == null) return OrbAnswer('$job, against your usual', const <AnswerView>[], notes, capability: 'reports.margin_history');
  AnswerView view(String label, String key, String overallKey) {
    final rows = <AnswerRow>[];
    for (final p in products) {
      final others = _list(p['otherJobs']);
      final overall = p[overallKey];
      final count = others.length;
      rows.add(AnswerRow(
        '${p['name'] ?? 'Product'} · $count other finished job${count == 1 ? '' : 's'}',
        overall is num ? 'usual ${_pct(overall)}' : 'not enough jobs to call it usual',
        sources: [for (final o in others) AnswerRow('${o['description'] ?? 'Job'} · ${o['partyName'] ?? ''}', _pct(o[key]))],
      ));
    }
    final here = mine[key];
    return AnswerView(label, here is num ? 'This job ${_pct(here)}' : 'This job: not worked out', rows);
  }

  final views = <AnswerView>[
    if (mine['withLabourPercent'] != null) view('With labour', 'withLabourPercent', 'overallWithLabourPercent'),
    view('Materials only', 'materialsOnlyPercent', 'overallMaterialsOnlyPercent'),
  ];
  return OrbAnswer('$job, against your usual', views, notes, capability: 'reports.margin_history');
}
