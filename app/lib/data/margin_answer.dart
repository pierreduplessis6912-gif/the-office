// Reads the engine's margin answer (GET /engine/reports/margin) into what the orb draws. Pinned by app/test/margin_answer_test.dart. Nothing is worked out here: every figure and every statement about labour comes from the engine's result.
import '../core/orb_answer.dart';
import '../slice_model.dart' show randFromMinor;

Map<String, Object?>? _map(Object? v) => v is Map<String, Object?> ? v : (v is Map ? v.cast<String, Object?>() : null);
List<Map<String, Object?>> _list(Object? v) => v is List ? [for (final x in v) if (_map(x) != null) _map(x)!] : const <Map<String, Object?>>[];
int _int(Object? v) => v is int ? v : (v is num ? v.round() : 0);
String _word(String s) => s.isEmpty ? 'Document' : '${s[0].toUpperCase()}${s.substring(1).replaceAll('_', ' ')}';
String _pct(Object? v) => v is num ? '${v.round()}%' : 'not worked out (nothing invoiced)';

OrbAnswer? parseMargin(int status, Object? body) {
  final b = _map(body);
  if (status != 200 || b == null || b['status'] != 'ok') return null;
  final r = _map(b['result']);
  if (r == null) return null;
  if (r['found'] != true) {
    final why = r['reason'] == 'not_tied_to_a_job' ? 'This invoice is not tied to a job, so there is no margin to work out. Tie it to a job and ask again.' : 'That job is not available, so there is no margin to work out.';
    return OrbAnswer('Margin', const <AnswerView>[], <String>[why]);
  }
  final job = '${r['description'] ?? 'the job'}';
  final income = _int(r['incomeMinor']);
  final docs = <AnswerRow>[for (final d in _list(r['documents'])) AnswerRow('${_word('${d['kind'] ?? ''}')} (record ${d['id']})', '')];
  final incomeRow = AnswerRow('Invoiced, before VAT', randFromMinor(income), sources: docs);
  final notes = <String>[];
  if (r['costShown'] != true) {
    for (final w in (r['withheld'] is List ? r['withheld'] as List : const <Object?>[])) {
      notes.add('Left out: $w.');
    }
    return OrbAnswer('Margin on $job', <AnswerView>[AnswerView('Income only', 'Invoiced ${randFromMinor(income)} before VAT', <AnswerRow>[incomeRow])], notes);
  }
  final src = _map(r['sources']) ?? const <String, Object?>{};
  final stock = <AnswerRow>[for (final m in _list(src['stock'])) AnswerRow('${m['name']} · ${m['occurredOn']}', randFromMinor(_int(m['valueMinor'])))];
  final time = <AnswerRow>[for (final t in _list(src['time'])) AnswerRow('${t['workedOn']} · ${_int(t['minutes'])} min', randFromMinor(_int(t['costMinor'])))];
  AnswerView view(String label, Map<String, Object?> v, {required bool labour}) {
    final cost = _int(v['costMinor']), profit = _int(v['profitMinor']);
    return AnswerView(label, 'Margin ${_pct(v['marginPercent'])} · profit ${randFromMinor(profit)}', <AnswerRow>[
      incomeRow,
      AnswerRow('Materials bought for the job', randFromMinor(_int(_map(r['materialsOnly'])?['expensesMinor']))),
      AnswerRow('Stock issued to the job', randFromMinor(_int(_map(r['materialsOnly'])?['stockMinor'])), sources: stock),
      if (labour) AnswerRow('Labour (${_int(v['labourMinutes'])} min logged)', randFromMinor(_int(v['labourMinor'])), sources: time),
      AnswerRow('Total cost', randFromMinor(cost)),
      AnswerRow('Profit', randFromMinor(profit)),
    ]);
  }
  final materials = _map(r['materialsOnly']);
  final withLabour = _map(r['withLabour']);
  final views = <AnswerView>[
    if (withLabour != null) view('With labour', withLabour, labour: true),
    if (materials != null) view('Materials only', materials, labour: false),
  ];
  for (final n in (r['notFactored'] is List ? r['notFactored'] as List : const <Object?>[])) {
    if (n == 'labour') notes.add('No labour has been logged on this job, so labour is not factored into this margin. This is not the final margin.');
  }
  for (final w in _list(r['warnings'])) {
    if ('${w['text'] ?? ''}'.isNotEmpty) notes.add('${w['text']}');
  }
  return OrbAnswer('Margin on $job', views, notes);
}
