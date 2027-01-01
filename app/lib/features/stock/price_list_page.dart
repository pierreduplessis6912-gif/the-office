// Loading a supplier's price list (docs/decisions/price-list-load.md): whose it is, the file, the few things only a person knows (which price is paid, VAT, what a price is for), then every line beside the books, and one approval.
import 'package:file_picker/file_picker.dart';
import 'package:flutter/material.dart';

import '../../core/office_theme.dart';
import '../../core/page_scope.dart';
import '../../core/ui/approval_here.dart';
import '../../core/ui/crumb.dart';
import '../../core/ui/day_field.dart';
import '../../core/unit_words.dart';
import '../../data/price_list.dart';
import '../../data/quote_compare.dart' show refusalWords;
import '../../data/sent_once.dart';
import '../../engine/engine_api.dart';
import '../../slice_model.dart' show randFromMinor;
import 'choose_supplier.dart';
import 'price_list_lines.dart';

/// Chooses the file; null when the person changes their mind. Tests put their own here.
Future<(String, List<int>)?> Function() pickListFile = () async {
  final picked = await FilePicker.platform.pickFiles(type: FileType.custom, allowedExtensions: const <String>['xlsx', 'xls', 'pdf', 'csv', 'txt'], withData: true);
  final f = picked?.files.firstOrNull;
  return f?.bytes == null ? null : (f!.name, f.bytes!);
};

class PriceListPage extends StatefulWidget {
  const PriceListPage({super.key, required this.api, this.clock});
  final EngineApi api;
  final DateTime Function()? clock;

  @override
  State<PriceListPage> createState() => _PriceListPageState();
}

class _PriceListPageState extends State<PriceListPage> {
  (int, String)? _supplier;
  String _file = '';
  ReadList? _list;
  CheckedList? _checked;
  final ListAnswers _said = ListAnswers();
  final Set<int> _off = <int>{}, _fresh = <int>{};
  final TextEditingController _from = TextEditingController();
  bool _busy = false;
  String? _problem;

  PriceListApi get _api => widget.api as PriceListApi;

  @override
  void dispose() {
    _from.dispose();
    super.dispose();
  }

  Future<void> _chooseSupplier() async {
    final s = await chooseSupplier(context, widget.api);
    if (s == null || !mounted) return;
    setState(() {
      _supplier = s;
      _checked = null;
      _problem = null;
    });
  }

  Future<void> _chooseFile() async {
    (String, List<int>)? f;
    try {
      f = await pickListFile();
    } on Object {
      if (mounted) setState(() => _problem = 'That file could not be opened.');
      return;
    }
    if (f == null || !mounted) return;
    setState(() {
      _busy = true;
      _problem = null;
      _checked = null;
      _list = null;
    });
    ReadList? got;
    String? problem;
    try {
      final r = await _api.readPriceList(f.$2, f.$1);
      got = parseReadList(r.status, r.body);
      if (got == null) problem = refusalWords(r.body, 'That list could not be read.');
    } on Object catch (e) {
      problem = noAnswerWords(e, other: 'That list could not be read just now.');
    }
    if (!mounted) return;
    final now = (widget.clock ?? DateTime.now)();
    setState(() {
      _busy = false;
      _file = f!.$1;
      _problem = got?.problem ?? problem;
      _list = got == null || got.lines.isEmpty ? null : got;
      if (_list != null) _said.start(_list!);
      _from.text = got?.date ?? '${now.year}-${'${now.month}'.padLeft(2, '0')}-${'${now.day}'.padLeft(2, '0')}';
      _off.clear();
      _fresh.clear();
    });
  }

  void _answer(VoidCallback change) => setState(() {
        change();
        _checked = null;
        _problem = null;
      });

  Future<void> _check() async {
    final list = _list, supplier = _supplier;
    if (list == null || supplier == null) return;
    final missing = _said.missing(list);
    if (missing != null) return setState(() => _problem = missing);
    setState(() {
      _busy = true;
      _problem = null;
    });
    CheckedList? got;
    String? problem;
    try {
      final r = await _api.checkPriceList(_said.ask(supplier.$1, list));
      got = parseCheckedList(r.status, r.body);
      if (got == null) problem = refusalWords(r.body, 'The list could not be checked.');
    } on Object catch (e) {
      problem = noAnswerWords(e, other: 'The list could not be checked just now.');
    }
    if (!mounted) return;
    setState(() {
      _busy = false;
      _checked = got ?? _checked;
      _problem = problem;
    });
  }

  /// The lines that will be loaded: known ones whose price changed, new ones, and close ones the person answered.
  List<CheckedLine> get _going => <CheckedLine>[
        for (final l in _checked?.lines ?? const <CheckedLine>[])
          if (l.line != null && !_off.contains(l.n) && (l.status == 'known' || l.status == 'new' || (l.status == 'similar' && _fresh.contains(l.n)))) l,
      ];

  Future<void> _load() async {
    final going = _going;
    if (going.isEmpty) return;
    setState(() {
      _busy = true;
      _problem = null;
    });
    final name = _file.replaceFirst(RegExp(r'\.\w{2,5}$'), '').trim();
    final sent = await sendForm(context, widget.api, 'price_list.load', <String, Object?>{
      'supplierId': _supplier!.$1,
      'effectiveFrom': _from.text,
      if (name.isNotEmpty) 'listName': name.length > 100 ? name.substring(0, 100) : name,
      'lines': <Object?>[for (final l in going) l.line],
    }, 'Price list from ${_supplier!.$2}');
    if (!mounted) return;
    setState(() {
      _busy = false;
      _problem = sent.problem;
    });
    if (!sent.settled && !sent.waiting) return;
    if (sent.waiting) ScaffoldMessenger.maybeOf(context)?.showSnackBar(const SnackBar(content: Text(sentToWait)));
    Navigator.of(context).pop();
  }

  Widget _asks(String words, {String? below}) => Padding(
        padding: const EdgeInsets.only(top: 20, bottom: 6),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text(words, style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w600)),
          if (below != null) Text(below, style: const TextStyle(fontSize: 14, color: OfficeColors.quiet)),
        ]),
      );

  Widget _chips(List<Widget> chips) => Wrap(spacing: 8, runSpacing: 4, children: chips);

  List<Widget> _questions(ReadList list) {
    final shown = list.lines.where((l) => _said.costOf(l) != null).take(3).toList();
    return <Widget>[
      Text('${list.lines.length} lines with a price in $_file.${list.truncated ? ' It is longer than that: load the rest in a second file.' : ''}', key: const Key('list-found'), style: const TextStyle(color: OfficeColors.quiet)),
      _asks('Which price do you pay?'),
      _chips([
        for (final c in list.columns)
          FilterChip(key: Key('list-paid-${c.name}'), label: Text(c.name), selected: _said.paid.contains(c.name), onSelected: (on) => _answer(() {
                // two on the same line cannot both be what is paid
                if (on) _said.paid.removeWhere((p) => list.lines.any((l) => l.prices.containsKey(p) && l.prices.containsKey(c.name)));
                on ? _said.paid.add(c.name) : _said.paid.remove(c.name);
                if (on && _said.suggested == c.name) _said.suggested = null;
              })),
      ]),
      for (final l in shown) Padding(padding: const EdgeInsets.only(top: 4), child: Text('${l.name}: ${randFromMinor(_said.costOf(l)!)}', style: const TextStyle(fontSize: 14, color: OfficeColors.quiet))),
      if (list.columns.length > 1) ...[
        _asks('Is there a price they suggest you sell at?'),
        _chips([
          for (final c in list.columns)
            if (!_said.paid.contains(c.name)) ChoiceChip(key: Key('list-sell-${c.name}'), label: Text(c.name), selected: _said.suggested == c.name, onSelected: (_) => _answer(() => _said.suggested = c.name)),
          ChoiceChip(key: const Key('list-sell-none'), label: const Text('No'), selected: _said.suggested == null, onSelected: (_) => _answer(() => _said.suggested = null)),
        ]),
      ],
      _asks('Is VAT in these prices?', below: list.vat == null ? 'The list does not say.' : 'The list says it is ${list.vat == 'included' ? 'included' : 'not included'}.'),
      _chips([
        for (final (yes, words) in const <(bool, String)>[(false, 'No, VAT comes on top'), (true, 'Yes, included')]) ChoiceChip(key: Key('list-vat-$yes'), label: Text(words), selected: _said.vatIncluded == yes, onSelected: (_) => _answer(() => _said.vatIncluded = yes)),
      ]),
      if (list.withoutUnit > 0) ...[
        _asks('What are the prices for?', below: list.withoutUnit == list.lines.length ? 'The list does not say.' : '${list.withoutUnit} of the lines do not say.'),
        _chips([
          for (final u in const <String>['m2', 'm', 'each', 'length', 'roll', 'box', 'litre', 'kg']) ChoiceChip(key: Key('list-unit-$u'), label: Text(u == 'each' ? 'Each' : 'A ${u == 'm' ? 'metre' : unitWord(u)}'), selected: _said.unit == u, onSelected: (_) => _answer(() => _said.unit = u)),
        ]),
      ],
      Padding(padding: const EdgeInsets.only(top: 12), child: DayField(key: const Key('list-from'), controller: _from, label: 'Prices from')),
    ];
  }

  @override
  Widget build(BuildContext context) {
    final list = _list, checked = _checked, going = _going.length;
    return PageTag.room('items', label: "a supplier's price list", child: Scaffold(
      backgroundColor: OfficeColors.daylight,
      body: SafeArea(
        child: ListView(padding: const EdgeInsets.fromLTRB(20, 8, 20, 24), children: [
          Crumb(path: const <String>['Stock', 'Price list'], onBack: (_) => Navigator.of(context).maybePop()),
          Text('Load a price list', style: officeFigure(size: 24)),
          const Padding(padding: EdgeInsets.only(top: 6, bottom: 4), child: Text('An Excel file, a PDF or a CSV from a supplier. You see every line before anything is recorded.', style: TextStyle(color: OfficeColors.quiet, height: 1.4))),
          ListTile(key: const Key('list-supplier'), contentPadding: EdgeInsets.zero, leading: const Icon(Icons.storefront_outlined), title: Text(_supplier?.$2 ?? 'Whose list is it?'), trailing: const Icon(Icons.chevron_right), onTap: _busy ? null : _chooseSupplier),
          ListTile(key: const Key('list-file'), contentPadding: EdgeInsets.zero, enabled: _supplier != null, leading: const Icon(Icons.upload_file), title: Text(_file.isEmpty || list == null ? 'Choose the file' : _file), trailing: const Icon(Icons.chevron_right), onTap: _busy || _supplier == null ? null : _chooseFile),
          if (_busy) const Padding(padding: EdgeInsets.symmetric(vertical: 12), child: LinearProgressIndicator()),
          if (list != null) ..._questions(list),
          if (_problem != null) Padding(padding: const EdgeInsets.only(top: 14), child: Text(_problem!, key: const Key('list-problem'), style: const TextStyle(color: OfficeColors.care))),
          if (list != null && checked == null)
            Padding(
              padding: const EdgeInsets.only(top: 18),
              child: FilledButton(key: const Key('list-check'), style: FilledButton.styleFrom(minimumSize: const Size.fromHeight(52)), onPressed: _busy ? null : _check, child: const Text('Check it against my products')),
            ),
          if (checked != null) ...[
            PriceListLines(
              checked: checked,
              off: _off,
              fresh: _fresh,
              onToggle: (l) => setState(() => _off.contains(l.n) ? _off.remove(l.n) : _off.add(l.n)),
              onAll: (lines, on) => setState(() => on ? _off.removeAll(lines.map((l) => l.n)) : _off.addAll(lines.map((l) => l.n))),
              onNew: (l) => setState(() => _fresh.contains(l.n) ? _fresh.remove(l.n) : _fresh.add(l.n)),
              onIs: _busy ? null : (l, itemId) {
                _said.isItem[l.n] = itemId;
                _check();
              },
            ),
            Padding(
              padding: const EdgeInsets.only(top: 18),
              child: FilledButton(
                key: const Key('list-load'),
                style: FilledButton.styleFrom(minimumSize: const Size.fromHeight(52)),
                onPressed: _busy || going == 0 ? null : _load,
                child: Text(going == 0 ? 'Nothing to load' : going == 1 ? 'Load 1 price' : 'Load $going prices'),
              ),
            ),
          ],
        ]),
      ),
    ));
  }
}
