// A question about the business, as the page asks it and as the engine answers it (docs/decisions/insight.md; GET /engine/insight/ask, suppliers and what-if). The page works out no figure: it names the question, draws what came back, and says the engine's own sentence. Pinned by app/test/insight_test.dart.
import '../core/orb_answer.dart';
import '../slice_model.dart' show randFromMinor;
import 'findings.dart' show findingsOf;

typedef Json = Map<String, Object?>;
Json _map(Object? v) => v is Map ? v.cast<String, Object?>() : const <String, Object?>{};
List<Json> _list(Object? v) => v is List ? <Json>[for (final x in v) if (x is Map) x.cast<String, Object?>()] : const <Json>[];
List<String> _lines(Object? v) => v is List ? <String>[for (final x in v) if (x is String) x] : const <String>[];
double? _num(Object? v) => v is num ? v.toDouble() : null;

enum InsightDoor { ask, suppliers, whatIf }

const Map<String, String> lookWords = <String, String>{'kept': 'What you kept', 'margin': 'Kept of each rand', 'sales': 'Sales', 'jobs': 'Jobs finished', 'quotes_won': 'Quotes that got a yes', 'days_to_pay': 'Days to pay'};
const Map<String, String> splitWords = <String, String>{'month': 'month by month', 'customer': 'by customer', 'product': 'by product', 'installer': 'by who did it', 'quote_size': 'by size of quote'};
const Map<String, String> periodWords = <String, String>{'this_month': 'this month', 'last_month': 'last month', 'last_three_months': 'the last 3 months', 'last_six_months': 'the last 6 months', 'last_twelve_months': 'the last 12 months', 'last_two_years': 'the last 2 years', 'this_year': 'this year'};

/// The ways each look can be split, as the engine has them (worker/src/engine/insight.ts CAN; tools/engine-insight.test.js holds the two together).
const Map<String, List<String>> canSplit = <String, List<String>>{'kept': <String>['month', 'customer', 'product', 'installer'], 'margin': <String>['month', 'customer', 'product', 'installer'], 'sales': <String>['month', 'customer', 'product'], 'jobs': <String>['month', 'customer', 'installer'], 'quotes_won': <String>['month', 'customer', 'quote_size'], 'days_to_pay': <String>['month', 'customer']};

const List<String> _months = <String>['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
String monthName(String at) => _months[(int.tryParse(at.length >= 7 ? at.substring(5, 7) : '') ?? 1).clamp(1, 12) - 1];
String _day(String iso) => '${int.tryParse(iso.length >= 10 ? iso.substring(8, 10) : '') ?? ''} ${monthName(iso).substring(0, 3)}';
bool _wholeMonth(String from, String to) => from.length == 10 && to.length == 10 && from.endsWith('-01') && from.substring(0, 7) == to.substring(0, 7) && DateTime(int.parse(to.substring(0, 4)), int.parse(to.substring(5, 7)), int.parse(to.substring(8, 10)) + 1).day == 1;

/// The dates in as few words as a button has room for.
String datesInShort(String from, String to) {
  if (from.length != 10 || to.length != 10) return '';
  if (_wholeMonth(from, to)) return '${monthName(from)} ${from.substring(0, 4)}';
  return from.substring(0, 4) == to.substring(0, 4) ? '${_day(from)} to ${_day(to)} ${to.substring(0, 4)}' : '${_day(from)} ${from.substring(0, 4)} to ${_day(to)} ${to.substring(0, 4)}';
}

/// One question: which of the three doors, and what goes with it. [names] are only for the buttons.
class InsightAsk {
  const InsightAsk(this.door, this.with_, {this.names = const <String, String>{}});
  const InsightAsk.kept() : this(InsightDoor.ask, const <String, String>{'look': 'kept', 'by': 'month', 'period': 'last_twelve_months'});
  final InsightDoor door;
  final Map<String, String> with_;
  final Map<String, String> names;

  String? operator [](String k) => with_[k];
  String get look => with_['look'] ?? 'kept';
  String get by => with_['by'] ?? 'month';

  /// The same question with something changed; null takes a part away. What no longer goes together is put right here, so a tap never makes a question the engine must refuse.
  InsightAsk but(Map<String, String?> change, {Map<String, String> named = const <String, String>{}}) {
    final w = Map<String, String>.of(with_);
    if (change.containsKey('period')) w..remove('from')..remove('to');
    if (change.containsKey('from')) w.remove('period');
    change.forEach((k, v) => v == null ? w.remove(k) : w[k] = v);
    if (door == InsightDoor.ask) {
      final l = w['look'] ?? 'kept';
      if (!<String>['kept', 'margin', 'jobs'].contains(l)) w.remove('installerId');
      if (!<String>['kept', 'margin', 'sales'].contains(l)) w.remove('words');
      if (!(canSplit[l] ?? const <String>['month']).contains(w['by'] ?? 'month')) w['by'] = l == 'quotes_won' ? 'quote_size' : 'month';
      if (w['words'] != null) {
        w.remove('installerId');
        if (w['by'] == 'installer') w['by'] = 'month';
      }
    }
    return InsightAsk(door, w, names: <String, String>{...names, ...named});
  }

  String get path => '/engine/insight/${door == InsightDoor.ask ? 'ask' : door == InsightDoor.suppliers ? 'suppliers' : 'what-if'}?${with_.entries.map((e) => '${e.key}=${Uri.encodeQueryComponent(e.value)}').join('&')}';
}

/// One line of a split. [value] is what is drawn, [text] what is read.
class InsightRow {
  const InsightRow({required this.name, required this.value, required this.text, required this.count, this.before, this.beforeText, this.change, this.id});
  final String name, text;
  final double? value, before;
  final String? beforeText, change;
  final int count;
  final int? id;
}

class InsightReason {
  const InsightReason(this.text, this.minor, {this.customer, this.partyId});
  final String text;
  final int minor;
  final String? customer;
  final int? partyId;
}

class InsightRecord {
  const InsightRecord(this.kind, this.id, this.title, this.who, this.on, this.minor);
  final String kind, title, who, on;
  final int id, minor;
}

class SupplierRow {
  const SupplierRow(this.name, this.percent, this.better, this.byMinor);
  final String name;
  final List<double> percent;
  final int? better;
  final int byMinor;
}

class InsightAnswer {
  const InsightAnswer({required this.ask, required this.says, this.notes = const <String>[], this.rows = const <InsightRow>[], this.because = const <InsightReason>[], this.records = const <InsightRecord>[], this.recordCount = 0, this.count = 0, this.differenceMinor, this.compared,
      this.suppliers = const <String>[], this.supplierRows = const <SupplierRow>[], this.over = const <List<double>>[], this.overDays = const <String>[], this.reallyMinor, this.wouldMinor, this.alike = 0});
  final InsightAsk ask;

  /// Things of the two suppliers that look alike, which nobody has said are the same.
  final int alike;

  /// The engine's own words: the answer first, then what else matters.
  final List<String> says;
  final List<String> notes;
  final List<InsightRow> rows;
  final List<InsightReason> because;
  final List<InsightRecord> records;
  final int recordCount, count;
  final int? differenceMinor;

  /// The dates it was held against, in short.
  final String? compared;
  final List<String> suppliers;
  final List<SupplierRow> supplierRows;

  /// What each of the two suppliers left of each rand, over time.
  final List<List<double>> over;
  final List<String> overDays;
  final int? reallyMinor, wouldMinor;
}

/// A figure as it is said. The engine names what it is: an amount, a percentage, days or a number of jobs.
(double?, String) figureOf(Object? v) {
  final m = _map(v);
  if (m['amountMinor'] is int) return ((m['amountMinor'] as int).toDouble(), _rand(m['amountMinor'] as int));
  if (m['percent'] is num) return (_num(m['percent']), '${(m['percent'] as num).round()}%');
  if (m['days'] is num) return (_num(m['days']), '${m['days']} ${m['days'] == 1 ? 'day' : 'days'}');
  if (m['jobs'] is num) return (_num(m['jobs']), '${m['jobs']}');
  return (null, 'none');
}

/// Whole rand: on a chart the cents are noise.
String _rand(int minor) => randFromMinor((minor / 100).round() * 100).replaceFirst(RegExp(r'[.,]00$'), '');
String wholeRand(int minor) => _rand(minor);
List<String> _said(Object? says) => says is String ? says.split(RegExp(r'(?<=[.?]) (?=[A-Z])')) : const <String>[];

/// The answer of any of the three doors, or null when it is not one.
InsightAnswer? readInsight(Object? result) {
  final r = _map(result), measure = r['measure'];
  if (measure is! String || r['says'] is! String) return null;
  final q = _map(r['question']), notes = _lines(r['notes']), dates = <String, String>{for (final k in const <String>['from', 'to']) if (q[k] is String) k: q[k]! as String};
  String? n(String k) => q[k] is num ? '${q[k]}' : (q[k] is String ? q[k]! as String : null);
  Map<String, String> kept(List<String> keys) => <String, String>{for (final k in keys) if (n(k) != null) k: n(k)!};
  if (measure == 'insight_suppliers') {
    final names = <String>[for (final s in _list(r['suppliers'])) '${s['name']}'], over = _list(r['over']);
    if (names.length != 2) return null;
    List<double> two(Object? v) => v is List && v.length == 2 ? <double>[_num(v[0]) ?? 0, _num(v[1]) ?? 0] : const <double>[0, 0];
    return InsightAnswer(
      ask: InsightAsk(InsightDoor.suppliers, <String, String>{...kept(const <String>['supplierId', 'otherId', 'words']), ...dates}, names: <String, String>{'supplierId': names[0], 'otherId': names[1]}),
      says: _said(r['says']), notes: notes, suppliers: names, count: r['rowCount'] is int ? r['rowCount']! as int : 0, alike: r['alike'] is int ? r['alike']! as int : 0,
      supplierRows: <SupplierRow>[for (final x in _list(r['rows'])) SupplierRow('${x['name']}', two(x['percent']), x['better'] is int ? x['better']! as int : null, x['byMinor'] is int ? x['byMinor']! as int : 0)],
      over: <List<double>>[for (final i in const <int>[0, 1]) <double>[for (final o in over) two(o['percent'])[i]]], overDays: <String>[for (final o in over) '${o['on']}'],
    );
  }
  if (measure == 'insight_what_if') {
    final was = _map(r['really'])['keptMinor'], would = _map(r['would'])['keptMinor'];
    return InsightAnswer(ask: InsightAsk(InsightDoor.whatIf, <String, String>{...kept(const <String>['pricePercent', 'materialPercent', 'labourPercent', 'workPercent', 'monthlyMinor', 'goalMinor', 'withoutId', 'partyId']), ...dates}, names: kept(const <String>['without'])), says: _said(r['says']), notes: notes, reallyMinor: was is int ? was : null, wouldMinor: would is int ? would : null);
  }
  if (!measure.startsWith('insight_')) return null;
  final against = _map(q['compared']), diff = r['differenceMinor'];
  return InsightAnswer(
    ask: InsightAsk(InsightDoor.ask, <String, String>{...kept(const <String>['look', 'by', 'against', 'partyId', 'installerId', 'words']), ...dates}, names: kept(const <String>['customer', 'installer'])),
    says: _said(r['says']), notes: notes, count: _map(r['total'])['count'] is int ? _map(r['total'])['count']! as int : 0, differenceMinor: diff is int ? diff : null, compared: r['before'] == null ? null : datesInShort('${against['from']}', '${against['to']}'),
    rows: <InsightRow>[
      for (final x in _list(r['rows']))
        () {
          final (v, t) = figureOf(x);
          final (b, bt) = figureOf(x['before']);
          return InsightRow(name: '${x['name']}', value: v, text: t, count: x['count'] is int ? x['count']! as int : 0, before: b, beforeText: b == null ? null : bt, change: x['change'] is String ? x['change']! as String : null, id: _map(x['ref'])['id'] is int ? _map(x['ref'])['id']! as int : null);
        }(),
    ],
    because: <InsightReason>[for (final x in _list(r['because'])) if (x['minor'] is int) InsightReason('${x['text']}', x['minor']! as int, customer: _map(x['about'])['name'] as String?, partyId: _map(x['about'])['partyId'] as int?)],
    records: <InsightRecord>[for (final x in _list(r['records'])) if (_map(x['ref'])['id'] is int) InsightRecord('${_map(x['ref'])['kind']}', _map(x['ref'])['id']! as int, '${x['title']}', '${x['who']}', '${x['on']}', x['amountMinor'] is int ? x['amountMinor']! as int : 0)],
    recordCount: r['recordCount'] is int ? r['recordCount']! as int : 0,
  );
}

/// What an answer about what stands out is headed with.
const String worthKnowing = 'Worth knowing';

/// The same answer where there is only the orb: its words, a few lines, and the way to the page that shows it.
OrbAnswer? insightForOrb(Object? result) {
  final open = _map(result);
  if (open['measure'] == 'insight_worth_knowing') {
    final first = findingsOf(result).firstOrNull, says = '${open['says']}';
    return OrbAnswer(worthKnowing, const <AnswerView>[], <String>[says], words: says, see: first == null ? null : OrbGo.insight(first.ask, 'what is behind it'));
  }
  final a = readInsight(result);
  if (a == null) return null;
  final views = <AnswerView>[
    if (a.because.isNotEmpty) AnswerView('What moved it', '${(a.differenceMinor ?? 0) >= 0 ? '+' : ''}${wholeRand(a.differenceMinor ?? 0)}', <AnswerRow>[for (final b in a.because) AnswerRow(b.text, '${b.minor > 0 ? '+' : ''}${wholeRand(b.minor)}')])
    else if (a.supplierRows.isNotEmpty) AnswerView('What each leaves of every rand', a.suppliers.join(' and '), <AnswerRow>[for (final s in a.supplierRows.take(6)) AnswerRow(s.name, '${s.percent[0].round()}c and ${s.percent[1].round()}c')])
    else if (a.wouldMinor != null) AnswerView('Would have left you', wholeRand(a.wouldMinor!), <AnswerRow>[AnswerRow('It really left you', wholeRand(a.reallyMinor ?? 0))])
    else if (a.rows.any((r) => r.value != null)) AnswerView('${lookWords[a.ask.look]}, ${splitWords[a.ask.by]}', '', <AnswerRow>[for (final r in a.rows.where((r) => r.value != null).take(8)) AnswerRow(a.ask.by == 'month' ? monthName(r.name) : r.name, r.text)]),
  ];
  return OrbAnswer('How is business', views, <String>[a.says.join(' '), ...a.notes], words: a.says.join(' '), see: OrbGo.insight(a.ask, 'how business is doing'));
}
