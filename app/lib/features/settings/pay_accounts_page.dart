// Where customers pay (docs/decisions/paying.md): the business's bank accounts, and for each a switch for quotes, deposit invoices and final invoices. Nothing changes until the card with the full numbers is approved.
import 'dart:async';

import 'package:flutter/material.dart';

import '../../core/office_theme.dart';
import '../../core/ui/approval_here.dart';
import '../../data/pay_accounts.dart';
import '../../engine/engine_api.dart';
import 'pay_account_form.dart';

class PayAccountsPage extends StatefulWidget {
  const PayAccountsPage({super.key, required this.api});
  final EngineApi api;

  @override
  State<PayAccountsPage> createState() => _PayAccountsPageState();
}

class _PayAccountsPageState extends State<PayAccountsPage> {
  List<PayAccount>? _saved;
  List<PayAccount> _now = const <PayAccount>[];
  String _words = '';
  String? _said;
  bool _busy = false, _failed = false;

  @override
  void initState() {
    super.initState();
    unawaited(_read());
  }

  Future<void> _read() async {
    ({List<PayAccount> accounts, String words})? got;
    try {
      final r = await widget.api.read('/engine/brand');
      got = parsePayAccounts(r.status, r.body);
    } catch (_) {/* said below */}
    if (!mounted) return;
    setState(() {
      _failed = got == null;
      if (got != null) {
        _saved = got.accounts;
        _now = got.accounts;
        _words = got.words;
      }
    });
  }

  String _as(List<PayAccount> l) => l.map((a) => a.toJson()).toString();
  bool get _changed => _saved != null && _as(_saved!) != _as(_now);

  void _put(int i, PayAccount? a) => setState(() {
        _said = null;
        _now = <PayAccount>[for (var k = 0; k < _now.length; k++) if (k != i) _now[k] else if (a != null) a, if (i == _now.length && a != null) a];
      });

  Future<void> _form(int i) async {
    final old = i < _now.length ? _now[i] : null;
    final made = await showModalBottomSheet<PayAccount>(context: context, isScrollControlled: true, backgroundColor: OfficeColors.paper, builder: (_) => PayAccountForm(old: old, others: <PayAccount>[for (var k = 0; k < _now.length; k++) if (k != i) _now[k]], holder: _now.firstOrNull?.holder ?? ''));
    if (made != null) _put(i, made);
  }

  Future<void> _save() async {
    setState(() => _busy = true);
    final sent = await sendAndDecide(context, widget.api, 'business.brand.set', <String, Object?>{'bankAccounts': _now.isEmpty ? null : <Object?>[for (final a in _now) a.toJson()]}, 'Where customers pay', keepsInput: true);
    if (!mounted) return;
    if (sent.approved) await _read();
    if (!mounted) return;
    setState(() {
      _busy = false;
      _said = sent.approved ? 'Saved. Papers show this from now on, also behind links already sent.' : sent.said;
    });
  }

  @override
  Widget build(BuildContext context) {
    const quiet = TextStyle(fontSize: 14, height: 1.4, color: OfficeColors.quiet);
    if (_saved == null) return Padding(padding: const EdgeInsets.all(20), child: _failed ? TextButton(key: const Key('pay-again'), onPressed: _read, child: const Text('That could not be read. Try again.')) : const Text('Reading…', style: quiet));
    final trouble = payTrouble(_now);
    return ListView(padding: const EdgeInsets.fromLTRB(20, 4, 20, 96), children: [
      const Text('Add each account customers may pay into, and choose which papers show it.', style: quiet),
      const SizedBox(height: 12),
      if (_now.isEmpty && _words.isNotEmpty) _box([const Text('Invoices now print this', style: quiet), Text(_words, key: const Key('pay-words'), style: const TextStyle(fontSize: 16, height: 1.4)), const Text('Once you add an account, the accounts are printed instead.', style: quiet)]),
      for (var i = 0; i < _now.length; i++) _account(i),
      if (_now.length < 6) Align(alignment: Alignment.centerLeft, child: TextButton.icon(key: const Key('pay-add'), onPressed: _busy ? null : () => _form(_now.length), icon: const Icon(Icons.add), label: Text(_now.isEmpty ? 'Add an account' : 'Add another account'))),
      for (final t in trouble) Padding(padding: const EdgeInsets.only(top: 8), child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [const Icon(Icons.info_outline, size: 18, color: OfficeColors.orb), const SizedBox(width: 8), Expanded(child: Text(t, style: const TextStyle(fontSize: 14, height: 1.4)))])),
      if (_said != null) Padding(padding: const EdgeInsets.only(top: 12), child: Text(_said!, key: const Key('pay-said'), style: const TextStyle(fontSize: 14))),
      if (_changed)
        Padding(
          padding: const EdgeInsets.only(top: 16, right: 68),
          child: FilledButton(key: const Key('pay-save'), style: FilledButton.styleFrom(minimumSize: const Size.fromHeight(52), shape: const StadiumBorder()), onPressed: _busy ? null : _save, child: Text(_busy ? 'One moment…' : 'Check and approve')),
        ),
    ]);
  }

  Widget _box(List<Widget> children) => Padding(
        padding: const EdgeInsets.only(bottom: 12),
        child: Material(
          color: OfficeColors.paper,
          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16), side: const BorderSide(color: OfficeColors.line)),
          child: Padding(padding: const EdgeInsets.fromLTRB(16, 12, 16, 12), child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: children)),
        ),
      );

  Widget _account(int i) {
    final a = _now[i];
    Widget on(String key, String words, bool v, PayAccount Function(bool) then) => SwitchListTile(key: Key('pay-$key-$i'), contentPadding: EdgeInsets.zero, dense: true, visualDensity: VisualDensity.compact, title: Text(words, style: const TextStyle(fontSize: 16)), value: v, onChanged: _busy ? null : (x) => _put(i, then(x)));
    return _box([
      Text('${a.bank}${a.type.isEmpty ? '' : ', ${a.type}'}', style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w600)),
      Text(<String>[a.number, a.holder, if (a.branch.isNotEmpty) 'branch ${a.branch}'].join(', '), key: Key('pay-account-$i'), style: const TextStyle(fontSize: 14, height: 1.4, color: OfficeColors.quiet)),
      const SizedBox(height: 6),
      on('quote', 'On quotes', a.quote, (v) => a.on(quote: v)),
      on('deposit', 'On deposit invoices', a.deposit, (v) => a.on(deposit: v)),
      on('final', 'On final and other invoices', a.last, (v) => a.on(last: v)),
      Wrap(children: [
        TextButton(key: Key('pay-change-$i'), style: TextButton.styleFrom(padding: const EdgeInsets.only(right: 14)), onPressed: _busy ? null : () => _form(i), child: const Text('Change it')),
        TextButton(key: Key('pay-off-$i'), onPressed: _busy ? null : () => _put(i, null), child: const Text('Take it off')),
      ]),
    ]);
  }
}
