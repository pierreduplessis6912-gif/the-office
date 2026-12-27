// Who the quote is for: somebody on the books, or a new name right there. A new customer is only recorded when the quote is approved.
import 'package:flutter/material.dart';

import '../../core/office_theme.dart';
import '../../data/quote_draft.dart';
import '../../engine/assistant_model.dart';
import '../../engine/engine_api.dart';

Future<DraftCustomer?> chooseCustomer(BuildContext context, EngineApi api, {String said = ''}) => showModalBottomSheet<DraftCustomer>(
      context: context,
      isScrollControlled: true,
      backgroundColor: OfficeColors.paper,
      shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(26))),
      builder: (_) => MakerCustomer(api: api, said: said),
    );

class MakerCustomer extends StatefulWidget {
  const MakerCustomer({super.key, required this.api, this.said = ''});
  final EngineApi api;

  /// The name as it was said: those on the books that sound like it are shown first, and it can be added as new.
  final String said;

  @override
  State<MakerCustomer> createState() => _MakerCustomerState();
}

class _MakerCustomerState extends State<MakerCustomer> {
  late final TextEditingController _name = TextEditingController(text: widget.said);
  final TextEditingController _phone = TextEditingController();
  List<PartyEntry>? _all;
  bool _failed = false;

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void dispose() {
    _name.dispose();
    _phone.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    List<PartyEntry>? got;
    try {
      final r = await widget.api.parties(role: 'customer');
      got = parsePartyList(r.status, r.body)?.where((p) => p.isCustomer).toList();
    } on Object {
      got = null;
    }
    if (!mounted) return;
    setState(() {
      _all = got;
      _failed = got == null;
    });
  }

  @override
  Widget build(BuildContext context) {
    final typed = _name.text.trim(), words = typed.toLowerCase(), all = _all ?? const <PartyEntry>[];
    final asSaid = typed.isNotEmpty && typed == widget.said.trim();   // untouched: whoever shares a first letters' worth of any word of it
    bool sounds(String name) => name.toLowerCase().split(' ').any((w) => w.length > 2 && words.split(' ').any((s) => s.length > 2 && s[0] == w[0] && s[1] == w[1] && !const <String>{'mr', 'mrs', 'ms', 'dr'}.contains(s)));
    final near = all.where((p) => p.name.toLowerCase().contains(words) || (asSaid && sounds(p.name))).take(30).toList(), same = all.any((p) => p.name.toLowerCase() == words);
    return SafeArea(
      child: Padding(
        padding: EdgeInsets.fromLTRB(20, 20, 20, 12 + MediaQuery.viewInsetsOf(context).bottom),
        child: ConstrainedBox(
          constraints: BoxConstraints(maxHeight: MediaQuery.sizeOf(context).height * 0.7),
          child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            Text('Who is it for?', style: officeFigure(size: 22)),
            TextField(key: const Key('maker-customer-name'), controller: _name, textCapitalization: TextCapitalization.words, decoration: const InputDecoration(labelText: 'Find a customer, or type a new name'), onChanged: (_) => setState(() {})),
            Flexible(
              child: ListView(shrinkWrap: true, padding: const EdgeInsets.only(top: 8), children: [
                if (_all == null && !_failed) const Padding(padding: EdgeInsets.symmetric(vertical: 12), child: Text('Reading…', style: TextStyle(color: OfficeColors.quiet))),
                if (_failed) const Padding(padding: EdgeInsets.symmetric(vertical: 12), child: Text('Your customers could not be read just now. Close this and try again.', style: TextStyle(color: OfficeColors.quiet))),
                for (final p in near) ListTile(key: Key('maker-customer-${p.id}'), contentPadding: EdgeInsets.zero, title: Text(p.name), onTap: () => Navigator.of(context).pop(DraftCustomer.known(p.id, p.name))),
                if (typed.isNotEmpty && !same && !_failed) ...[
                  TextField(key: const Key('maker-customer-phone'), controller: _phone, keyboardType: TextInputType.phone, decoration: const InputDecoration(labelText: 'Their cell number (optional)')),
                  const SizedBox(height: 12),
                  FilledButton(
                    key: const Key('maker-customer-new'),
                    style: FilledButton.styleFrom(minimumSize: const Size.fromHeight(50)),
                    onPressed: () => Navigator.of(context).pop(DraftCustomer.fresh(typed, phone: _phone.text.trim())),
                    child: Text('Add $typed as a new customer', textAlign: TextAlign.center),
                  ),
                ],
              ]),
            ),
          ]),
        ),
      ),
    );
  }
}
