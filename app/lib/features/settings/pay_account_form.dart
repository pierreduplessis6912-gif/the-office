// One bank account (pay_accounts_page.dart): the bank, whose name it is in, the number, and what some banks still ask. It answers the account as typed; nothing is sent from here.
import 'package:flutter/material.dart';

import '../../core/office_theme.dart';
import '../../data/pay_accounts.dart';

class PayAccountForm extends StatefulWidget {
  const PayAccountForm({super.key, this.old, this.others = const <PayAccount>[], this.holder = ''});
  final PayAccount? old;
  final List<PayAccount> others;

  /// The name on the account before it, to start from.
  final String holder;

  @override
  State<PayAccountForm> createState() => _PayAccountFormState();
}

class _PayAccountFormState extends State<PayAccountForm> {
  late final TextEditingController _bank = TextEditingController(text: widget.old?.bank), _holder = TextEditingController(text: widget.old?.holder ?? widget.holder), _number = TextEditingController(text: widget.old?.number), _branch = TextEditingController(text: widget.old?.branch), _type = TextEditingController(text: widget.old?.type);
  String? _why;

  @override
  void dispose() {
    for (final c in [_bank, _holder, _number, _branch, _type]) {
      c.dispose();
    }
    super.dispose();
  }

  void _done() {
    String t(TextEditingController c) => c.text.trim().replaceAll(RegExp(r'\s+'), ' ');
    final was = widget.old, a = PayAccount(bank: t(_bank), holder: t(_holder), number: t(_number), branch: t(_branch), type: t(_type), quote: was?.quote ?? false, deposit: was?.deposit ?? widget.others.isEmpty, last: was?.last ?? widget.others.isEmpty);
    final why = a.bank.isEmpty
        ? 'Which bank is it?'
        : a.holder.isEmpty
            ? 'In whose name is it?'
            : RegExp('[0-9]').allMatches(a.number).length < 5 || !RegExp(r'^[0-9A-Za-z][0-9A-Za-z -]*$').hasMatch(a.number)
                ? 'That does not look like an account number.'
                : widget.others.any((o) => o.sameAs(a))
                    ? 'That account is already there.'
                    : null;
    why == null ? Navigator.of(context).pop(a) : setState(() => _why = why);
  }

  Widget _box(String key, TextEditingController c, String label, {int max = 80, bool digits = false, bool words = true}) => TextField(key: Key(key), controller: c, maxLength: max, keyboardType: digits ? TextInputType.visiblePassword : TextInputType.text, textCapitalization: words ? TextCapitalization.words : TextCapitalization.none, autocorrect: false, enableSuggestions: false, decoration: InputDecoration(labelText: label, counterText: ''));

  @override
  Widget build(BuildContext context) => SafeArea(
        child: SingleChildScrollView(
          padding: EdgeInsets.fromLTRB(24, 24, 24, 16 + MediaQuery.viewInsetsOf(context).bottom),
          child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            Text(widget.old == null ? 'Add an account' : 'Change the account', style: officeFigure(size: 24)),
            _box('account-bank', _bank, 'Bank', max: 40),
            _box('account-holder', _holder, 'Account name'),
            _box('account-number', _number, 'Account number', max: 40, digits: true, words: false),
            _box('account-branch', _branch, 'Branch code (optional)', max: 20, digits: true, words: false),
            _box('account-type', _type, 'Kind of account, like Cheque (optional)', max: 20),
            if (_why != null) Padding(padding: const EdgeInsets.only(top: 10), child: Text(_why!, key: const Key('account-why'), style: const TextStyle(color: OfficeColors.care))),
            const SizedBox(height: 16),
            FilledButton(key: const Key('account-done'), style: FilledButton.styleFrom(minimumSize: const Size.fromHeight(52), shape: const StadiumBorder()), onPressed: _done, child: const Text('Done')),
          ]),
        ),
      );
}
