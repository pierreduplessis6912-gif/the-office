// What to order, put together on one page (docs/decisions/stock-line.md): what accepted quotes need and what the shelf runs short of, under the supplier each comes from. Every figure is worked out again by the engine after a tap; one approval makes one order for each supplier.
import 'dart:async';

import 'package:flutter/material.dart';

import '../../core/office_theme.dart';
import '../../core/page_scope.dart';
import '../../core/plain_words.dart';
import '../../core/ui/approval_here.dart';
import '../../core/ui/crumb.dart';
import '../../core/ui/order_or_local.dart';
import '../../core/ui/stock_track.dart';
import '../../data/material.dart' show MaterialApi;
import '../../data/snag.dart' show keepSnagLocal;
import '../../data/stock_line.dart';
import '../../engine/engine_api.dart';
import '../../slice_model.dart' show randFromMinor;

class _Chose {
  bool off = false;

  /// Got from a shop instead: kept where it is needed, and off this order.
  PlanRow? local;
  int? supplierId, buyMilli;
}

class OrderPage extends StatefulWidget {
  const OrderPage({super.key, required this.api, required this.quoteIds, required this.shelf, this.maybe = const <({int id, String customer, int number})>[], this.sales = const <SaleNeed>[]});
  final EngineApi api;
  final List<int> quoteIds;
  final List<({int itemId, int milli})> shelf;

  /// What straight invoices still owe, and what snags need.
  final List<SaleNeed> sales;
  final List<({int id, String customer, int number})> maybe;

  @override
  State<OrderPage> createState() => _OrderPageState();
}

class _OrderPageState extends State<OrderPage> {
  static const TextStyle _quiet = TextStyle(fontSize: 14, color: OfficeColors.quiet);
  late final Set<int> _quotes = widget.quoteIds.toSet();
  final Map<String, _Chose> _chose = <String, _Chose>{};
  OrderPlan? _plan;
  bool? _vat;
  bool _busy = false, _working = false;
  String? _problem;
  int _asked = 0;

  @override
  void initState() {
    super.initState();
    unawaited(_work());
  }

  static String? _own(int? invoice, int? snag) => invoice != null ? 'sale$invoice' : snag != null ? 'snag$snag' : null;
  String _key(int? quote, int item, [String? own]) => '${own ?? quote ?? 'shelf'}-$item';
  String _keyOf(PlanRow r) => _key(r.quotationId, r.itemId, _own(r.invoiceId, r.snagId));

  /// What is asked for. For approval, what cannot be ordered from here (nobody has a price for it) is left out; the page has said so.
  Map<String, Object?> _say({bool send = false}) {
    final none = <String>{if (send) for (final r in _plan!.rows) if (r.asks == 'price') _keyOf(r)};
    Map<String, Object?>? of(int? quote, int item, [String? own]) {
      final key = _key(quote, item, own), c = _chose[key];
      if (c?.off == true || none.contains(key)) return <String, Object?>{'itemId': item, 'off': true};
      return c == null || (c.supplierId == null && c.buyMilli == null) ? null : <String, Object?>{'itemId': item, if (c.supplierId != null) 'supplierId': c.supplierId, if (c.buyMilli != null) 'quantityMilli': c.buyMilli};
    }

    final quotes = <Object?>[], rows = _plan?.rows ?? const <PlanRow>[];
    for (final q in _quotes) {
      final mine = rows.where((r) => r.quotationId == q), choose = <Object?>[for (final r in mine) of(q, r.itemId)].nonNulls.toList();
      if (send && mine.every((r) => _chose[_key(q, r.itemId)]?.off == true || none.contains(_key(q, r.itemId)))) continue;
      quotes.add(<String, Object?>{'quotationId': q, if (choose.isNotEmpty) 'choose': choose});
    }
    return <String, Object?>{
      if (_vat != null) 'vat': _vat,
      'quotes': quotes,
      'shelf': <Object?>[
        for (final s in widget.shelf)
          if (of(null, s.itemId)?['off'] != true) <String, Object?>{...?of(null, s.itemId), 'itemId': s.itemId, 'stockMilli': s.milli},
        for (final s in widget.sales)
          if (of(null, s.itemId, _own(s.invoiceId, s.snagId))?['off'] != true) <String, Object?>{...?of(null, s.itemId, _own(s.invoiceId, s.snagId)), 'itemId': s.itemId, 'stockMilli': s.milli, if (s.invoiceId != null) 'invoiceId': s.invoiceId, if (s.snagId != null) 'snagId': s.snagId},
      ],
    };
  }

  Future<void> _work() async {
    final api = widget.api, mine = ++_asked, say = _say();
    if (api is! StockLineApi) return;
    if ((say['quotes']! as List).isEmpty && (say['shelf']! as List).isEmpty) return setState(() => _plan = const OrderPlan(rows: <PlanRow>[], vat: null, orders: []));
    setState(() => _working = true);
    OrderPlan? p;
    String? why;
    try {
      final r = await (api as StockLineApi).stockOrderPlan(say), b = r.body;
      p = parseOrderPlan(r.status, b);
      if (p == null) why = b is Map && b['message'] is String ? b['message'] as String : 'That could not be worked out. Try again.';
    } catch (_) {
      why = 'The Office did not answer. Try again.';
    }
    if (!mounted || mine != _asked) return;
    setState(() {
      _working = false;
      _problem = why;
      _plan = p ?? _plan;
    });
  }

  void _change(PlanRow r, void Function(_Chose) how) {
    how(_chose.putIfAbsent(_keyOf(r), _Chose.new));
    unawaited(_work());
  }

  /// A change of mind, here on the last page before it is ordered (Pierre, 2027-01-01). Kept at once for the quotation or the snag it is for; the shelf has no shopping list.
  Future<void> _local(PlanRow r, bool on) async {
    final api = widget.api as Object;
    setState(() => _busy = true);
    String? why;
    if (r.snagId != null) {
      why = await keepSnagLocal(api, r.snagId!, r.itemId, on);
    } else if (api is MaterialApi) {
      try {
        final a = await api.quoteLocal(r.quotationId!, r.itemId, on), b = a.body;
        why = a.status == 200 ? null : b is Map && b['message'] is String ? b['message'] as String : 'That could not be kept. Try again.';
      } catch (_) {
        why = 'That could not be kept. Check your signal and try again.';
      }
    }
    if (!mounted) return;
    setState(() {
      _busy = false;
      _problem = why;
    });
    if (why == null) _change(r, (c) { c.off = on; c.local = on ? r : null; c.buyMilli = null; });
  }

  void _amount(PlanRow r, int by) {
    final holds = r.pack?.holdsMilli ?? 1000, n = (r.packCount ?? (r.buyMilli / 1000).ceil()) + by;
    if (n < 1) return _change(r, (c) => c.off = true);
    _change(r, (c) => c.buyMilli = r.pack == null || holds == 1000 ? n * 1000 : n * holds - (holds > n ? n : 0));   // a hair under whole packs, so rounding never adds one
  }

  String? get _missing {
    final p = _plan;
    if (p == null) return 'One moment…';
    if (p.rows.any((r) => r.asks == 'who' && !r.off)) return 'Choose the supplier';
    return p.orders.isNotEmpty && p.vat == null ? 'Say if VAT is added' : null;
  }

  Future<void> _send() async {
    setState(() => _busy = true);
    final sent = await sendForm(context, widget.api, 'stock.order', _say(send: true), 'What is needed, from the order page');
    if (!mounted) return;
    setState(() {
      _busy = false;
      _problem = sent.problem;
    });
    if (sent.settled || sent.waiting) await Navigator.of(context).maybePop();
  }

  Widget _row(PlanRow r) {
    final may = (r.snagId != null || r.quotationId != null) && r.wantMilli > 0;
    final id = _keyOf(r), out = _chose[id]?.off == true, chose = r.pack == null ? amountWords(r.buyMilli, r.buyUnit, null) : amountWords((r.packCount ?? 0) * 1000, '', (name: r.pack!.name, holdsMilli: 1000));
    final why = r.customer == null ? '${r.leftMilli == 0 ? 'None' : amountWords(r.leftMilli, r.unit, null)} left on your shelf' : 'For ${r.customer}, ${amountWords(r.wantMilli, r.unit, null)}${r.keepMilli > 0 ? '. ${amountWords(r.keepMilli, r.unit, null)} more is on your shelf' : ''}';
    return Container(
      key: Key('order-$id'),
      padding: const EdgeInsets.symmetric(vertical: 11),
      decoration: const BoxDecoration(border: Border(bottom: BorderSide(color: OfficeColors.line))),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text(plain(r.name), style: TextStyle(fontWeight: FontWeight.w600, color: out ? OfficeColors.quiet : null)),
        Text(why, style: _quiet),
        if (out)
          TextButton(key: Key('order-on-$id'), style: TextButton.styleFrom(padding: EdgeInsets.zero), onPressed: () => _change(r, (c) { c.off = false; c.buyMilli = null; }), child: const Text('Left out. Put it back'))
        else if (r.asks == 'price')
          const Text('No supplier has a price for it, so it is not ordered from here.', style: TextStyle(fontSize: 14, color: OfficeColors.care))
        else ...[
          if (may) OrderOrLocal(id: id, local: false, busy: _busy || _working, orders: r.supplier.isEmpty ? 'It goes on this order.' : 'From ${r.supplier}.', onPick: (_) => _local(r, true)),
          if (r.netMinor != null) AmountStep(id: id, said: randFromMinor(r.netMinor!), words: chose, onLess: () => _amount(r, -1), onMore: () => _amount(r, 1)),
          if (r.from.length > 1)
            Wrap(spacing: 8, runSpacing: 4, children: [
              for (final f in r.from) ChoiceChip(key: Key('order-from-$id-${f.id}'), label: Text('${f.name}, ${randFromMinor(f.netMinor)}'), selected: f.id == r.supplierId, onSelected: (_) => _change(r, (c) { c.supplierId = f.id; c.buyMilli = null; })),
            ]),
        ],
      ]),
    );
  }

  Widget _head(String words, [String? right]) => Padding(
        padding: const EdgeInsets.only(top: 22, bottom: 2),
        child: Row(crossAxisAlignment: CrossAxisAlignment.end, children: [Expanded(child: Text(words, style: officeFigure(size: 20))), if (right != null) Text(right, style: _quiet)]),
      );

  @override
  Widget build(BuildContext context) {
    final p = _plan, rows = p?.rows.where((r) => (r.wantMilli > 0 || r.off) && _chose[_keyOf(r)]?.local == null).toList() ?? const <PlanRow>[], off = <String>[for (final s in widget.shelf) _key(null, s.itemId), for (final s in widget.sales) _key(null, s.itemId, _own(s.invoiceId, s.snagId))].where((k) => _chose[k]?.off == true && _chose[k]?.local == null), shop = <PlanRow>[for (final c in _chose.values) if (c.local != null) c.local!], open = rows.where((r) => r.supplierId == null && !r.off).toList(), missing = _missing;
    return PageTag.room('orders', label: 'What to order', child: Scaffold(
      backgroundColor: OfficeColors.daylight,
      body: SafeArea(
        bottom: false,
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Padding(padding: const EdgeInsets.fromLTRB(20, 12, 20, 0), child: Crumb(path: const <String>['Stock', 'What to order'], onBack: (_) => Navigator.of(context).maybePop())),
          Expanded(
            child: ListView(padding: const EdgeInsets.fromLTRB(20, 4, 20, 24), children: [
              if (p == null && _problem == null) const Padding(padding: EdgeInsets.only(top: 12), child: Text('Working it out…')),
              if (open.isNotEmpty || (p != null && p.orders.isNotEmpty && p.vat == null)) _head('First say this'),
              if (p != null && p.orders.isNotEmpty && p.vat == null) ...[
                  const Text('Does VAT still come on top of these prices?', style: _quiet),
                  Wrap(spacing: 8, children: [for (final v in [true, false]) ChoiceChip(key: Key('order-vat-${v ? 'on' : 'off'}'), label: Text(v ? 'Yes, add it' : 'No'), selected: false, onSelected: (_) { _vat = v; unawaited(_work()); })]),
              ],
              for (final r in open) _row(r),
              for (final o in p?.orders ?? const <({int supplierId, String supplier, int netMinor, int grossMinor})>[]) ...[
                _head(o.supplier, randFromMinor(o.grossMinor)),
                for (final r in rows.where((r) => r.supplierId == o.supplierId && !r.off)) _row(r),
              ],
              if (shop.isNotEmpty) _head('On your shopping list'),
              for (final r in shop) Padding(key: Key('order-local-${_keyOf(r)}'), padding: const EdgeInsets.symmetric(vertical: 11), child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [Text('${plain(r.name)}${r.customer == null ? '' : ', for ${r.customer}'}', style: const TextStyle(fontWeight: FontWeight.w600)), OrderOrLocal(id: _keyOf(r), local: true, busy: _busy || _working, onPick: (_) => _local(r, false))])),
              if (rows.any((r) => r.off) || off.isNotEmpty) _head('Left out'),
              for (final r in rows.where((r) => r.off)) _row(r),
              if (off.isNotEmpty) TextButton(key: const Key('order-shelf-back'), style: TextButton.styleFrom(padding: EdgeInsets.zero, alignment: Alignment.centerLeft), onPressed: () { for (final k in off.toList()) { _chose.remove(k); } unawaited(_work()); }, child: Text('${off.length} for your shelf. Put ${off.length == 1 ? 'it' : 'them'} back')),
              if (widget.maybe.isNotEmpty) ...[
                _head('The deposit is not in yet'),
                for (final m in widget.maybe) SwitchListTile(key: Key('order-maybe-${m.id}'), contentPadding: EdgeInsets.zero, title: Text(m.customer), subtitle: Text('Quote #${m.number}. Order it now anyway'), value: _quotes.contains(m.id), onChanged: (v) { setState(() => v ? _quotes.add(m.id) : _quotes.remove(m.id)); unawaited(_work()); }),
              ],
              if (p != null && p.orders.isNotEmpty) ...[
                const SizedBox(height: 16),
                if (p.vat != null)
                  Row(children: [Expanded(child: Text(p.vat! ? 'With VAT' : 'No VAT added', style: _quiet)), TextButton(key: const Key('order-vat'), onPressed: () { _vat = !p.vat!; unawaited(_work()); }, child: Text(p.vat! ? 'No VAT' : 'Add VAT'))]),
              ],
              if (_problem != null) Padding(padding: const EdgeInsets.only(top: 12), child: Text(_problem!, key: const Key('order-problem'), style: const TextStyle(color: OfficeColors.care))),
            ]),
          ),
          NextButton(words: _busy ? 'One moment…' : missing ?? (p!.orders.isEmpty ? 'Nothing chosen' : 'Approve ${p.orders.length == 1 ? 'one order' : '${p.orders.length} orders'}, ${randFromMinor(p.grossMinor)}'), onTap: _busy || _working || missing != null || p!.orders.isEmpty ? null : _send),
        ]),
      ),
    ));
  }
}
