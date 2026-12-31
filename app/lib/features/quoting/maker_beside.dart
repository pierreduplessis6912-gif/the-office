// Another product beside the one on the quote (docs/decisions/quote-page.md): what else could go there with what the whole quote would then come to, the two side by side, and then one of them or both. Every total is the engine's.
import 'dart:async';

import 'package:flutter/material.dart';

import '../../core/office_theme.dart';
import '../../core/plain_words.dart';
import '../../data/quote_draft.dart';
import '../../data/quote_said.dart';
import '../../slice_model.dart' show randFromMinor;
import 'maker_words.dart';
import 'making.dart';

const Color _good = Color(0xFF2F6B46);
const TextStyle _quiet = TextStyle(fontSize: 14, color: OfficeColors.quiet, height: 1.35), _strong = TextStyle(fontSize: 16, fontWeight: FontWeight.w600, height: 1.3);

int totalOf(DraftView v) => v.grossMinor ?? v.netMinor;

/// "R1,240.00 more", "R600.00 less", "the same price".
String against(int now, int was) => now == was ? 'the same price' : '${randFromMinor((now - was).abs())} ${now > was ? 'more' : 'less'}';

Future<T?> _sheet<T>(BuildContext context, Widget child) => showModalBottomSheet<T>(
      context: context,
      isScrollControlled: true,
      backgroundColor: OfficeColors.daylight,
      shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(26))),
      constraints: BoxConstraints(maxWidth: 560, maxHeight: MediaQuery.sizeOf(context).height * 0.9),
      builder: (_) => child,
    );

/// Finds another product for [row] and shows the two beside each other. Nothing is on the quote until the person says so.
Future<void> compareAnother(BuildContext context, Making m, DraftRow row) async {
  final p = await _sheet<DraftProduct>(context, _Others(making: m, row: row));
  if (p != null && context.mounted) await besideThis(context, m, row.key, p);
}

Future<void> besideThis(BuildContext context, Making m, String key, DraftProduct p) async {
  final other = m.withProduct(key, p), view = await m.workOut(other), here = m.view;
  if (!context.mounted || here == null) return;
  if (view == null) return m.tell('${shortName(p.name)} could not be worked out just now. Try again.');
  final kept = await _sheet<int>(context, OptionsBeside(views: <DraftView>[here, view], both: 'Offer both'));
  if (kept == 2) {
    m.offerBoth(other);
  } else if (kept == 1) {
    m.useOnly(other, nameOfOption(view, here));
  }
}

/// The two that are on the quote, beside each other.
Future<void> lookBeside(BuildContext context, Making m) async {
  final views = m.views.whereType<DraftView>().toList();
  if (views.length != 2) return;
  final kept = await _sheet<int>(context, OptionsBeside(views: views, both: 'Keep both on the quote'));
  if (kept == 0 || kept == 1) m.useOnly(m.quote.options[kept!], m.optionName(kept));
}

/// "Show her the ash one too": the product that was said, beside what is there.
Future<void> besideSaid(BuildContext context, Making m, SaidChange c) async {
  final key = c.key;
  if (key == null) return;
  if (m.two) return m.tell('There are two options on this quote already. Take one off first.');
  final r = await (m.api as QuoteDraftApi).quoteProducts(c.name), p = parseProducts(r.status, r.body)?.where((p) => p.itemId == c.itemId).firstOrNull;
  if (p != null && context.mounted) await besideThis(context, m, key, p);
}

/// Which of the two the customer took: 1 or 2.
Future<int?> whichTaken(BuildContext context, Making m) => _sheet<int>(
      context,
      Builder(
        builder: (c) => SafeArea(
          child: Padding(
            padding: const EdgeInsets.fromLTRB(20, 22, 20, 12),
            child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              Text('Which one did they take?', style: officeFigure(size: 22)),
              for (var i = 1; i <= 2; i++) ListTile(key: Key('maker-took-$i'), contentPadding: EdgeInsets.zero, minTileHeight: 56, title: Text(m.optionName(i - 1)), onTap: () => Navigator.of(c).pop(i)),
            ]),
          ),
        ),
      ),
    );

class _Others extends StatefulWidget {
  const _Others({required this.making, required this.row});
  final Making making;
  final DraftRow row;

  @override
  State<_Others> createState() => _OthersState();
}

class _OthersState extends State<_Others> {
  final TextEditingController _find = TextEditingController();
  List<DraftProduct>? _found;
  final Map<int, DraftView?> _worked = <int, DraftView?>{};
  bool _failed = false;
  Timer? _wait;
  int _seq = 0;

  @override
  void initState() {
    super.initState();
    unawaited(_look());
  }

  @override
  void dispose() {
    _wait?.cancel();
    _find.dispose();
    super.dispose();
  }

  Future<void> _look() async {
    final mine = ++_seq, m = widget.making, row = widget.row, words = _find.text.trim();
    List<DraftProduct>? got;
    try {
      final margin = m.view?.marginPercent, r = await (m.api as QuoteDraftApi).quoteProducts(words, marginPercent: margin == null || margin < 0 ? null : margin);
      got = parseProducts(r.status, r.body);
    } on Object {
      got = null;
    }
    if (!mounted || mine != _seq) return;
    final on = <int?>{for (final r in m.view!.rows) r.itemId}, like = plain(row.description).toLowerCase().split(RegExp('[^a-z0-9]+')).where((w) => w.length > 3).toSet();
    // a line in the person's own words may be one of these by name: that is not another one either
    final named = <String>{for (final r in m.view!.rows) r.description.toLowerCase()};
    int near(DraftProduct p) => like.where(p.name.toLowerCase().contains).length;
    // sold by the same measure, or it cannot take its place; the most alike first
    final list = got?.where((p) => !on.contains(p.itemId) && !named.contains(p.name.toLowerCase()) && (words.isNotEmpty || unitWord(p.unit) == unitWord(row.unit ?? ''))).toList()?..sort((a, b) => near(b) - near(a));
    setState(() {
      _failed = got == null;
      _found = list?.take(8).toList();
    });
    for (final p in _found ?? const <DraftProduct>[]) {
      if (_worked.containsKey(p.itemId)) continue;
      final v = await m.workOut(m.withProduct(row.key, p));
      if (!mounted || mine != _seq) return;
      setState(() => _worked[p.itemId] = v);
    }
  }

  @override
  Widget build(BuildContext context) {
    final m = widget.making, here = m.view!, was = totalOf(here), list = _found;
    return SafeArea(
      child: Padding(
        padding: EdgeInsets.fromLTRB(20, 22, 20, 8 + MediaQuery.viewInsetsOf(context).bottom),
        child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Text('Compare with ${shortName(widget.row.description)}', style: officeFigure(size: 22)),
          Text('Same room, same work. The total is for the whole quote.', style: _quiet),
          TextField(
            key: const Key('beside-find'),
            controller: _find,
            decoration: const InputDecoration(hintText: 'Find another product', prefixIcon: Icon(Icons.search)),
            onChanged: (_) {
              _wait?.cancel();
              _wait = Timer(const Duration(milliseconds: 250), _look);
            },
          ),
          Flexible(
            child: ListView(shrinkWrap: true, children: [
              if (list == null && !_failed) const Padding(padding: EdgeInsets.symmetric(vertical: 16), child: Text('Reading…', style: _quiet)),
              if (_failed) const Padding(padding: EdgeInsets.symmetric(vertical: 16), child: Text('Your products could not be read just now. Close this and try again.', style: _quiet)),
              if (list != null && list.isEmpty) Padding(padding: const EdgeInsets.symmetric(vertical: 16), child: Text(_find.text.trim().isEmpty ? 'Nothing else on your books is sold by the same measure.' : 'Nothing found.', style: _quiet)),
              for (final p in list ?? const <DraftProduct>[]) _one(p, was),
            ]),
          ),
        ]),
      ),
    );
  }

  Widget _one(DraftProduct p, int was) {
    final v = _worked[p.itemId], ready = _worked.containsKey(p.itemId), priced = v != null && v.unpriced == 0;
    return InkWell(
      key: Key('beside-${p.itemId}'),
      onTap: () => Navigator.of(context).pop(p),
      child: Container(
        constraints: const BoxConstraints(minHeight: 60),
        padding: const EdgeInsets.symmetric(vertical: 10),
        decoration: const BoxDecoration(border: Border(bottom: BorderSide(color: OfficeColors.line))),
        child: Row(children: [
          Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [Text(plain(p.name), style: _strong), if (p.goesWith.isNotEmpty) Text('with ${p.goesWith.map((g) => g.toLowerCase()).join(', ')}', style: _quiet)])),
          const SizedBox(width: 12),
          Column(crossAxisAlignment: CrossAxisAlignment.end, children: [
            Text(!ready ? '…' : priced ? randFromMinor(totalOf(v)) : 'No price yet', style: _strong),
            if (priced) Text(against(totalOf(v), was), style: _quiet),
          ]),
        ]),
      ),
    );
  }
}

/// Two ways of doing the job, beside each other. Answers 0 or 1 for only that one, 2 for both.
class OptionsBeside extends StatelessWidget {
  const OptionsBeside({super.key, required this.views, required this.both});
  final List<DraftView> views;
  final String both;

  @override
  Widget build(BuildContext context) => SafeArea(
        child: SingleChildScrollView(
          padding: const EdgeInsets.fromLTRB(16, 22, 16, 12),
          child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            Text('Side by side', style: officeFigure(size: 22)),
            const SizedBox(height: 12),
            IntrinsicHeight(child: Row(crossAxisAlignment: CrossAxisAlignment.stretch, children: [Expanded(child: _card(context, 0)), const SizedBox(width: 10), Expanded(child: _card(context, 1))])),
            const SizedBox(height: 14),
            FilledButton(key: const Key('beside-both'), style: FilledButton.styleFrom(minimumSize: const Size.fromHeight(52), shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(26))), onPressed: () => Navigator.of(context).pop(2), child: Text(both)),
            const Padding(padding: EdgeInsets.only(top: 8), child: Text('Your customer sees both, each with its own price, and says which one.', textAlign: TextAlign.center, style: _quiet)),
          ]),
        ),
      );

  Widget _card(BuildContext context, int i) {
    final v = views[i], w = views[i == 0 ? 1 : 0], name = nameOfOption(v, w), other = <String>{for (final r in w.rows) r.description};
    final own = v.rows.where((r) => !other.contains(r.description)).toList(), diff = totalOf(v) - totalOf(w);
    return Container(
      key: Key('beside-card-$i'),
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(color: OfficeColors.paper, borderRadius: BorderRadius.circular(16), border: Border.all(color: OfficeColors.line)),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text(name, style: _strong),
        const SizedBox(height: 6),
        FittedBox(fit: BoxFit.scaleDown, alignment: Alignment.centerLeft, child: Text(v.unpriced > 0 ? 'No price yet' : randFromMinor(totalOf(v)), key: Key('beside-total-$i'), style: officeFigure(size: 22))),
        if (i == 1 && v.unpriced == 0 && w.unpriced == 0) Text(diff == 0 ? 'The same price' : against(totalOf(v), totalOf(w)), style: _quiet),
        if (v.costShown && v.costedLines > 0) Padding(padding: const EdgeInsets.only(top: 6), child: Text('You keep ${randFromMinor(v.profitMinor)}${v.marginPercent == null ? '' : ', ${v.marginPercent!.toStringAsFixed(1)}%'}', style: _quiet.copyWith(color: v.profitMinor < 0 ? OfficeColors.care : _good))),
        for (final r in own) Padding(padding: const EdgeInsets.only(top: 6), child: Text('${howMuch(r.quantityMilli, r.unit)}${r.unit == null || r.unit == 'each' ? '' : ' of'} ${shortName(r.description).toLowerCase()}', style: _quiet)),
        const Spacer(),
        const SizedBox(height: 8),
        TextButton(key: Key('beside-only-$i'), style: TextButton.styleFrom(padding: EdgeInsets.zero, minimumSize: const Size(0, 48)), onPressed: () => Navigator.of(context).pop(i), child: const Text('Use only this')),
      ]),
    );
  }
}

/// The two options of a quote at the top of its page: which one is in view, each with its price.
class MakerTabs extends StatelessWidget {
  const MakerTabs({super.key, required this.making, required this.onBeside, this.chosen});
  final Making making;
  final VoidCallback? onBeside;

  /// The one the customer said they would like.
  final int? chosen;

  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.fromLTRB(16, 0, 16, 8),
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Row(children: [for (var i = 0; i < 2; i++) ...[if (i > 0) const SizedBox(width: 8), Expanded(child: _tab(i))]]),
          if (onBeside != null) Align(alignment: Alignment.centerLeft, child: TextButton(key: const Key('maker-beside'), onPressed: onBeside, child: const Text('Side by side'))),
        ]),
      );

  Widget _tab(int i) {
    final v = i < making.views.length ? making.views[i] : null, on = making.quote.at == i;
    return Semantics(
      button: true,
      selected: on,
      child: InkWell(
        key: Key('maker-tab-$i'),
        borderRadius: BorderRadius.circular(14),
        onTap: () => making.look(i),
        child: Container(
          constraints: const BoxConstraints(minHeight: 52),
          padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
          decoration: BoxDecoration(color: on ? OfficeColors.paper : null, borderRadius: BorderRadius.circular(14), border: Border.all(color: on ? OfficeColors.ink : OfficeColors.edge, width: on ? 1.5 : 1)),
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text('${chosen == i + 1 ? 'Chosen: ' : ''}${making.optionName(i)}', maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(fontSize: 14, fontWeight: on ? FontWeight.w600 : FontWeight.w400)),
            Text(v == null ? '…' : v.unpriced > 0 ? 'No price yet' : randFromMinor(totalOf(v)), style: _quiet),
          ]),
        ),
      ),
    );
  }
}
