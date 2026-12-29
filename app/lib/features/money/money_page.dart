// The Money room (docs/decisions/finding.md): invoices, bills, expenses, payments, and credit and debit notes, each a full list, newest first. Everything is shown unless the person asks for only what is still open, so nothing leaves the list by being
// paid or voided. What can be recorded about money starts here too, with the forms that were already there.
import 'package:flutter/material.dart';

import '../../core/office_theme.dart';
import '../../core/page_scope.dart';
import '../../core/ui/chip_line.dart';
import '../../core/ui/crumb.dart';
import '../../core/ui/drill_sheet.dart';
import '../../core/ui/found_list.dart';
import '../../core/ui/room_page.dart';
import '../../data/finder.dart';
import '../../engine/bank_room.dart';
import '../../engine/books_room.dart';
import '../../engine/engine_api.dart';
import '../../engine/expense_form.dart';
import '../../engine/invoice_form.dart';
import '../../engine/payment_form.dart';
import '../../engine/refund_form.dart';
import '../../engine/supplier_payment_form.dart';
import '../../slice_model.dart' show randFromMinor;
import 'aged_page.dart';

class MoneyPage extends StatefulWidget {
  const MoneyPage({super.key, required this.api, required this.door, required this.onFind, this.start, this.insight});

  /// How is business, given by the app's joining file; null in a place that has no such page.
  final WidgetBuilder? insight;

  /// The list to begin on.
  final String? start;
  final EngineApi api;
  final FoundDoor door;
  final VoidCallback onFind;

  @override
  State<MoneyPage> createState() => _MoneyPageState();
}

typedef _Form = Widget Function(EngineApi api, VoidCallback onClose);

class _MoneyPageState extends State<MoneyPage> {
  late String _kind = _kinds.any((k) => k.$1 == widget.start) ? widget.start! : 'invoices';
  bool _open = false;

  /// Changed after a form closes, so the list is read again.
  int _turn = 0;

  static const List<(String, String)> _kinds = <(String, String)>[('invoices', 'Invoices'), ('bills', 'Bills'), ('expenses', 'Expenses'), ('payments', 'Payments'), ('credits', 'Credit and debit notes')];
  static final Map<String, List<(String, _Form)>> _forms = <String, List<(String, _Form)>>{
    'invoices': <(String, _Form)>[('Make an invoice', (a, close) => InvoiceForm(api: a, onClose: close)), ('Record a payment received', (a, close) => PaymentForm(api: a, onClose: close))],
    'bills': <(String, _Form)>[('Pay a supplier', (a, close) => SupplierPaymentForm(api: a, onClose: close))],
    'expenses': <(String, _Form)>[('Record an expense', (a, close) => ExpenseForm(api: a, onClose: close))],
    'payments': <(String, _Form)>[('Record a payment received', (a, close) => PaymentForm(api: a, onClose: close)), ('Pay a supplier', (a, close) => SupplierPaymentForm(api: a, onClose: close)), ('Refund an overpayment', (a, close) => RefundForm(api: a, onClose: close))],
  };

  bool get _mayBeOpen => _kind == 'invoices' || _kind == 'bills';

  Future<void> _form(_Form make) async {
    await Navigator.of(context).push(MaterialPageRoute<void>(builder: (c) => Scaffold(backgroundColor: OfficeColors.daylight, body: SafeArea(child: make(widget.api, () => Navigator.of(c).pop())))));
    if (mounted) setState(() => _turn += 1);
  }

  /// The bank and the books: each its own page, one tap from here.
  void _page(String key, String name, Widget child) => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => RoomPage(name: name, from: 'Money', tabs: [RoomTab(key, name, (_) => child)])));

  Widget _total(int minor) => Padding(
        padding: const EdgeInsets.symmetric(vertical: 10),
        child: Text(_kind == 'invoices' ? 'Owed to you: ${randFromMinor(minor)}' : 'You owe: ${randFromMinor(minor)}', key: const Key('money-total'), style: const TextStyle(fontSize: 20, color: OfficeColors.ink)),
      );

  @override
  Widget build(BuildContext context) {
    final api = widget.api;
    return PageTag.room(_kind, label: 'Money: ${_kinds.firstWhere((k) => k.$1 == _kind).$2}', open: _open && _mayBeOpen, child: Scaffold(
      backgroundColor: OfficeColors.daylight,
      body: SafeArea(
        child: ListView(padding: const EdgeInsets.fromLTRB(20, 12, 20, 88), children: [
          Crumb(path: const <String>['Everything', 'Money'], onBack: (_) => Navigator.of(context).maybePop()),
          const SizedBox(height: 10),
          ChipLine(at: _kinds.indexWhere((k) => k.$1 == _kind), chips: [
            for (final (kind, words) in _kinds)
              ChoiceChip(key: Key('money-$kind'), label: Text(words), selected: _kind == kind, onSelected: (_) => setState(() {
                _kind = kind;
                _open = false;
              })),
          ]),
          const SizedBox(height: 4),
          ChipLine(chips: [
            ActionChip(key: const Key('money-owing'), avatar: const Icon(Icons.chevron_right, size: 18), label: const Text('Who owes whom'), onPressed: () => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => AgedPage(api: api, door: widget.door)))),
            ActionChip(key: const Key('money-bank'), avatar: const Icon(Icons.chevron_right, size: 18), label: const Text('The bank'), onPressed: () => _page('the_bank', 'The bank', BankRoom(api: api))),
            ActionChip(key: const Key('money-books'), avatar: const Icon(Icons.chevron_right, size: 18), label: const Text('The books'), onPressed: () => _page('the_books', 'The books', BooksRoom(api: api))),
            if (widget.insight != null) ActionChip(key: const Key('money-insights'), avatar: const Icon(Icons.chevron_right, size: 18), label: const Text('How is business'), onPressed: () => Navigator.of(context).push(MaterialPageRoute<void>(builder: widget.insight!))),
          ]),
          const SizedBox(height: 6),
          for (final (words, make) in _forms[_kind] ?? const <(String, _Form)>[]) DrillAction(words, key: Key('money-do-$words'), onTap: () => _form(make)),
          if (_mayBeOpen)
            Align(
              alignment: Alignment.centerLeft,
              child: FilterChip(key: const Key('money-open'), label: Text(_kind == 'invoices' ? 'Only what is owed to me' : 'Only what I still owe'), selected: _open, onSelected: (v) => setState(() => _open = v)),
            ),
          if (api is FinderApi) FoundList(key: ValueKey<String>('$_kind-$_turn'), api: api as FinderApi, door: widget.door, kind: _kind, open: _open && _mayBeOpen, empty: _open ? 'Nothing is open.' : 'Nothing recorded yet.', header: _mayBeOpen ? _total : null),
          DrillAction('Find something else', onTap: widget.onFind),
        ]),
      ),
    ));
  }
}
