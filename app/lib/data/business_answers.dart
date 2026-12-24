// Draws the engine's whole-business answers for the orb (aged receivables and payables, profit by job, this month against last, the monthly trend). Pinned by app/test/business_answers_test.dart. Every figure and every sentence comes from the engine's result; nothing is worked out here.
import '../core/orb_answer.dart';
import '../slice_model.dart' show randFromMinor;

Map<String, Object?>? _map(Object? v) => v is Map<String, Object?> ? v : (v is Map ? v.cast<String, Object?>() : null);
List<Map<String, Object?>> _list(Object? v) => v is List ? [for (final x in v) if (_map(x) != null) _map(x)!] : const <Map<String, Object?>>[];
int _int(Object? v) => v is int ? v : (v is num ? v.round() : 0);
String _r(Object? v) => randFromMinor(_int(v));

({String kind, int id})? _ref(Object? v) {
  final m = _map(v);
  return m != null && m['kind'] is String && m['id'] is int ? (kind: m['kind'] as String, id: m['id'] as int) : null;
}

const List<(String, String)> _ages = <(String, String)>[('notDue', 'Not due yet'), ('d1to30', '1 to 30 days late'), ('d31to60', '31 to 60 days late'), ('d61to90', '61 to 90 days late'), ('over90', 'Over 90 days late')];

/// Who owes the business (owed: true) or what the business owes (owed: false), by how late, with the documents behind each name.
OrbAnswer? parseAged(Map<String, Object?> r, {required bool owed}) {
  final buckets = _map(r['buckets']);
  if (buckets == null) return null;
  final rows = <AnswerRow>[
    for (final a in _ages) if (_int(buckets[a.$1]) != 0) AnswerRow(a.$2, _r(buckets[a.$1])),
  ];
  for (final p in _list(r['rows'])) {
    final items = <AnswerRow>[
      for (final i in _list(p['items'])) AnswerRow('${owed ? 'Invoice' : 'Bill'} ${i['number'] ?? ''} · due ${i['dueOn']}${_int(i['daysLate']) > 0 ? ' · ${_int(i['daysLate'])} days late' : ''}', _r(i['outstandingMinor']), open: _ref(i['ref'])),
    ];
    rows.add(AnswerRow('${p['partyName']}', _r(p['totalMinor']), sources: items, open: p['partyId'] is int ? (kind: 'party', id: p['partyId'] as int) : null));
  }
  final total = _int(r['totalMinor']);
  final title = owed ? 'What customers owe' : 'What the business owes suppliers';
  return OrbAnswer(title, <AnswerView>[AnswerView('By age', total == 0 ? 'Nothing outstanding' : '${_r(total)} outstanding', rows)], <String>[if (total == 0) 'Nothing is outstanding as at ${r['asOf']}.']);
}

/// What every job earned and cost.
OrbAnswer? parseJobProfit(Map<String, Object?> r) {
  final totals = _map(r['totals']);
  if (totals == null) return null;
  final shown = r['stockCostShown'] == true;
  final rows = <AnswerRow>[
    for (final j in _list(r['rows']))
      AnswerRow('${j['description']}${j['status'] == 'done' ? '' : ' (open)'}', _r(j['incomeMinor']), sources: <AnswerRow>[
        AnswerRow('Invoiced, before VAT', _r(j['incomeMinor'])),
        AnswerRow('Materials bought', _r(j['expensesMinor'])),
        if (shown) AnswerRow('Stock issued', _r(j['stockCostMinor'])),
        if (_int(j['labourMinutes']) > 0) AnswerRow('Labour (${_int(j['labourMinutes'])} min logged)', _r(j['labourMinor'])),
      ]),
  ];
  return OrbAnswer('Profit by job', <AnswerView>[AnswerView('By job', shown ? 'Profit ${_r(totals['profitMinor'])} on ${_r(totals['incomeMinor'])} invoiced' : 'Invoiced ${_r(totals['incomeMinor'])} before VAT', rows)], <String>[if (!shown) 'Costs and profit are left out: this member may not see what stock cost.']);
}

/// This period against the one before: the engine's own sentences are the notes.
OrbAnswer? parseChange(Map<String, Object?> r) {
  final cur = _map(_map(r['current'])?['totals']), prev = _map(_map(r['previous'])?['totals']);
  if (cur == null || prev == null) return null;
  AnswerRow row(String label, String key) => AnswerRow(label, _r(cur[key]), sources: <AnswerRow>[AnswerRow('The period before', _r(prev[key]))]);
  return OrbAnswer('This period against the one before', <AnswerView>[
    AnswerView('Figures', 'Profit ${_r(cur['profitMinor'])} (before: ${_r(prev['profitMinor'])})', <AnswerRow>[row('Income', 'incomeMinor'), row('Cost of sales', 'costOfSalesMinor'), row('Expenses', 'expensesMinor'), row('Profit', 'profitMinor')]),
  ], <String>[for (final f in _list(r['findings'])) if ('${f['statement'] ?? ''}'.isNotEmpty) '${f['statement']}']);
}

/// Month by month, oldest first.
OrbAnswer? parseMonthly(Map<String, Object?> r) {
  final months = _list(r['months']);
  if (months.isEmpty) return null;
  final rows = <AnswerRow>[
    for (final m in months) AnswerRow('${m['month']}', _r(m['profitMinor']), sources: <AnswerRow>[AnswerRow('Income', _r(m['incomeMinor'])), AnswerRow('Cost of sales', _r(m['costOfSalesMinor'])), AnswerRow('Expenses', _r(m['expensesMinor']))]),
  ];
  return OrbAnswer('Month by month', <AnswerView>[AnswerView('Profit', 'Profit for the last ${months.length} months', rows)], const <String>[]);
}
