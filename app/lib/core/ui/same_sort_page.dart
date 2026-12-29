// "Are these the same sort of thing?" (docs/decisions/same-sort.md): one question at a time, two suppliers' ranges one under the other with what they charge, and what was said before. A yes shows its card and is approved here; a no is kept and never asked again. Opened from Stock and from a comparison of two suppliers.
import 'package:flutter/material.dart';

import '../../data/same_sort.dart';
import '../../engine/engine_api.dart';
import '../office_theme.dart';
import '../page_scope.dart';
import 'approval_here.dart';

class SameSortPage extends StatefulWidget {
  const SameSortPage({super.key, required this.api, this.between});
  final EngineApi api;

  /// Only what lies between these two suppliers, by their numbers.
  final (String, String)? between;

  @override
  State<SameSortPage> createState() => _SameSortPageState();
}

class _SameSortPageState extends State<SameSortPage> {
  final TextEditingController _name = TextEditingController();
  final Set<String> _later = <String>{};
  final Set<int> _off = <int>{};
  SameSorts? _all;
  bool _failed = false, _busy = false;
  String? _problem, _open;

  static const TextStyle _quiet = TextStyle(color: OfficeColors.quiet, height: 1.4);

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void dispose() {
    _name.dispose();
    super.dispose();
  }

  SortAsk? get _ask => _all?.asks.where((a) => !_later.contains(a.key)).firstOrNull;

  Future<void> _load() async {
    SameSorts? all;
    try {
      final b = widget.between, r = await widget.api.read('/engine/sorts${b == null ? '' : '?supplierId=${b.$1}&otherId=${b.$2}'}');
      all = parseSameSorts(r.status, r.body);
    } on Object {
      all = null;
    }
    if (!mounted) return;
    setState(() {
      _failed = all == null && _all == null;
      _all = all ?? _all;
      _fresh();
    });
  }

  void _fresh() {
    _off.clear();
    _open = null;
    _problem = null;
    _name.text = _ask?.name ?? '';
  }

  Future<void> _send(Map<String, Object?> payload, String said) async {
    setState(() {
      _busy = true;
      _problem = null;
    });
    final sent = await sendForm(context, widget.api, 'item.sort.set', payload, said);
    if (!mounted) return;
    setState(() {
      _busy = false;
      _problem = sent.problem;
    });
    if (sent.waiting) {
      ScaffoldMessenger.maybeOf(context)?.showSnackBar(const SnackBar(content: Text(sentToWait)));
      if (_ask != null && payload['off'] == null) _later.add(_ask!.key);
    }
    if (sent.settled || sent.waiting) await _load();
  }

  Future<void> _yes(SortAsk a) async {
    final ids = a.itemIds.where((i) => !_off.contains(i)).toList(), name = _name.text.trim();
    if (name.isEmpty) return setState(() => _problem = 'Give it a name, so that you know it when you see it.');
    if (<SortSide>[a.a, a.b].any((s) => s.items.every((i) => _off.contains(i.id)))) return setState(() => _problem = 'Leave at least one product of each in it.');
    await _send(<String, Object?>{if (a.intoId != null) 'sortId': a.intoId, 'name': name, 'itemIds': ids}, '${a.a.label} from ${a.a.supplier} and ${a.b.label} from ${a.b.supplier} are the same sort');
  }

  Future<void> _no(SortAsk a) async {
    final api = widget.api;
    if (api is! SameSortApi) return;
    setState(() => _busy = true);
    String? wrong;
    try {
      final r = await (api as SameSortApi).notTheSame(<int>[for (final i in a.a.items) i.id], <int>[for (final i in a.b.items) i.id]);
      if (r.status != 200) wrong = 'That could not be kept just now. Try again.';
    } on Object {
      wrong = 'That could not be kept just now. Check your signal and try again.';
    }
    if (!mounted) return;
    setState(() {
      _busy = false;
      _problem = wrong;
      if (wrong == null) {
        _later.add(a.key);
        _fresh();
      }
    });
  }

  Widget _products(String key, SortSide s, Widget Function(SortProduct) line) => Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        TextButton(
          key: Key('$key-products'),
          style: TextButton.styleFrom(padding: EdgeInsets.zero, alignment: Alignment.centerLeft),
          onPressed: () => setState(() => _open = _open == key ? null : key),
          child: Text(_open == key ? 'Hide the products' : s.items.length == 1 ? 'See the product' : 'See all ${s.items.length} products'),
        ),
        if (_open == key) for (final i in s.items) line(i),
      ]);

  Widget _side(String key, SortSide s, String unit) => Padding(
        padding: const EdgeInsets.only(top: 14),
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Text(s.supplier, style: _quiet),
          Text(s.label, key: Key('$key-label'), style: const TextStyle(fontSize: 19, fontWeight: FontWeight.w700, height: 1.25)),
          Text(s.words(unit), style: const TextStyle(fontSize: 16, height: 1.4)),
          _products(key, s, (i) => CheckboxListTile(
                key: Key('sort-pick-${i.id}'),
                contentPadding: EdgeInsets.zero,
                controlAffinity: ListTileControlAffinity.leading,
                dense: true,
                title: Text(i.name, style: const TextStyle(fontSize: 15)),
                value: !_off.contains(i.id),
                onChanged: (v) => setState(() => v == true ? _off.remove(i.id) : _off.add(i.id)),
              )),
        ]),
      );

  List<Widget> _asking(SortAsk a, int left) => <Widget>[
        Text('Are these the same sort?', key: const Key('sort-question'), style: officeFigure(size: 24)),
        if (a.intoName != null) Padding(padding: const EdgeInsets.only(top: 6), child: Text('A yes adds it to "${a.intoName}".', style: _quiet)),
        _side('sort-a', a.a, a.unit),
        const Divider(height: 26, color: OfficeColors.line),
        _side('sort-b', a.b, a.unit),
        if (a.sizeUnsaid) const Padding(padding: EdgeInsets.only(top: 8), child: Text('They do not both give a size, so check that first.', key: Key('sort-size'), style: TextStyle(color: OfficeColors.orb, height: 1.4))),
        TextField(key: const Key('sort-name'), controller: _name, maxLength: 80, decoration: const InputDecoration(labelText: 'Call it', counterText: '')),
        if (_problem != null) Padding(padding: const EdgeInsets.only(top: 12), child: Text(_problem!, key: const Key('sort-problem'), style: const TextStyle(color: OfficeColors.orb))),
        Padding(padding: const EdgeInsets.only(top: 18), child: FilledButton(key: const Key('sort-yes'), style: FilledButton.styleFrom(minimumSize: const Size.fromHeight(52)), onPressed: _busy ? null : () => _yes(a), child: Text(_busy ? 'One moment…' : 'Yes, the same sort'))),
        Wrap(alignment: WrapAlignment.spaceBetween, crossAxisAlignment: WrapCrossAlignment.center, children: [
          TextButton(key: const Key('sort-no'), onPressed: _busy ? null : () => _no(a), child: const Text('No, different')),
          TextButton(key: const Key('sort-later'), onPressed: _busy ? null : () => setState(() {
                _later.add(a.key);
                _fresh();
              }), child: Text(left > 1 ? 'Later, ${left - 1} more to go' : 'Later')),
        ]),
      ];

  Widget _known(KnownSort s) => Column(key: Key('sort-known-${s.id}'), crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Padding(padding: const EdgeInsets.only(top: 18), child: Text(s.name, style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w700))),
        for (final (n, f) in s.from.indexed) ...[
          Padding(padding: const EdgeInsets.only(top: 4), child: Text('${f.supplier}: ${f.words(s.unit)}', style: _quiet)),
          _products('known-${s.id}-$n', f, (i) => Row(children: [
                Expanded(child: Text(i.name, style: const TextStyle(fontSize: 15))),
                IconButton(key: Key('sort-out-${i.id}'), tooltip: 'Take ${i.name} out', onPressed: _busy || s.itemIds.length < 3 ? null : () => _send(<String, Object?>{'sortId': s.id, 'name': s.name, 'itemIds': s.itemIds.where((x) => x != i.id).toList()}, '${i.name} is not ${s.name}'), icon: const Icon(Icons.close, size: 20)),
              ])),
        ],
        Align(alignment: Alignment.centerLeft, child: TextButton(key: Key('sort-end-${s.id}'), style: TextButton.styleFrom(padding: EdgeInsets.zero), onPressed: _busy ? null : () => _send(<String, Object?>{'sortId': s.id, 'off': true}, '${s.name} are different things after all'), child: const Text('They are different after all'))),
      ]);

  @override
  Widget build(BuildContext context) {
    final all = _all, ask = _ask, seen = all == null ? 0 : all.asks.where((a) => _later.contains(a.key)).length;
    return PageTag.room('same_sort', label: 'which products are the same sort', child: Scaffold(
      backgroundColor: OfficeColors.daylight,
      appBar: AppBar(backgroundColor: OfficeColors.daylight),
      body: SafeArea(
        child: all == null
            ? Center(child: Text(_failed ? 'This could not be read just now.' : 'Reading…', key: const Key('sort-state')))
            : ListView(padding: const EdgeInsets.fromLTRB(20, 0, 20, 96), children: [
                if (ask != null) ..._asking(ask, all.askCount - seen) else ...[
                  Text(seen > 0 ? 'That is all of them' : 'Nothing to ask', key: const Key('sort-done'), style: officeFigure(size: 24)),
                  Padding(padding: const EdgeInsets.only(top: 6), child: Text(all.sorts.isEmpty && seen == 0 ? 'When two suppliers\' price lists hold things that look alike, you are asked here once. Then The Office can say who is the better buy.' : 'A new price list may bring more. You can also just say it: "Midlands click is the same as Tides click".', style: _quiet)),
                  if (_problem != null) Padding(padding: const EdgeInsets.only(top: 12), child: Text(_problem!, key: const Key('sort-problem'), style: const TextStyle(color: OfficeColors.orb))),
                ],
                if (all.sorts.isNotEmpty) Padding(padding: const EdgeInsets.only(top: 34), child: Text('What you said is the same', style: officeFigure(size: 19))),
                for (final s in all.sorts) _known(s),
              ]),
      ),
    ));
  }
}
