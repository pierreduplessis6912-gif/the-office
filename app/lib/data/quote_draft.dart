// A quote while it is being made (docs/decisions/quote-page.md). Two halves: what the PERSON chose (DraftQuote: the customer, the products, how much, a margin or a price), and what the ENGINE says of it (DraftView: what must be bought,
// what goes with it, prices, totals, cost and margin). The app works out no figure of its own: even while the margin wheel turns it only looks up what the engine worked out beforehand for that half percent.
import '../engine/engine_api.dart';
import 'quote_photos.dart';

abstract class QuoteDraftApi {
  /// POST /engine/quotes/draft: what is on the quote so far, worked out. Nothing is kept.
  Future<EngineResponse> quoteDraft(Map<String, Object?> draft);

  /// POST /engine/quotes/products: products to put on it.
  Future<EngineResponse> quoteProducts(String text, {double? marginPercent});
}

Map<String, Object?> _map(Object? v) => v is Map ? v.cast<String, Object?>() : const <String, Object?>{};
List<Object?> _list(Object? v) => v is List ? v : const <Object?>[];
int? _int(Object? v) => v is int ? v : null;
double? _num(Object? v) => v is num ? v.toDouble() : null;
String? _text(Object? v) => v is String && v.trim().isNotEmpty ? v : null;

// ---- what the person chose ----

class DraftCompanion {
  DraftCompanion(this.itemId, {this.off = false, this.quantityMilli, this.marginPercent, this.unitPriceMinor});
  final int itemId;
  bool off;
  int? quantityMilli;
  double? marginPercent;
  int? unitPriceMinor;

  Map<String, Object?> toJson() => <String, Object?>{'itemId': itemId, if (off) 'off': true, if (quantityMilli != null) 'quantityMilli': quantityMilli, if (marginPercent != null) 'marginPercent': marginPercent, if (unitPriceMinor != null) 'unitPriceMinor': unitPriceMinor};
}

class DraftLine {
  DraftLine({required this.key, this.itemId, this.description, this.unit, this.quantityMilli = 1000, this.wholePacks, this.marginPercent, this.unitPriceMinor, this.exact = false, List<DraftCompanion>? companions, this.which = const <DraftWhich>[]}) : companions = companions ?? <DraftCompanion>[];
  final String key;
  final int? itemId;
  final String? description;
  String? unit;
  int quantityMilli;
  bool? wholePacks;
  double? marginPercent;
  int? unitPriceMinor;
  final List<DraftCompanion> companions;

  /// Products this could be, when it was said and could be more than one: the person says which.
  final List<DraftWhich> which;

  /// The amount stands as it is: nothing added for cutting, nothing brought along. A line opened again that is only known as it was quoted.
  final bool exact;

  DraftCompanion companion(int itemId) {
    for (final c in companions) {
      if (c.itemId == itemId) return c;
    }
    final c = DraftCompanion(itemId);
    companions.add(c);
    return c;
  }

  Map<String, Object?> toJson() => <String, Object?>{
        'key': key,
        if (itemId != null) 'itemId': itemId,
        if (itemId == null) 'description': description,
        if (unit != null) 'unit': unit,
        'quantityMilli': quantityMilli,
        if (wholePacks != null && !exact) 'wholePacks': wholePacks,
        if (exact) 'exact': true,
        if (marginPercent != null) 'marginPercent': marginPercent,
        if (unitPriceMinor != null) 'unitPriceMinor': unitPriceMinor,
        if (companions.isNotEmpty && !exact) 'companions': <Object?>[for (final c in companions) c.toJson()],
      };

  /// As it is kept on the phone: what is sent, and the choices still open.
  Map<String, Object?> keep() => <String, Object?>{...toJson(), if (which.isNotEmpty) 'which': <Object?>[for (final w in which) <String, Object?>{'itemId': w.itemId, 'name': w.name}]};

  static DraftLine? read(Object? v) {
    final m = _map(v), key = _text(m['key']), q = _int(m['quantityMilli']), item = _int(m['itemId']), words = _text(m['description']);
    if (key == null || q == null || q < 1 || (item == null && words == null)) return null;
    return DraftLine(key: key, itemId: item, description: words, unit: _text(m['unit']), quantityMilli: q, wholePacks: m['wholePacks'] is bool ? m['wholePacks'] as bool : null, marginPercent: _num(m['marginPercent']), unitPriceMinor: _int(m['unitPriceMinor']), exact: m['exact'] == true, which: <DraftWhich>[for (final w in _list(m['which']).map(_map)) if (_int(w['itemId']) != null) (itemId: _int(w['itemId'])!, name: _text(w['name']) ?? 'A product')], companions: <DraftCompanion>[
      for (final c in _list(m['companions']).map(_map))
        if (_int(c['itemId']) != null) DraftCompanion(_int(c['itemId'])!, off: c['off'] == true, quantityMilli: _int(c['quantityMilli']), marginPercent: _num(c['marginPercent']), unitPriceMinor: _int(c['unitPriceMinor'])),
    ]);
  }
}

/// A product a said line could be.
typedef DraftWhich = ({int itemId, String name});

/// One way of doing the job, whole: its lines and its photos. A quote holds one, or two side by side.
class DraftOption {
  DraftOption([List<DraftLine>? lines, List<QuotePhoto>? photos, Set<int>? seen]) : lines = lines ?? <DraftLine>[], photos = photos ?? <QuotePhoto>[], seen = seen ?? <int>{};
  final List<DraftLine> lines;
  final List<QuotePhoto> photos;

  /// Sample photos that came along once already: one that was taken off does not come back by itself.
  final Set<int> seen;

  DraftLine? line(String key) => lines.where((l) => l.key == key).firstOrNull;

  Object keep() => photos.isEmpty && seen.isEmpty
      ? <Object?>[for (final l in lines) l.keep()]
      : <String, Object?>{'lines': <Object?>[for (final l in lines) l.keep()], 'photos': <Object?>[for (final p in photos) p.toJson()], 'seen': seen.toList()};

  static DraftOption read(Object? v) {
    final m = _map(v);
    return DraftOption(_list(v is Map ? m['lines'] : v).map(DraftLine.read).whereType<DraftLine>().toList(), QuotePhoto.list(m['photos']), _list(m['seen']).whereType<int>().toSet());
  }
}

/// Who it is for: somebody on the books, or somebody new.
class DraftCustomer {
  const DraftCustomer.known(int this.id, this.name) : phone = '';
  const DraftCustomer.fresh(this.name, {this.phone = ''}) : id = null;
  final int? id;
  final String name, phone;
}

class DraftQuote {
  DraftQuote({this.customer, List<DraftOption>? options, this.issuedOn = '', this.validUntil = '', this.reference = '', this.pricesAre, this.depositPercent}) : options = options == null || options.isEmpty ? <DraftOption>[DraftOption()] : options;
  DraftCustomer? customer;
  final List<DraftOption> options;

  /// The option in view.
  int at = 0;
  String issuedOn, validUntil, reference;

  /// plus_vat or no_vat when the person said; null leaves it to what the business is registered for.
  String? pricesAre;

  /// The deposit when the person said: a percentage, or 0 for none; null leaves it to what the last quote asked for.
  int? depositPercent;

  DraftOption get option => options[at < options.length ? at : 0];
  List<DraftLine> get lines => option.lines;
  bool get isEmpty => customer == null && options.every((o) => o.lines.isEmpty);
  DraftLine? line(String key) => option.line(key);

  /// A name for a new line that no other line has, on either option.
  String freshKey() {
    var n = lines.length + 1;
    while (options.any((o) => o.line('l$n') != null)) {
      n++;
    }
    return 'l$n';
  }

  /// The wheel was let go at [percent] over these lines. A product takes the margin, and what goes with it follows it; something turned by itself keeps a margin of its own.
  void turn(Iterable<DraftRow> rows, double percent) {
    final turned = <String>{for (final r in rows) r.key};
    for (final r in rows) {
      final l = line(r.of ?? r.key);
      if (l == null) continue;
      if (r.of == null) {
        l
          ..marginPercent = percent
          ..unitPriceMinor = null;
      } else {
        l.companion(r.itemId!)
          ..marginPercent = turned.contains(r.of) ? null : percent
          ..unitPriceMinor = null;
      }
    }
  }

  Map<String, Object?> ask({String? wheel, DraftOption? of}) => <String, Object?>{'lines': <Object?>[for (final l in (of ?? option).lines) l.toJson()], if (pricesAre != null) 'pricesAre': pricesAre, if (depositPercent != null) 'depositPercent': depositPercent, if (wheel != null) 'wheel': wheel};

  Map<String, Object?> toJson() => <String, Object?>{
        if (customer != null) 'customer': <String, Object?>{if (customer!.id != null) 'id': customer!.id, 'name': customer!.name, 'phone': customer!.phone},
        'options': <Object?>[for (final o in options) o.keep()],
        'validUntil': validUntil,
        'reference': reference,
        if (pricesAre != null) 'pricesAre': pricesAre,
        if (depositPercent != null) 'depositPercent': depositPercent,
      };

  static DraftQuote read(Object? v) {
    final m = _map(v), who = _map(m['customer']), name = _text(who['name']), id = _int(who['id']);
    return DraftQuote(
      customer: name == null ? null : id == null ? DraftCustomer.fresh(name, phone: _text(who['phone']) ?? '') : DraftCustomer.known(id, name),
      options: <DraftOption>[for (final o in _list(m['options'])) DraftOption.read(o)],
      validUntil: _text(m['validUntil']) ?? '',
      reference: _text(m['reference']) ?? '',
      pricesAre: _text(m['pricesAre']),
      depositPercent: _int(m['depositPercent']),
    );
  }

  /// The proposal: the engine's own lines at the engine's own prices.
  Map<String, Object?> proposal(DraftView view, {DraftView? second}) => <String, Object?>{
        if (customer?.id != null) 'partyId': customer!.id else 'newCustomer': <String, Object?>{'on': 'new', 'name': customer?.name ?? '', 'phone': customer?.phone ?? '', 'email': ''},
        'issuedOn': issuedOn,
        'currency': 'ZAR',
        'pricesAre': view.pricesAre,
        if (validUntil.isNotEmpty) 'validUntil': validUntil,
        if (reference.trim().isNotEmpty) 'reference': reference.trim(),
        if (view.depositPercent != null) 'depositPercent': view.depositPercent,
        ...linesOf(view, options.first),
        if (options.first.photos.isNotEmpty) 'photos': <Object?>[for (final p in options.first.photos) p.toJson()],
        if (second != null) 'other': otherOf(second),
      };

  /// The second option, whole.
  Map<String, Object?> otherOf(DraftView view) => <String, Object?>{...linesOf(view, options[1]), 'photos': <Object?>[for (final p in options[1].photos) p.toJson()]};

  /// The lines, which product each is, and a note of what was asked for (40 m² measured, underlay along with it), so that the quote opens again the way it was made.
  Map<String, Object?> linesOf(DraftView view, DraftOption option) {
    final note = <Object?>[
      for (final (i, r) in view.rows.indexed)
        if (r.itemId != null && option.line(r.of ?? r.key)?.exact != true)
          <String, Object?>{'lineNo': i + 1, 'askedMilli': r.askedMilli, if (r.of != null) 'of': view.rows.indexWhere((x) => x.key == r.of) + 1, if (r.of == null && r.packUnit != null) 'wholePacks': r.packsWhole},
    ];
    return <String, Object?>{
      'lines': <Object?>[for (final r in view.rows) <String, Object?>{'description': r.description, 'quantityMilli': r.quantityMilli, 'unit': r.unit, 'unitPriceMinor': r.unitPriceMinor ?? 0}],
      if (view.rows.any((r) => r.itemId != null)) 'lineItems': <Object?>[for (final (i, r) in view.rows.indexed) if (r.itemId != null) <String, Object?>{'lineNo': i + 1, 'itemId': r.itemId}],
      if (note.isNotEmpty) 'made': note,
    };
  }
}

// ---- what the engine says of it ----

class DraftRow {
  const DraftRow({required this.key, required this.of, required this.itemId, required this.description, required this.unit, required this.askedMilli, required this.quantityMilli, required this.unitPriceMinor, required this.netMinor, required this.priceFrom, required this.packUnit, required this.packCount, required this.packsWhole, required this.wastagePercent, required this.costed, required this.costWhy, required this.supplierName, required this.costEachMinor, required this.marginPercent, required this.usualMarginPercent, this.photoId});
  final String key;

  /// The product's own sample photo.
  final int? photoId;

  /// The line this one goes with, for underlay under laminate.
  final String? of;
  final int? itemId;
  final String description;
  final String? unit;
  final int askedMilli, quantityMilli;
  final int? unitPriceMinor;
  final int netMinor;
  final String priceFrom;
  final String? packUnit;
  final int packCount;
  final bool packsWhole;
  final double wastagePercent;
  final bool costed;
  final String? costWhy, supplierName;
  final int? costEachMinor;
  final double? marginPercent, usualMarginPercent;
}

/// Every half percent from 0 to 60, worked out by the engine beforehand.
class DraftWheel {
  const DraftWheel(this.keys, this.unitPrices, this.lineNets, this.nets, this.grosses, this.profits, this.margins);
  final Set<String> keys;
  final Map<String, List<int>> unitPrices, lineNets;
  final List<int> nets, profits;
  final List<int>? grosses;
  final List<double?> margins;

  int step(double percent) => (percent * 2).round().clamp(0, nets.length - 1);
}

class DraftView {
  const DraftView({required this.rows, required this.pricesAre, required this.vatRegistered, required this.costShown, required this.netMinor, required this.taxMinor, required this.grossMinor, required this.unpriced, required this.costMinor, required this.profitMinor, required this.marginPercent, required this.uncostedNetMinor, required this.costedLines, required this.wheel, this.depositPercent, this.depositMinor, this.restMinor, this.suggestDeposit = 80});
  final List<DraftRow> rows;
  final String pricesAre;
  final bool? vatRegistered;
  final bool costShown;
  final int netMinor, unpriced, costMinor, profitMinor, uncostedNetMinor, costedLines;
  final int? taxMinor, grossMinor;
  final double? marginPercent;
  final DraftWheel? wheel;

  /// The deposit it asks for (0: none, null: nobody ever said), what that comes to now and later, and the one to start from when it is asked for the first time.
  final int? depositPercent, depositMinor, restMinor;
  final int suggestDeposit;

  DraftRow? row(String? key) => rows.where((r) => r.key == key).firstOrNull;
}

DraftWheel? _wheel(Object? v) {
  final m = _map(v);
  List<int> ints(Object? x) => _list(x).whereType<int>().toList();
  Map<String, List<int>> each(Object? x) => <String, List<int>>{for (final e in _map(x).entries) e.key: ints(e.value)};
  final nets = ints(m['netMinor']), profits = ints(m['profitMinor']), n = nets.length, gross = m['grossMinor'] == null ? null : ints(m['grossMinor']);
  final units = each(m['unitPriceMinor']), lines = each(m['lineNetMinor']), margins = <double?>[for (final x in _list(m['marginPercent'])) _num(x)];
  if (n < 2 || profits.length != n || margins.length != n || (gross != null && gross.length != n) || units.values.any((x) => x.length != n) || lines.values.any((x) => x.length != n)) return null;
  return DraftWheel(_list(m['keys']).whereType<String>().toSet(), units, lines, nets, gross, profits, margins);
}

DraftView? parseDraft(int status, Object? body) {
  if (status != 200) return null;
  final m = _map(_map(body)['result']), t = _map(m['totals']);
  if (m['lines'] is! List || t.isEmpty) return null;
  final rows = <DraftRow>[];
  for (final r in _list(m['lines']).map(_map)) {
    final key = _text(r['key']), words = _text(r['description']), q = _int(r['quantityMilli']), packs = _map(r['packs']);
    if (key == null || words == null || q == null) return null;   // a line that cannot be read must never be left off a quote in silence
    rows.add(DraftRow(key: key, of: _text(r['of']), itemId: _int(r['itemId']), description: words, unit: _text(r['unit']), askedMilli: _int(r['askedMilli']) ?? q, quantityMilli: q, unitPriceMinor: _int(r['unitPriceMinor']), netMinor: _int(r['netMinor']) ?? 0, priceFrom: _text(r['priceFrom']) ?? 'none',
        packUnit: _text(packs['unit']), packCount: _int(packs['count']) ?? 0, packsWhole: packs['whole'] == true, wastagePercent: _num(r['wastagePercent']) ?? 0, costed: r['costed'] == true, costWhy: _text(r['costWhy']), supplierName: _text(r['supplierName']), costEachMinor: _int(r['costEachMinor']), marginPercent: _num(r['marginPercent']), usualMarginPercent: _num(r['usualMarginPercent']), photoId: _int(r['photoId'])));
  }
  return DraftView(rows: rows, pricesAre: m['pricesAre'] is String ? m['pricesAre']! as String : '', vatRegistered: m['vatRegistered'] is bool ? m['vatRegistered']! as bool : null, costShown: m['costShown'] == true, netMinor: _int(t['netMinor']) ?? 0, taxMinor: _int(t['taxMinor']), grossMinor: _int(t['grossMinor']), unpriced: _int(t['unpricedLines']) ?? 0,
      costMinor: _int(t['costMinor']) ?? 0, profitMinor: _int(t['profitMinor']) ?? 0, marginPercent: _num(t['marginPercent']), uncostedNetMinor: _int(t['uncostedNetMinor']) ?? 0, costedLines: _int(t['costedLines']) ?? 0, wheel: _wheel(m['wheel']), depositPercent: _int(m['depositPercent']), depositMinor: _int(_map(m['deposit'])['grossMinor']), restMinor: _int(_map(m['deposit'])['restMinor']), suggestDeposit: _int(m['suggestDeposit']) ?? 80);
}

class DraftProduct {
  const DraftProduct({required this.itemId, required this.name, required this.unit, required this.unitPriceMinor, required this.priceFrom, required this.costMinor, required this.supplierName, required this.goesWith, this.units = const <String>[], this.holds = const <String, int>{}});
  final int itemId;
  final String name, unit, priceFrom;
  final int? unitPriceMinor, costMinor;
  final String? supplierName;
  final List<String> goesWith;

  /// Everything it is counted in: its own measure first, then its boxes or rolls.
  final List<String> units;

  /// How much of its own measure a box or roll of it holds, in thousandths.
  final Map<String, int> holds;
}

List<DraftProduct>? parseProducts(int status, Object? body) {
  if (status != 200 || _map(body)['result'] is! Map) return null;
  return <DraftProduct>[
    for (final p in _list(_map(_map(body)['result'])['products']).map(_map))
      if (readProduct(p) != null) readProduct(p)!,
  ];
}

DraftProduct? readProduct(Map<String, Object?> p) => _int(p['itemId']) == null || _text(p['name']) == null ? null : DraftProduct(itemId: _int(p['itemId'])!, name: _text(p['name'])!, unit: _text(p['unit']) ?? '', unitPriceMinor: _int(p['unitPriceMinor']), priceFrom: _text(p['priceFrom']) ?? 'none', costMinor: _int(p['costMinor']), supplierName: _text(p['supplierName']), goesWith: _list(p['goesWith']).whereType<String>().toList(), units: _list(p['units']).whereType<String>().toList(), holds: <String, int>{for (final h in _list(p['packs']).map(_map)) if (_text(h['name']) != null && _int(h['holdsMilli']) != null) _text(h['name'])!: _int(h['holdsMilli'])!});
