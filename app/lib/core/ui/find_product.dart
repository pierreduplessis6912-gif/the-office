// Finding one product by a few letters of its name, its code or its supplier, on a sheet of its own.
import 'dart:async';

import 'package:flutter/material.dart';

import '../../data/quote_draft.dart';
import '../../engine/engine_api.dart';
import '../office_theme.dart';

Future<DraftProduct?> findProduct(BuildContext context, EngineApi api, String title) => showModalBottomSheet<DraftProduct>(
      context: context,
      isScrollControlled: true,
      backgroundColor: OfficeColors.paper,
      shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(26))),
      builder: (_) => _FindProduct(api: api as QuoteDraftApi, title: title),
    );

class _FindProduct extends StatefulWidget {
  const _FindProduct({required this.api, required this.title});
  final QuoteDraftApi api;
  final String title;

  @override
  State<_FindProduct> createState() => _FindProductState();
}

class _FindProductState extends State<_FindProduct> {
  final TextEditingController _words = TextEditingController();
  List<DraftProduct>? _found;
  bool _failed = false;
  Timer? _wait;
  int _seq = 0;

  @override
  void initState() {
    super.initState();
    _look();
  }

  @override
  void dispose() {
    _wait?.cancel();
    _words.dispose();
    super.dispose();
  }

  Future<void> _look() async {
    final mine = ++_seq;
    List<DraftProduct>? got;
    try {
      final r = await widget.api.quoteProducts(_words.text.trim());
      got = parseProducts(r.status, r.body);
    } on Object {
      got = null;
    }
    if (!mounted || mine != _seq) return;
    setState(() {
      _found = got;
      _failed = got == null;
    });
  }

  @override
  Widget build(BuildContext context) {
    final found = _found ?? const <DraftProduct>[];
    return SafeArea(
      child: Padding(
        padding: EdgeInsets.fromLTRB(20, 20, 20, 12 + MediaQuery.viewInsetsOf(context).bottom),
        child: ConstrainedBox(
          constraints: BoxConstraints(maxHeight: MediaQuery.sizeOf(context).height * 0.7),
          child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            Text(widget.title, style: officeFigure(size: 21)),
            TextField(key: const Key('find-product'), controller: _words, maxLength: 100, decoration: const InputDecoration(labelText: 'A product, a code or a supplier', counterText: ''), onChanged: (_) {
              _wait?.cancel();
              _wait = Timer(const Duration(milliseconds: 220), _look);
            }),
            Flexible(
              child: ListView(shrinkWrap: true, padding: const EdgeInsets.only(top: 8), children: [
                if (_failed) const Text('Your products could not be read just now.', style: TextStyle(color: OfficeColors.quiet)),
                if (_found != null && found.isEmpty) const Text('Nothing found. Add it under Stock first, or load the supplier’s price list.', style: TextStyle(color: OfficeColors.quiet)),
                for (final p in found) ListTile(key: Key('found-product-${p.itemId}'), contentPadding: EdgeInsets.zero, title: Text(p.name), subtitle: p.supplierName == null ? null : Text(p.supplierName!), onTap: () => Navigator.of(context).pop(p)),
              ]),
            ),
          ]),
        ),
      ),
    );
  }
}
