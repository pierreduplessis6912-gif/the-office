// How is business (docs/decisions/insight.md): one page in place of a report for each question. Pierre, 2026-12-29: the reports were "flat and not really business intelligence thats intuitive". It opens with the answer in words; the question itself is made of words that can be tapped; a month, a name or a reason is tapped to go into it; the records behind every
// figure open from here; and the same page lets an owner ask what if. Talking and tapping change the same page: the orb's answer to a question about the business lands here (PageTag.ask). No figure is worked out in the app.
import 'package:flutter/material.dart';

import '../../core/office_theme.dart';
import '../../core/ui/same_sort_page.dart';
import '../../core/orb_answer.dart';
import '../../core/page_scope.dart';
import '../../core/plain_words.dart';
import '../../core/ui/crumb.dart';
import '../../core/ui/drill_sheet.dart' show DrillAction;
import '../../core/ui/segments.dart';
import '../../core/ui/found_list.dart' show FoundDoor;
import '../../data/finder.dart';
import '../../data/insight.dart';
import '../../data/orb_asker.dart';
import '../../engine/engine_api.dart';
import 'insight_charts.dart';
import 'month_graph.dart';
import 'insight_choose.dart';
import 'insight_what_if.dart';
import 'worth_knowing.dart';

class InsightPage extends StatefulWidget {
  const InsightPage({super.key, required this.api, required this.door, this.start, this.lists, this.from = 'Back'});
  final EngineApi api;
  final FoundDoor door;

  /// The question it opens with; without one, what was kept over the last twelve months.
  final InsightAsk? start;

  /// The older lists that can be printed.
  final WidgetBuilder? lists;
  final String from;

  @override
  State<InsightPage> createState() => _InsightPageState();
}

class _InsightPageState extends State<InsightPage> {
  final ScrollController _scroll = ScrollController();
  final List<InsightAnswer> _back = <InsightAnswer>[];
  InsightAnswer? _now;

  /// The months around a single one that is looked at.
  List<InsightRow> _year = const <InsightRow>[];
  InsightAsk? _failed;
  String? _problem;
  bool _busy = false;
  int _turn = 0;

  @override
  void initState() {
    super.initState();
    _open();
  }

  @override
  void dispose() {
    _scroll.dispose();
    super.dispose();
  }

  Future<(InsightAnswer?, String?)> _read(InsightAsk ask) async {
    try {
      final r = await widget.api.read(ask.path), b = r.body, m = b is Map ? b : const <Object?, Object?>{};
      final a = r.status == 200 ? readInsight(m['result']) : null;
      return (a, a != null ? null : (m['message'] is String ? m['message']! as String : 'This could not be read just now.'));
    } catch (_) {
      return (null, 'This could not be read just now. Check your signal and try again.');
    }
  }

  /// What was kept says nothing before a job is finished with its costs in, and is not for everybody: then it opens on sales.
  Future<void> _open() async {
    final start = widget.start;
    if (start != null) {
      await _go(start);
      return;
    }
    setState(() => _busy = true);
    var (a, why) = await _read(const InsightAsk.kept());
    if (a == null || a.count == 0) {
      final (s, _) = await _read(const InsightAsk.kept().but(const <String, String?>{'look': 'sales'}));
      if (s != null && (a == null || s.count > 0)) a = s;
    }
    if (mounted) setState(() { _now = a; _problem = a == null ? why : null; _failed = a == null ? const InsightAsk.kept() : null; _busy = false; });
  }

  bool _single(InsightAsk a) => a.door == InsightDoor.ask && a.by == 'month' && (a['from'] ?? '').length == 10 && a['from']!.substring(0, 7) == (a['to'] ?? '').padRight(7).substring(0, 7);

  Future<bool> _go(InsightAsk ask) async {
    final turn = ++_turn;
    setState(() { _busy = true; _problem = null; });
    final (a, why) = await _read(ask);
    if (!mounted || turn != _turn) return false;
    if (a == null) {
      setState(() { _busy = false; _problem = why; _failed = ask; });
      return false;
    }
    var year = _year;
    if (_single(a.ask)) {
      final (y, _) = await _read(a.ask.but(const <String, String?>{'period': 'last_twelve_months'}));
      if (!mounted || turn != _turn) return false;
      year = y?.rows ?? const <InsightRow>[];
    }
    final was = _now;
    setState(() {
      if (was != null && was.ask.path != a.ask.path && a.ask.door != InsightDoor.whatIf || was != null && was.ask.door != a.ask.door) _back.add(was);
      _now = InsightAnswer(ask: InsightAsk(a.ask.door, a.ask.with_, names: <String, String>{...ask.names, ...a.ask.names, if (ask['period'] != null) 'period': periodWords[ask['period']] ?? ''}), says: a.says, notes: a.notes, alike: a.alike, rows: a.rows, because: a.because, records: a.records, recordCount: a.recordCount, count: a.count, differenceMinor: a.differenceMinor, compared: a.compared, suppliers: a.suppliers, supplierRows: a.supplierRows, over: a.over, overDays: a.overDays, reallyMinor: a.reallyMinor, wouldMinor: a.wouldMinor);
      _year = year;
      _busy = false;
    });
    if (_scroll.hasClients && a.ask.door != InsightDoor.whatIf) _scroll.jumpTo(0);
    return true;
  }

  void _goBack() => setState(() { _now = _back.removeLast(); _problem = null; if (!_single(_now!.ask)) _year = const <InsightRow>[]; });

  /// Said on this page: an answer about the business changes the page; anything else is answered as everywhere.
  Future<OrbAnswer?> _ask(String sentence, String? previous) async {
    final got = await OrbAsker.at(widget.api, const <String, Object?>{'kind': 'room', 'key': 'insights'}).ask(sentence, previous), see = got?.see?.insight;
    if (!mounted || got?.title == worthKnowing || see is! InsightAsk || !await _go(see)) return got;   // what stands out is said, not gone into, until Show me
    return OrbAnswer('How is business', const <AnswerView>[], <String>[_now!.says.join(' ')], onPage: true);
  }

  // ---- the words of the question ----
  Future<void> _change(String part, String title, List<(String, String)> from) async {
    final a = _now!.ask, v = await chooseOne<String>(context, title, from, at: a[part]);
    if (v != null) await _go(a.but(<String, String?>{part: v}));
  }

  Widget _word(String part, String words, VoidCallback onTap) => ActionChip(key: Key('insight-$part'), label: Text(words), onPressed: _busy ? null : onTap);
  Widget _off(String part, String words) => InputChip(key: Key('insight-off-$part'), label: Text(words), backgroundColor: OfficeColors.chosen, onDeleted: _busy ? null : () => _go(_now!.ask.but(<String, String?>{part: null})), deleteButtonTooltipMessage: 'Take $words off');

  String _when(InsightAsk a) => (a.names['period'] ?? '').isNotEmpty ? a.names['period']! : datesInShort(a['from'] ?? '', a['to'] ?? '');
  List<(String, String)> get _periods => <(String, String)>[for (final e in periodWords.entries) (e.key, '${e.value[0].toUpperCase()}${e.value.substring(1)}')];

  List<Widget> _words(InsightAnswer n) {
    final a = n.ask;
    if (a.door == InsightDoor.suppliers) {
      return <Widget>[
        _word('supplierId', n.suppliers[0], () => _supplier('supplierId')),
        _word('otherId', 'against ${n.suppliers[1]}', () => _supplier('otherId')),
        _word('period', _when(a), () => _change('period', 'Over how long?', _periods)),
        if (a['words'] != null) _off('words', 'only ${a['words']}'),
      ];
    }
    return <Widget>[
      _word('look', lookWords[a.look] ?? a.look, () => _change('look', 'What do you want to see?', <(String, String)>[for (final e in lookWords.entries) (e.key, e.value)])),
      _word('by', splitWords[a.by] ?? a.by, () => _change('by', 'Split it how?', <(String, String)>[for (final s in canSplit[a.look] ?? const <String>['month']) if (a['words'] == null || s != 'installer') (s, splitWords[s] ?? s)])),
      _word('period', _when(a), () => _change('period', 'When?', _periods)),
      _word('against', a['against'] == 'year_before' ? 'against a year before' : 'against the time before', () => _change('against', 'Against what?', const <(String, String)>[('before', 'The time straight before'), ('year_before', 'The same time a year before')])),
      if (a['partyId'] != null) _off('partyId', 'only ${a.names['customer'] ?? 'one customer'}'),
      if (a['installerId'] != null) _off('installerId', 'only ${a.names['installer'] ?? 'one person'}'),
      if (a['words'] != null) _off('words', 'only ${a['words']}'),
    ];
  }

  // ---- going further ----
  Future<void> _supplier(String part) async {
    final a = _now!.ask, other = a[part == 'supplierId' ? 'otherId' : 'supplierId'], l = await peopleOf(widget.api, 'supplier');
    if (!mounted) return;
    final id = await chooseOne<int>(context, part == 'supplierId' ? 'Which supplier?' : 'Against which?', <(int, String)>[for (final s in l) if ('${s.$1}' != other) s], at: int.tryParse(a[part] ?? ''));
    if (id != null) await _go(a.but(<String, String?>{part: '$id'}));
  }

  Future<void> _twoSuppliers() async {
    final l = await peopleOf(widget.api, 'supplier');
    if (!mounted) return;
    if (l.length < 2) return setState(() => _problem = 'There are not two suppliers on your books to compare yet.');
    final one = await chooseOne<int>(context, 'Which supplier?', l);
    if (one == null || !mounted) return;
    final two = await chooseOne<int>(context, 'Against which?', <(int, String)>[for (final s in l) if (s.$1 != one) s]);
    if (two != null) await _go(InsightAsk(InsightDoor.suppliers, <String, String>{'supplierId': '$one', 'otherId': '$two', 'period': 'last_two_years'}));
  }

  Future<void> _best() async {
    final v = await chooseOne<String>(context, 'Best how?', const <(String, String)>[('kept', 'Leaves me the most'), ('sales', 'Brings in the most'), ('days_to_pay', 'Pays the quickest')]);
    if (v != null) await _go(InsightAsk(InsightDoor.ask, <String, String>{'look': v, 'by': 'customer', 'period': 'last_twelve_months'}));
  }

  void _month(String at) {
    final a = _now!.ask;
    if (_single(a) && a['from']!.startsWith(at)) { _go(a.but(const <String, String?>{'period': 'last_twelve_months'})); return; }
    final y = int.parse(at.substring(0, 4)), m = int.parse(at.substring(5, 7)), end = DateTime(y, m + 1, 0), last = DateTime.now(), to = end.isAfter(last) && last.year == y && last.month == m ? last : end;
    _go(a.but(<String, String?>{'by': 'month', 'from': '$at-01', 'to': '$at-${'${to.day}'.padLeft(2, '0')}'}));
  }

  void _row(InsightRow r) {
    final a = _now!.ask;
    switch (a.by) {
      case 'customer' when r.id != null: _go(a.but(<String, String?>{'partyId': '${r.id}', 'by': 'month'}, named: <String, String>{'customer': r.name}));
      case 'installer' when r.id != null: _go(a.but(<String, String?>{'installerId': '${r.id}', 'by': 'month'}, named: <String, String>{'installer': r.name}));
      case 'product': _go(a.but(<String, String?>{'words': r.name.length > 80 ? r.name.substring(0, 80) : r.name, 'by': 'month'}));
    }
  }

  /// What a person says is the same counts from then on, so the comparison is asked again on the way back.
  Future<void> _alike(InsightAnswer n) async {
    await Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => SameSortPage(api: widget.api, between: (n.ask['supplierId'] ?? '', n.ask['otherId'] ?? ''))));
    if (mounted) await _go(n.ask);
  }

  Widget _title(String t) => Padding(padding: const EdgeInsets.only(top: 28, bottom: 6), child: Text(t, style: officeFigure(size: 19)));

  List<Widget> _picture(InsightAnswer n) {
    final a = n.ask;
    if (a.door == InsightDoor.suppliers) return n.over.length == 2 && n.overDays.length > 1 ? <Widget>[const SizedBox(height: 10), TwoLines(over: n.over, days: n.overDays, names: n.suppliers)] : const <Widget>[];
    if (a.by == 'month') {
      final one = _single(a), rows = one && _year.isNotEmpty ? _year : n.rows;
      if (rows.length < 2 && !one) return const <Widget>[];
      const looks = <String>['kept', 'sales', 'margin'];
      return <Widget>[
        const SizedBox(height: 18),
        MonthGraph(rows: rows, chosen: one ? a['from']!.substring(0, 7) : null, onMonth: _month, title: lookWords[a.look] ?? a.look, lessIsBetter: a.look == 'days_to_pay'),
        Padding(padding: const EdgeInsets.only(top: 8), child: Text('Slide along the line. The light one is ${a['against'] == 'year_before' || rows.length == 12 ? 'the same month a year before' : 'the time before'}.', style: const TextStyle(fontSize: 14, color: OfficeColors.quiet))),
        if (looks.contains(a.look)) Padding(padding: const EdgeInsets.only(top: 12), child: Segments(keys: 'insight-kind', names: const <String>['Kept', 'Sales', 'Of each rand'], at: looks.indexOf(a.look), onPick: (i) { if (!_busy && looks[i] != a.look) _go(a.but(<String, String?>{'look': looks[i]})); })),
      ];
    }
    final unit = switch (a.look) { 'quotes_won' => ('quote', 'quotes'), 'days_to_pay' => ('invoice', 'invoices'), 'sales' => ('line', 'lines'), _ => a.by == 'product' ? ('time', 'times') : ('job', 'jobs') };
    return <Widget>[const SizedBox(height: 6), SplitBars(rows: n.rows, unit: unit, onRow: a.by == 'quote_size' ? null : _row), if (n.compared != null) Padding(padding: const EdgeInsets.only(top: 6), child: Text('Dark mark: ${n.compared}.${a.by == 'quote_size' ? '' : ' Tap one to go into it.'}', style: const TextStyle(fontSize: 13, color: OfficeColors.quiet)))];
  }

  List<Widget> _next(InsightAnswer n) {
    final last = monthName('${DateTime(DateTime.now().year, DateTime.now().month - 1).toIso8601String().substring(0, 7)}-01');
    final all = <(String, String, VoidCallback)>[
      ('why', 'What happened in $last?', () => _go(const InsightAsk(InsightDoor.ask, <String, String>{'look': 'kept', 'by': 'month', 'period': 'last_month'}))),
      ('dream', 'What if?', () => _go(const InsightAsk(InsightDoor.whatIf, <String, String>{'period': 'last_twelve_months'}))),
      ('best', 'Who is my best customer?', _best),
      ('pay', 'Who takes longest to pay?', () => _go(const InsightAsk(InsightDoor.ask, <String, String>{'look': 'days_to_pay', 'by': 'customer', 'period': 'last_twelve_months'}))),
      ('lose', 'Which quotes do we lose?', () => _go(const InsightAsk(InsightDoor.ask, <String, String>{'look': 'quotes_won', 'by': 'quote_size', 'period': 'last_twelve_months'}))),
      ('two', 'One supplier against another', _twoSuppliers),
    ];
    return <Widget>[_title('Ask it something'), Wrap(spacing: 8, runSpacing: 4, children: [for (final (k, words, go) in all) ActionChip(key: Key('insight-next-$k'), label: Text(words), onPressed: _busy ? null : go)])];
  }

  List<Widget> _behind(InsightAnswer n) => n.records.isEmpty ? const <Widget>[] : <Widget>[
        _title(n.ask.look == 'quotes_won' ? 'The quotes behind this' : n.ask.look == 'days_to_pay' ? 'The invoices behind this' : n.ask.look == 'sales' ? 'What was sold' : 'The jobs behind this'),
        for (final (i, r) in n.records.indexed)
          InkWell(
            key: Key('insight-record-$i'),
            onTap: () => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => widget.door(FoundRecord(kind: r.kind, id: r.id, title: r.title)))),
            child: Container(
              padding: const EdgeInsets.symmetric(vertical: 10),
              decoration: const BoxDecoration(border: Border(bottom: BorderSide(color: OfficeColors.line))),
              child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [Text(r.title, style: const TextStyle(fontSize: 15, color: OfficeColors.ink)), Text(r.who, style: const TextStyle(fontSize: 13, color: OfficeColors.quiet))])),
                const SizedBox(width: 12),
                Column(crossAxisAlignment: CrossAxisAlignment.end, children: [Text(wholeRand(r.minor), style: const TextStyle(fontSize: 15, color: OfficeColors.ink)), Text(dayWords(r.on), style: const TextStyle(fontSize: 13, color: OfficeColors.quiet))]),
              ]),
            ),
          ),
        if (n.recordCount > n.records.length) Padding(padding: const EdgeInsets.only(top: 6), child: Text('The first ${n.records.length} of ${n.recordCount}.', style: const TextStyle(fontSize: 13, color: OfficeColors.quiet))),
      ];

  List<Widget> _body(InsightAnswer n) {
    final a = n.ask, diff = n.differenceMinor, more = n.says.skip(1).where((s) => n.because.isEmpty || !s.startsWith('The largest part')).join(' ');
    return <Widget>[
      if (n.says.isNotEmpty) Text(plain(n.says.first), key: const Key('insight-says'), style: officeFigure(size: n.says.first.length > 110 ? 21 : 25).copyWith(height: 1.2)),
      if (more.isNotEmpty) Padding(padding: const EdgeInsets.only(top: 10), child: Text(plain(more), key: const Key('insight-more'), style: const TextStyle(fontSize: 16, height: 1.4, color: OfficeColors.ink))),
      if (n.alike > 0) Padding(padding: const EdgeInsets.only(top: 14), child: OutlinedButton(key: const Key('insight-alike'), style: OutlinedButton.styleFrom(minimumSize: const Size.fromHeight(50)), onPressed: _busy ? null : () => _alike(n), child: Text(n.alike == 1 ? 'One thing looks alike: is it the same?' : '${n.alike} things look alike: are they the same?'))),
      if (a.door == InsightDoor.whatIf) WhatIf(key: const Key('what-if'), api: widget.api, answer: n, busy: _busy, onAsk: _go) else ...[
        const SizedBox(height: 12),
        Wrap(spacing: 8, runSpacing: 2, children: _words(n)),
        ..._picture(n),
      ],
      if (n.because.isNotEmpty && diff != null) ...[
        _title('Why it is ${wholeRand(diff.abs())} ${diff < 0 ? 'down' : 'up'}'),
        ReasonBars(reasons: n.because, onReason: (r) => _go(a.but(<String, String?>{'partyId': '${r.partyId}', 'by': 'month', 'period': 'last_twelve_months'}, named: <String, String>{'customer': r.customer ?? ''}))),
        const Padding(padding: EdgeInsets.only(top: 6), child: Text('These add up to the whole difference.', style: TextStyle(fontSize: 13, color: OfficeColors.quiet))),
      ],
      if (n.supplierRows.isNotEmpty) ...[
        _title('Product by product'),
        for (final (i, s) in n.supplierRows.indexed)
          InkWell(
            key: Key('insight-product-$i'),
            onTap: a['words'] != null ? null : () => _go(a.but(<String, String?>{'words': s.name.length > 80 ? s.name.substring(0, 80) : s.name})),
            child: Container(
              padding: const EdgeInsets.symmetric(vertical: 10),
              decoration: const BoxDecoration(border: Border(bottom: BorderSide(color: OfficeColors.line))),
              child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                Text(s.name, style: const TextStyle(fontSize: 15, color: OfficeColors.ink)),
                Text('${s.percent[0].round()}c and ${s.percent[1].round()}c of each rand · ${s.better == null ? 'the same' : '${n.suppliers[s.better!]} by ${wholeRand(s.byMinor)}'}', style: const TextStyle(fontSize: 13, color: OfficeColors.quiet)),
              ]),
            ),
          ),
      ],
      ..._next(n),
      ..._behind(n),
      if (n.notes.isNotEmpty) ...[_title('How this is worked out'), for (final t in n.notes) Padding(padding: const EdgeInsets.only(bottom: 6), child: Text(plain(t), style: const TextStyle(fontSize: 14, height: 1.4, color: OfficeColors.quiet)))],
      if (widget.lists != null) Padding(padding: const EdgeInsets.only(top: 18), child: DrillAction('The older lists, to print', key: const Key('insight-lists'), onTap: () => Navigator.of(context).push(MaterialPageRoute<void>(builder: widget.lists!)))),
    ];
  }

  @override
  Widget build(BuildContext context) {
    final n = _now;
    return PageTag(
      kind: 'room',
      label: 'how business is doing',
      scope: const <String, Object?>{'kind': 'room', 'key': 'insights'},
      ask: _ask,
      questions: const <OrbQuestion>[OrbQuestion('why', 'Why was last month better or worse?'), OrbQuestion('dream', 'What if I charge 5% more?')],
      child: Scaffold(
        backgroundColor: OfficeColors.daylight,
        body: SafeArea(
          child: ListView(controller: _scroll, padding: const EdgeInsets.fromLTRB(20, 12, 20, 100), children: [
            Row(children: [
              Expanded(child: Crumb(path: <String>[widget.from, 'How is business'], onBack: (_) => Navigator.of(context).maybePop())),
              if (_back.isNotEmpty) TextButton(key: const Key('insight-back'), onPressed: _goBack, child: const Text('Undo')),
            ]),
            SizedBox(height: 14, child: _busy && n != null ? const Align(alignment: Alignment.topCenter, child: LinearProgressIndicator(minHeight: 2, color: OfficeColors.act, backgroundColor: OfficeColors.line)) : null),
            if (_problem != null) ...[
              Text(plain(_problem!), key: const Key('insight-problem'), style: const TextStyle(fontSize: 16, height: 1.4, color: OfficeColors.care)),
              if (_failed != null && n == null) Align(alignment: Alignment.centerLeft, child: TextButton(onPressed: () => _go(_failed!), child: const Text('Try again'))),
              const SizedBox(height: 16),
            ],
            if (widget.start == null && _back.isEmpty && n != null) WorthKnowing(api: widget.api, onShow: _go),
            if (n != null) ..._body(n) else if (_busy) const Padding(padding: EdgeInsets.only(top: 80), child: Center(child: CircularProgressIndicator())),
          ]),
        ),
      ),
    );
  }
}
