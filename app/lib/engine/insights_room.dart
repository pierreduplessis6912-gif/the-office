// The insights room: what customers owe by age, what the business owes by age, and what each job earned and cost. READ ONLY: every figure is worked out by the engine from the books' own records (the governed measures) and is only formatted
// here. Each section can say how its figure is defined (the engine's own wording), and each row opens the invoice, bill or document behind it. A section the member may not read is simply not shown; an unreadable one says so.
import 'package:flutter/material.dart';

import '../core/plain_words.dart';
import '../slice_model.dart' show randFromMinor;
import 'engine_api.dart';
import 'print_button.dart';
import 'record_page.dart';

const _buckets = <String, String>{'notDue': 'Not due yet', 'd1to30': '1 to 30 days late', 'd31to60': '31 to 60 days late', 'd61to90': '61 to 90 days late', 'over90': 'Over 90 days late'};
const _bucketColours = <String, Color>{'notDue': Color(0xFF2E7D32), 'd1to30': Color(0xFFF9A825), 'd31to60': Color(0xFFEF6C00), 'd61to90': Color(0xFFD84315), 'over90': Color(0xFF8A4B08)};

class InsightsRoom extends StatefulWidget {
  final EngineApi api;
  const InsightsRoom({super.key, required this.api});

  @override
  State<InsightsRoom> createState() => _InsightsRoomState();
}

class _InsightsRoomState extends State<InsightsRoom> {
  Map<String, Object?>? _owed, _owe, _jobs, _change, _trend;
  final Set<String> _denied = <String>{};
  final Set<String> _failed = <String>{};
  Map<String, String> _definitions = <String, String>{};
  bool _loading = true;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<Map<String, Object?>?> _get(String key, String path) async {
    try {
      final r = await widget.api.read(path);
      if (r.status == 403) {
        _denied.add(key);
        return null;
      }
      final b = r.body;
      if (r.status == 200 && b is Map && b['status'] == 'ok' && b['result'] is Map) return Map<String, Object?>.from(b['result'] as Map);
    } catch (_) {
      // fall through to failed
    }
    _failed.add(key);
    return null;
  }

  Future<void> _load() async {
    final change = await _get('change', '/engine/reports/change');
    final trend = await _get('trend', '/engine/reports/monthly?months=6');
    final owed = await _get('owed', '/engine/reports/aged-receivables');
    final owe = await _get('owe', '/engine/reports/aged-payables');
    final jobs = await _get('jobs', '/engine/reports/job-profit');
    final defs = <String, String>{};
    final m = await _get('defs', '/engine/measures');
    if (m != null && m['measures'] is List) {
      for (final x in m['measures'] as List) {
        if (x is Map && x['id'] is String && x['definition'] is String) defs[x['id'] as String] = x['definition'] as String;
      }
    }
    if (!mounted) return;
    setState(() {
      _change = change;
      _trend = trend;
      _owed = owed;
      _owe = owe;
      _jobs = jobs;
      _definitions = defs;
      _loading = false;
    });
  }

  List<Map<String, Object?>> _rows(Object? v) => v is List ? [for (final x in v) if (x is Map) Map<String, Object?>.from(x)] : <Map<String, Object?>>[];
  int _n(Object? v) => v is int ? v : 0;
  String _m(Object? v) => v is int ? randFromMinor(v) : '';

  Widget _heading(String text, List<String> measureIds, {Key? infoKey, String? report}) => Padding(
        padding: const EdgeInsets.only(top: 20, bottom: 6),
        child: Row(children: [
          Expanded(child: Text(text, style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w600))),
          if (report != null) PrintButton(key: Key('print-$report'), api: widget.api, ask: printAsk(report: report)),
          IconButton(
            key: infoKey,
            tooltip: 'How is this worked out?',
            icon: const Icon(Icons.info_outline, size: 20),
            onPressed: () => showDialog<void>(
              context: context,
              builder: (ctx) => AlertDialog(
                title: const Text('How this is worked out'),
                content: SingleChildScrollView(child: Text([for (final id in measureIds) if (_definitions[id] != null) _definitions[id]!].join('\n\n'))),
                actions: [TextButton(onPressed: () => Navigator.of(ctx).pop(), child: const Text('Close'))],
              ),
            ),
          ),
        ]),
      );

  void _open(int id) => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => RecordPage(api: widget.api, kind: 'document', id: id)));

  /// One bar showing how the total splits by age, with the figure for each age under it.
  List<Widget> _ageBlock(Map<String, Object?> data, String keyPrefix) {
    final b = data['buckets'] is Map ? Map<String, Object?>.from(data['buckets'] as Map) : <String, Object?>{};
    final total = _n(data['totalMinor']);
    final out = <Widget>[
      Text(_m(total), key: Key('$keyPrefix-total'), style: const TextStyle(fontSize: 26, fontWeight: FontWeight.w600)),
      const SizedBox(height: 8),
    ];
    if (total > 0) {
      out.add(ClipRRect(
        borderRadius: BorderRadius.circular(4),
        child: SizedBox(height: 14, child: Row(children: [for (final k in _buckets.keys) if (_n(b[k]) > 0) Expanded(flex: _n(b[k]), child: Container(color: _bucketColours[k]))])),
      ));
    }
    for (final e in _buckets.entries) {
      if (_n(b[e.key]) == 0) continue;
      out.add(Padding(
        padding: const EdgeInsets.symmetric(vertical: 3),
        child: Row(children: [
          Container(width: 10, height: 10, decoration: BoxDecoration(color: _bucketColours[e.key], shape: BoxShape.circle)),
          const SizedBox(width: 8),
          Expanded(child: Text(e.value)),
          Text(_m(b[e.key]), key: Key('$keyPrefix-${e.key}')),
        ]),
      ));
    }
    for (final r in _rows(data['rows'])) {
      final items = _rows(r['items']);
      out.add(ExpansionTile(
        key: Key('$keyPrefix-party-${r['partyId']}'),
        tilePadding: EdgeInsets.zero,
        title: Text('${r['partyName']}'),
        trailing: Text(_m(r['totalMinor']), style: const TextStyle(fontWeight: FontWeight.w600)),
        children: [
          for (final it in items)
            ListTile(
              key: Key('$keyPrefix-doc-${(it['ref'] as Map)['id']}'),
              dense: true,
              contentPadding: const EdgeInsets.only(left: 12),
              title: Text('${it['number'] == null ? 'Document' : '#${it['number']}'} · ${_m(it['outstandingMinor'])}'),
              subtitle: Text(plain(_n(it['daysLate']) == 0 ? 'Due ${it['dueOn']}${it['dueRecorded'] == true ? '' : ' (30 days after issue)'}' : '${it['daysLate']} days late · due ${it['dueOn']}${it['dueRecorded'] == true ? '' : ' (30 days after issue)'}')),
              trailing: const Icon(Icons.chevron_right),
              onTap: () => _open((it['ref'] as Map)['id'] as int),
            ),
        ],
      ));
    }
    return out;
  }

  Widget _changeBlock(Map<String, Object?> d) {
    final cur = d['current'] is Map ? Map<String, Object?>.from(d['current'] as Map) : <String, Object?>{};
    final prev = d['previous'] is Map ? Map<String, Object?>.from(d['previous'] as Map) : <String, Object?>{};
    final ct = cur['totals'] is Map ? Map<String, Object?>.from(cur['totals'] as Map) : <String, Object?>{};
    final pt = prev['totals'] is Map ? Map<String, Object?>.from(prev['totals'] as Map) : <String, Object?>{};
    final ch = d['change'] is Map ? Map<String, Object?>.from(d['change'] as Map) : <String, Object?>{};
    Widget row(String label, String key, String change) {
      final c = ch[change] is Map ? Map<String, Object?>.from(ch[change] as Map) : <String, Object?>{};
      final up = c['direction'] == 'up';
      final down = c['direction'] == 'down';
      // for costs a rise is not good news, for income and profit it is: only the arrow is shown, the colour is left neutral
      final arrow = up ? 'up' : (down ? 'down' : '');
      return Padding(
        padding: const EdgeInsets.symmetric(vertical: 4),
        child: Row(children: [
          Expanded(child: Text(label)),
          Text(_m(ct[key]), key: Key('change-$key'), style: const TextStyle(fontWeight: FontWeight.w600)),
          SizedBox(width: 110, child: Text('$arrow ${c['percent'] is int ? '${(c['percent'] as int).abs()}%' : _m((c['amountMinor'] as int? ?? 0).abs())}', textAlign: TextAlign.right, style: const TextStyle(color: Color(0xFF6B625B)))),
        ]),
      );
    }
    return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      Text(plain('${cur['from']} to ${cur['to']}, against ${prev['from']} to ${prev['to']}'), style: const TextStyle(color: Color(0xFF6B625B), fontSize: 12)),
      row('Income', 'incomeMinor', 'income'),
      row('Cost of sales', 'costOfSalesMinor', 'costOfSales'),
      row('Expenses', 'expensesMinor', 'expenses'),
      row('Profit', 'profitMinor', 'profit'),
      Text('Before: income ${_m(pt['incomeMinor'])}, profit ${_m(pt['profitMinor'])}', style: const TextStyle(color: Color(0xFF6B625B), fontSize: 12)),
      const SizedBox(height: 6),
      for (final f in _rows(d['findings'])) Padding(padding: const EdgeInsets.symmetric(vertical: 2), child: Text('${f['statement']}', style: const TextStyle(fontSize: 13))),
      if (d['notEstablished'] is List) Padding(padding: const EdgeInsets.only(top: 6), child: Text('Not known from the books: ${(d['notEstablished'] as List).join(' ')}', key: const Key('change-not-established'), style: const TextStyle(fontSize: 12, color: Color(0xFF6B625B)))),
    ]);
  }

  Widget _trendBlock(Map<String, Object?> d) {
    final months = _rows(d['months']);
    var top = 1;
    for (final m in months) {
      if (_n(m['incomeMinor']) > top) top = _n(m['incomeMinor']);
      if (_n(m['expensesMinor']) + _n(m['costOfSalesMinor']) > top) top = _n(m['expensesMinor']) + _n(m['costOfSalesMinor']);
    }
    return Column(children: [
      for (final m in months)
        Padding(
          padding: const EdgeInsets.symmetric(vertical: 4),
          child: Row(children: [
            SizedBox(width: 62, child: Text('${m['month']}', style: const TextStyle(fontSize: 12))),
            Expanded(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                LayoutBuilder(builder: (_, c) => Container(key: Key('trend-income-${m['month']}'), height: 8, width: c.maxWidth * _n(m['incomeMinor']) / top, color: const Color(0xFF2E7D32))),
                const SizedBox(height: 2),
                LayoutBuilder(builder: (_, c) => Container(height: 8, width: c.maxWidth * (_n(m['expensesMinor']) + _n(m['costOfSalesMinor'])) / top, color: const Color(0xFFB0B0B8))),
              ]),
            ),
            SizedBox(width: 92, child: Text(_m(m['profitMinor']), key: Key('trend-profit-${m['month']}'), textAlign: TextAlign.right, style: TextStyle(fontWeight: FontWeight.w600, color: _n(m['profitMinor']) < 0 ? const Color(0xFF8A4B08) : null))),
          ]),
        ),
      const Align(alignment: Alignment.centerLeft, child: Text('Green is income, grey is costs, the figure is profit.', style: TextStyle(fontSize: 12, color: Color(0xFF6B625B)))),
    ]);
  }

  Widget _jobBlock(Map<String, Object?> data) {
    final rows = _rows(data['rows']);
    final shown = data['stockCostShown'] == true;
    final totals = data['totals'] is Map ? Map<String, Object?>.from(data['totals'] as Map) : <String, Object?>{};
    if (rows.isEmpty) return const Text('No jobs yet.', key: Key('insights-no-jobs'));
    return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      if (shown) Text('Profit so far ${_m(totals['profitMinor'])} on ${_m(totals['incomeMinor'])} invoiced', key: const Key('insights-jobs-total'), style: const TextStyle(fontWeight: FontWeight.w600)),
      if (!shown) const Text('Costs are not shown to you, so profit is not worked out.', key: Key('insights-jobs-hidden'), style: TextStyle(color: Color(0xFF6B625B))),
      for (final r in rows)
        ExpansionTile(
          key: Key('insights-job-${r['jobId']}'),
          tilePadding: EdgeInsets.zero,
          title: Text('${r['description']}'),
          subtitle: Text('${r['partyName']}${r['status'] == 'done' ? ' · done' : ''}'),
          trailing: Column(mainAxisAlignment: MainAxisAlignment.center, crossAxisAlignment: CrossAxisAlignment.end, children: [
            Text(r['profitMinor'] is int ? _m(r['profitMinor']) : _m(r['incomeMinor']), style: TextStyle(fontWeight: FontWeight.w600, color: r['profitMinor'] is int && (r['profitMinor'] as int) < 0 ? const Color(0xFF8A4B08) : null)),
            if (r['costMinor'] == 0 && _n(r['incomeMinor']) > 0) const Text('no costs in yet', style: TextStyle(fontSize: 12, color: Color(0xFF6B625B))) else if (r['marginPercent'] is int) Text('${r['marginPercent']}% margin', style: const TextStyle(fontSize: 12, color: Color(0xFF6B625B))),
          ]),
          children: [
            _line('Invoiced (before VAT)', _m(r['incomeMinor'])),
            if (r['varianceToQuoteMinor'] is int) _line('Against the quote', '${(r['varianceToQuoteMinor'] as int) >= 0 ? '+' : ''}${_m(r['varianceToQuoteMinor'])}'),
            _line('Expenses (before VAT)', _m(r['expensesMinor'])),
            if (r['stockCostMinor'] is int) _line('Stock used, at cost', _m(r['stockCostMinor'])),
            if (r['labourMinor'] is int) _line('Labour (${_n(r['labourMinutes']) / 60} h)', _m(r['labourMinor'])) else if (_n(r['labourMinutes']) > 0) _line('Time logged', '${(_n(r['labourMinutes']) / 60).toStringAsFixed(1)} h'),
            for (final w in _rows(r['warnings'])) Padding(padding: const EdgeInsets.symmetric(vertical: 4, horizontal: 12), child: Text('${w['text']}', key: Key('insights-warning-${r['jobId']}'), style: const TextStyle(color: Color(0xFF8A4B08), fontSize: 13))),
            _line('Paid so far (with VAT)', _m(r['paidMinor'])),
            for (final d in _rows(r['documents']))
              ListTile(dense: true, contentPadding: const EdgeInsets.only(left: 12), title: Text('${d['kind']}'.replaceAll('_', ' ')), trailing: const Icon(Icons.chevron_right), onTap: () => _open(d['id'] as int)),
          ],
        ),
    ]);
  }

  Widget _line(String label, String value) => Padding(padding: const EdgeInsets.symmetric(vertical: 2, horizontal: 12), child: Row(children: [Expanded(child: Text(label, style: const TextStyle(color: Color(0xFF6B625B)))), Text(value)]));

  Widget _unreadable(String key) => Text('That could not be read just now.', key: Key('insights-$key-error'), style: const TextStyle(color: Color(0xFF8A4B08)));

  @override
  Widget build(BuildContext context) {
    if (_loading) return const Center(child: Text('Reading…'));
    final children = <Widget>[const Text('Insights', style: TextStyle(fontSize: 18, fontWeight: FontWeight.w600))];
    if (!_denied.contains('change')) {
      children
        ..add(_heading('This month against last', ['period_change'], infoKey: const Key('insights-info-change'), report: 'change'))
        ..add(_change == null ? _unreadable('change') : _changeBlock(_change!));
    }
    if (!_denied.contains('trend')) {
      children
        ..add(_heading('Month by month', ['monthly_trend'], infoKey: const Key('insights-info-trend'), report: 'monthly'))
        ..add(_trend == null ? _unreadable('trend') : _trendBlock(_trend!));
    }
    if (!_denied.contains('owed')) {
      children
        ..add(_heading('Owed to you', ['aged_receivables'], infoKey: const Key('insights-info-owed'), report: 'aged_receivables'))
        ..addAll(_owed == null ? [_unreadable('owed')] : _ageBlock(_owed!, 'owed'));
    }
    if (!_denied.contains('owe')) {
      children
        ..add(_heading('You owe', ['aged_payables'], infoKey: const Key('insights-info-owe'), report: 'aged_payables'))
        ..addAll(_owe == null ? [_unreadable('owe')] : _ageBlock(_owe!, 'owe'));
    }
    if (!_denied.contains('jobs')) {
      children
        ..add(_heading('What each job earned', ['job_income', 'job_cost', 'job_profit', 'job_margin'], infoKey: const Key('insights-info-jobs'), report: 'job_profit'))
        ..add(_jobs == null ? _unreadable('jobs') : _jobBlock(_jobs!));
    }
    if (children.length == 1) children.add(const Padding(padding: EdgeInsets.only(top: 12), child: Text('There is nothing here you may read.', key: Key('insights-none'))));
    return RefreshIndicator(onRefresh: _load, child: ListView(padding: const EdgeInsets.fromLTRB(20, 12, 20, 88), children: children));
  }
}
