// Which supplier a price list is from: one on the books, or a new one added there and then (its own small approval, since a list needs somebody to belong to).
import 'package:flutter/material.dart';

import '../../core/office_theme.dart';
import '../../core/ui/approval_here.dart';
import '../../engine/assistant_model.dart';
import '../../engine/engine_api.dart';

Future<(int, String)?> chooseSupplier(BuildContext context, EngineApi api) => showModalBottomSheet<(int, String)>(
      context: context,
      isScrollControlled: true,
      backgroundColor: OfficeColors.paper,
      shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(26))),
      builder: (_) => ChooseSupplier(api: api),
    );

class ChooseSupplier extends StatefulWidget {
  const ChooseSupplier({super.key, required this.api});
  final EngineApi api;

  @override
  State<ChooseSupplier> createState() => _ChooseSupplierState();
}

class _ChooseSupplierState extends State<ChooseSupplier> {
  final TextEditingController _name = TextEditingController();
  List<PartyEntry>? _all;
  String? _problem;
  bool _busy = false;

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

  Future<List<PartyEntry>?> _load() async {
    List<PartyEntry>? got;
    try {
      final r = await widget.api.parties(role: 'supplier');
      got = parsePartyList(r.status, r.body);
    } on Object {
      got = null;
    }
    if (!mounted) return got;
    setState(() {
      _all = got ?? _all;
      _problem = got == null ? 'Your suppliers could not be read just now. Close this and try again.' : null;
    });
    return got;
  }

  Future<void> _add(String name) async {
    setState(() => _busy = true);
    final sent = await sendAndDecide(context, widget.api, 'party.create', <String, Object?>{'kind': 'organisation', 'name': name, 'roles': <Object?>['supplier']}, 'Added with their price list', keepsInput: true);
    final all = sent.approved ? await _load() : null;
    if (!mounted) return;
    final made = all?.where((p) => p.name.toLowerCase() == name.toLowerCase()).lastOrNull;
    if (made != null) return Navigator.of(context).pop((made.id, made.name));
    setState(() {
      _busy = false;
      _problem = sent.problem ?? (sent.approved ? null : 'The supplier has to be approved before a list can be loaded for them.');
    });
  }

  @override
  Widget build(BuildContext context) {
    final typed = _name.text.trim(), words = typed.toLowerCase(), all = _all ?? const <PartyEntry>[];
    final near = all.where((p) => p.name.toLowerCase().contains(words)).take(30).toList(), same = all.any((p) => p.name.toLowerCase() == words);
    return SafeArea(
      child: Padding(
        padding: EdgeInsets.fromLTRB(20, 20, 20, 12 + MediaQuery.viewInsetsOf(context).bottom),
        child: ConstrainedBox(
          constraints: BoxConstraints(maxHeight: MediaQuery.sizeOf(context).height * 0.7),
          child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            Text('Whose list is it?', style: officeFigure(size: 22)),
            TextField(key: const Key('supplier-name'), controller: _name, textCapitalization: TextCapitalization.words, maxLength: 120, decoration: const InputDecoration(labelText: 'Find a supplier, or type a new one', counterText: ''), onChanged: (_) => setState(() {})),
            Flexible(
              child: ListView(shrinkWrap: true, padding: const EdgeInsets.only(top: 8), children: [
                if (_problem != null) Padding(padding: const EdgeInsets.symmetric(vertical: 8), child: Text(_problem!, key: const Key('supplier-problem'), style: const TextStyle(color: OfficeColors.care))),
                if (_all == null && _problem == null) const Text('Reading…', style: TextStyle(color: OfficeColors.quiet)),
                for (final p in near) ListTile(key: Key('supplier-${p.id}'), contentPadding: EdgeInsets.zero, title: Text(p.name), onTap: _busy ? null : () => Navigator.of(context).pop((p.id, p.name))),
                if (typed.isNotEmpty && !same && _all != null) FilledButton(key: const Key('supplier-new'), style: FilledButton.styleFrom(minimumSize: const Size.fromHeight(50)), onPressed: _busy ? null : () => _add(typed), child: Text('Add $typed as a supplier', textAlign: TextAlign.center)),
              ]),
            ),
          ]),
        ),
      ),
    );
  }
}
