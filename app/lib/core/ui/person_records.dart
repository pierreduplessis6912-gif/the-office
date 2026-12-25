// Everything recorded with one customer or supplier (docs/decisions/finding.md): their quotations, invoices, orders, bills, payments, jobs, messages and the rest, newest first, whatever became of them. Shown on their page in place of a short list.
import 'package:flutter/material.dart';

import '../../data/finder.dart';
import '../../engine/assistant_model.dart' show parsePartyList;
import '../../engine/engine_api.dart';
import '../../engine/party_edit_form.dart';
import '../../slice_model.dart' show randFromMinor;
import '../office_theme.dart';
import 'chip_line.dart';
import 'found_list.dart';
import 'room_page.dart';

class PersonRecords extends StatefulWidget {
  const PersonRecords({super.key, required this.api, required this.door, required this.partyId, required this.customer, required this.supplier, this.mayChange = false});
  final EngineApi api;
  final FoundDoor door;
  final int partyId;
  final bool customer;
  final bool supplier;
  final bool mayChange;

  @override
  State<PersonRecords> createState() => _PersonRecordsState();
}

class _PersonRecordsState extends State<PersonRecords> {
  String? _kind;

  static const Set<String> _sold = <String>{'quotes', 'invoices', 'jobs', 'cases'};
  static const Set<String> _bought = <String>{'orders', 'deliveries', 'bills', 'expenses'};
  static const List<(String?, String)> _kinds = <(String?, String)>[
    (null, 'Everything'), ('quotes', 'Quotations'), ('jobs', 'Jobs'), ('invoices', 'Invoices'), ('orders', 'Orders'), ('deliveries', 'Deliveries'), ('bills', 'Bills'), ('expenses', 'Expenses'), ('payments', 'Payments'),
    ('credits', 'Credit and debit notes'), ('cases', 'Service cases'), ('messages', 'Messages'),
  ];

  /// What they are decides which lists are offered; "Everything" always holds the lot.
  bool _offered(String? kind) => kind == null || (_sold.contains(kind) ? widget.customer : !_bought.contains(kind) || widget.supplier);

  Future<void> _change() async {
    var found = false;
    try {
      final r = await widget.api.read('/engine/parties?id=${widget.partyId}');
      final people = parsePartyList(r.status, r.body);
      if (!mounted) return;
      if (people != null && people.length == 1) {
        found = true;
        await openForm(context, (close) => PartyEditForm(api: widget.api, party: people.first, onClose: close));
      }
    } catch (_) {}
    if (!found && mounted) ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Their details could not be read. Try again.')));
  }

  Widget _total(int minor) => Padding(
        padding: const EdgeInsets.symmetric(vertical: 8),
        child: Text(_kind == 'bills' ? 'You owe them: ${randFromMinor(minor)}' : 'They owe you: ${randFromMinor(minor)}', key: const Key('person-total'), style: const TextStyle(fontSize: 18, color: OfficeColors.ink)),
      );

  @override
  Widget build(BuildContext context) => Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        if (widget.mayChange) Align(alignment: Alignment.centerLeft, child: OutlinedButton.icon(key: const Key('person-change'), onPressed: _change, icon: const Icon(Icons.edit_outlined), label: const Text('Change details'))),
        const Padding(padding: EdgeInsets.only(top: 20, bottom: 6), child: Text('WHAT WAS RECORDED', style: TextStyle(fontSize: 12, letterSpacing: 1.2, color: OfficeColors.quiet, fontWeight: FontWeight.w600))),
        ChipLine(chips: [
          for (final (kind, words) in _kinds)
            if (_offered(kind)) ChoiceChip(key: Key('person-${kind ?? 'all'}'), label: Text(words), selected: _kind == kind, onSelected: (_) => setState(() => _kind = kind)),
        ]),
        FoundList(api: widget.api as FinderApi, door: widget.door, party: widget.partyId, kind: _kind, header: _kind == 'invoices' || _kind == 'bills' ? _total : null, empty: 'Nothing recorded with them here yet.'),
      ]);
}
