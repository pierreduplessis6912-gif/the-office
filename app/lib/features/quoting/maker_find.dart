// Finding what to put on a quote: a few letters of the product or its supplier, with what it costs and what it would sell at; or the line exactly as it was typed, when it is nothing on the books.
import 'dart:async';

import 'package:flutter/material.dart';

import '../../core/office_theme.dart';
import '../../core/plain_words.dart';
import '../../data/quote_draft.dart';
import '../../slice_model.dart' show randFromMinor;
import 'maker_words.dart';

class MakerFind extends StatefulWidget {
  const MakerFind({super.key, required this.api, required this.marginPercent, required this.onProduct, required this.onWords});
  final QuoteDraftApi api;

  /// The margin the quote is at, so the price shown is the price it goes on at.
  final double? marginPercent;
  final ValueChanged<DraftProduct> onProduct;
  final ValueChanged<String> onWords;

  @override
  State<MakerFind> createState() => MakerFindState();
}

class MakerFindState extends State<MakerFind> {
  /// The red button leads here when there is nothing on the quote yet.
  void start() => _at.requestFocus();

  final TextEditingController _words = TextEditingController();
  final FocusNode _at = FocusNode();
  List<DraftProduct> _found = const <DraftProduct>[];
  bool _failed = false, _looked = false;
  Timer? _wait;
  int _seq = 0;

  @override
  void initState() {
    super.initState();
    _at.addListener(_onFocus);
  }

  @override
  void dispose() {
    _wait?.cancel();
    _words.dispose();
    _at.dispose();
    super.dispose();
  }

  void _onFocus() {
    if (!_at.hasFocus) return;
    if (!_looked) _look();
    // the box goes to the top of what is left above the keyboard, so there is room for what is found
    Timer(const Duration(milliseconds: 350), () {
      if (mounted && _at.hasFocus) Scrollable.ensureVisible(context, duration: const Duration(milliseconds: 200));
    });
  }

  void _typed(String _) {
    setState(() {});
    _wait?.cancel();
    _wait = Timer(const Duration(milliseconds: 220), _look);
  }

  Future<void> _look() async {
    final mine = ++_seq;
    List<DraftProduct>? got;
    try {
      final r = await widget.api.quoteProducts(_words.text.trim(), marginPercent: widget.marginPercent);
      got = parseProducts(r.status, r.body);
    } on Object {
      got = null;
    }
    if (!mounted || mine != _seq) return;
    setState(() {
      _looked = true;
      _failed = got == null;
      _found = got ?? const <DraftProduct>[];
    });
  }

  void _done(VoidCallback chosen) {
    _wait?.cancel();
    _seq++;
    _words.clear();
    _at.unfocus();
    setState(() {
      _found = const <DraftProduct>[];
      _looked = false;
    });
    chosen();
  }

  Widget _hit(Key key, String name, String below, String price, String belowPrice, VoidCallback onTap) => InkWell(
        key: key,
        onTap: onTap,
        child: Container(
          constraints: const BoxConstraints(minHeight: 52),
          padding: const EdgeInsets.symmetric(vertical: 9),
          decoration: const BoxDecoration(border: Border(bottom: BorderSide(color: OfficeColors.line))),
          child: Row(children: [
            Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [Text(name, style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w600)), if (below.isNotEmpty) Text(below, style: const TextStyle(fontSize: 14, color: OfficeColors.quiet))])),
            const SizedBox(width: 12),
            Column(crossAxisAlignment: CrossAxisAlignment.end, children: [if (price.isNotEmpty) Text(price, style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w600)), if (belowPrice.isNotEmpty) Text(belowPrice, style: const TextStyle(fontSize: 14, color: OfficeColors.quiet))]),
          ]),
        ),
      );

  Widget _product(DraftProduct p) {
    final below = <String>[
      if (p.costMinor != null) 'Costs ${randFromMinor(p.costMinor!)}${p.supplierName == null ? '' : ', ${p.supplierName}'}',
      if (p.goesWith.isNotEmpty) 'with ${p.goesWith.map((g) => g.toLowerCase()).join(', ')}',
    ].join('\n');
    return _hit(Key('maker-found-${p.itemId}'), plain(p.name), below, p.unitPriceMinor == null ? '' : randFromMinor(p.unitPriceMinor!), p.unit.isEmpty || p.unit == 'each' ? '' : 'a ${many(unitWord(p.unit), 1000)}', () => _done(() => widget.onProduct(p)));
  }

  @override
  Widget build(BuildContext context) {
    final typed = _words.text.trim(), open = _at.hasFocus || typed.isNotEmpty;
    return Padding(
      padding: const EdgeInsets.fromLTRB(20, 14, 20, 0),
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        TextField(
          key: const Key('maker-find'),
          controller: _words,
          focusNode: _at,
          onChanged: _typed,
          textCapitalization: TextCapitalization.sentences,
          decoration: InputDecoration(
            hintText: 'Add a product or some work',
            prefixIcon: const Icon(Icons.add, color: OfficeColors.orb),
            filled: true,
            fillColor: OfficeColors.paper,
            contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
            enabledBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(26), borderSide: const BorderSide(color: OfficeColors.edge)),
            focusedBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(26), borderSide: const BorderSide(color: OfficeColors.orb, width: 1.5)),
          ),
        ),
        if (open) ...[
          for (final p in _found) _product(p),
          if (_failed) const Padding(padding: EdgeInsets.only(top: 10), child: Text('Your products could not be read. You can still type the line as you want it.', style: TextStyle(fontSize: 14, color: OfficeColors.quiet))),
          if (_looked && !_failed && _found.isEmpty && typed.isEmpty) const Padding(padding: EdgeInsets.only(top: 10), child: Text('No products on your books yet. Type the line as you want it.', style: TextStyle(fontSize: 14, color: OfficeColors.quiet))),
          if (typed.isNotEmpty) _hit(const Key('maker-as-typed'), 'Add “$typed” as typed', 'You give the price; no cost is known', '', '', () => _done(() => widget.onWords(typed))),
        ],
      ]),
    );
  }
}
