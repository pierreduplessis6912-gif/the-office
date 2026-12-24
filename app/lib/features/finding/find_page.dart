// Find (docs/decisions/finding.md): one box for anything that was recorded. A name, a number, an amount, a date or a word on a line; or one kind after the other, whatever its state.
import '../../core/page_scope.dart';
import 'dart:async';

import 'package:flutter/material.dart';

import '../../core/office_theme.dart';
import '../../core/ui/crumb.dart';
import '../../core/ui/found_list.dart';
import '../../data/finder.dart';

/// The engine's kinds and the words for them; null is everything.
const List<(String?, String)> findKinds = <(String?, String)>[
  (null, 'Everything'), ('invoices', 'Invoices'), ('bills', 'Bills'), ('expenses', 'Expenses'), ('payments', 'Payments'), ('orders', 'Orders'), ('deliveries', 'Deliveries'), ('quotes', 'Quotations'), ('jobs', 'Jobs'),
  ('people', 'Customers and suppliers'), ('items', 'Stock items'), ('credits', 'Credit and debit notes'), ('papers', 'Papers'), ('messages', 'Messages'), ('leads', 'Leads'), ('cases', 'Service cases'), ('assets', 'Vehicles and tools'),
];

/// The room the orb is told it is in: the kind chosen, or the whole search.
String findRoom(String? kind) => kind == null ? 'find' : (kind == 'messages' ? 'inbox' : kind);

class FindPage extends StatefulWidget {
  const FindPage({super.key, required this.api, required this.door});
  final FinderApi api;
  final FoundDoor door;

  @override
  State<FindPage> createState() => _FindPageState();
}

class _FindPageState extends State<FindPage> {
  final TextEditingController _box = TextEditingController();
  Timer? _wait;
  String _text = '';
  String? _kind;

  @override
  void dispose() {
    _wait?.cancel();
    _box.dispose();
    super.dispose();
  }

  /// Asks once the typing pauses, not at every letter.
  void _typed(String v) {
    _wait?.cancel();
    _wait = Timer(const Duration(milliseconds: 350), () => _ask(v));
  }

  void _ask(String v) {
    _wait?.cancel();
    if (mounted && v.trim() != _text) setState(() => _text = v.trim());
  }

  Widget _chip((String?, String) k) => ChoiceChip(key: Key('find-kind-${k.$1 ?? 'all'}'), label: Text(k.$2), selected: _kind == k.$1, onSelected: (_) => setState(() => _kind = k.$1));

  /// Every kind is in plain sight until something is typed or chosen; then they make room for what was found, the chosen one first.
  Widget _kinds() {
    if (_text.isEmpty && _kind == null) return Wrap(spacing: 8, children: [for (final k in findKinds) _chip(k)]);
    final chosen = findKinds.where((k) => k.$1 == _kind);
    return SingleChildScrollView(
      scrollDirection: Axis.horizontal,
      child: Row(children: [for (final k in <(String?, String)>[...chosen, ...findKinds.where((k) => k.$1 != _kind)]) Padding(padding: const EdgeInsets.only(right: 8), child: _chip(k))]),
    );
  }

  @override
  Widget build(BuildContext context) => PageTag.room(findRoom(_kind), label: _text.isEmpty ? 'everything recorded' : 'what matches “$_text”', text: _text, child: Scaffold(
        backgroundColor: OfficeColors.daylight,
        body: SafeArea(
          child: ListView(padding: const EdgeInsets.fromLTRB(20, 12, 20, 88), children: [
            Crumb(path: const <String>['Everything', 'Find'], onBack: (_) => Navigator.of(context).maybePop()),
            const SizedBox(height: 14),
            TextField(
              key: const Key('find-box'),
              controller: _box,
              autofocus: true,
              textInputAction: TextInputAction.search,
              onChanged: _typed,
              onSubmitted: _ask,
              maxLength: 120,
              decoration: const InputDecoration(labelText: 'A name, a number, an amount or a word', hintText: 'Floornet, #8 or 345', counterText: '', prefixIcon: Icon(Icons.search)),
            ),
            const SizedBox(height: 10),
            _kinds(),
            const SizedBox(height: 6),
            FoundList(api: widget.api, door: widget.door, text: _text, kind: _kind, empty: _text.isEmpty ? 'Nothing recorded yet.' : 'Nothing found for “$_text”. Try one word, or only the number.'),
          ]),
        ),
      ));
}
