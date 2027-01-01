// The invoices room: every customer invoice as the engine lists it (GET /engine/invoices), newest first, with what is still owed on each and the engine's total owing. It only READS; an invoice is issued through
// a held proposal the person approves. Nothing here computes a figure.
import 'package:flutter/material.dart';

import '../core/plain_words.dart';
import '../slice_model.dart' show randFromMinor;
import 'assistant_model.dart';
import 'engine_api.dart';
import 'record_page.dart';
import 'invoice_form.dart';
import 'payment_form.dart';
import 'refund_form.dart';

class InvoicesRoom extends StatefulWidget {
  final EngineApi api;
  const InvoicesRoom({super.key, required this.api});

  @override
  State<InvoicesRoom> createState() => _InvoicesRoomState();
}

class _InvoicesRoomState extends State<InvoicesRoom> {
  InvoiceList? _list;
  bool _loading = true;
  bool _failed = false;
  bool _refreshing = false; // an earlier answer is on show while the fresh one is read
  bool _staleKept = false; // the fresh read failed, so the earlier answer stays
  bool _paying = false;
  bool _invoicing = false;
  bool _refunding = false;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    final held = widget.api.peekInvoices();
    final earlier = held == null ? null : parseInvoiceList(held.status, held.body);
    setState(() {
      if (earlier != null) {
        _list = earlier;
        _loading = false;
        _refreshing = true;
      } else {
        _loading = true;
      }
      _failed = false;
      _staleKept = false;
    });
    InvoiceList? list;
    try {
      final response = await widget.api.invoices();
      list = parseInvoiceList(response.status, response.body);
    } catch (_) {
      list = null;
    }
    if (!mounted) return;
    setState(() {
      _staleKept = list == null && earlier != null;
      _list = list ?? earlier;
      _failed = _list == null;
      _loading = false;
      _refreshing = false;
    });
  }

  Widget _row(InvoiceEntry i) {
    const grey = TextStyle(fontSize: 12, color: Color(0xFF6B625B));
    final title = i.number == null ? i.customer : '${i.customer} · #${i.number}';
    final owing = i.outstandingMinor > 0;
    return openable(context, widget.api, i.id, Card(
      key: Key('invoice-row-${i.id}'),
      child: Padding(
        padding: const EdgeInsets.all(12),
        child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(title, style: const TextStyle(fontWeight: FontWeight.w600)),
              if (i.issuedOn.isNotEmpty) Text(plain('Issued ${i.issuedOn}'), style: grey),
              if (i.dueOn.isNotEmpty) Text(plain(i.overdue ? 'Overdue: was due ${i.dueOn}' : 'Due ${i.dueOn}'), key: Key('invoice-due-${i.id}'), style: i.overdue ? const TextStyle(fontSize: 12, color: Color(0xFF8A4B08), fontWeight: FontWeight.w600) : grey),
            ]),
          ),
          Column(crossAxisAlignment: CrossAxisAlignment.end, children: [
            Text(randFromMinor(i.grossMinor)),
            Text(owing ? 'Owing ${randFromMinor(i.outstandingMinor)}' : 'Paid', style: grey),
          ]),
        ]),
      ),
    ));
  }

  @override
  Widget build(BuildContext context) {
    if (_refunding) return RefundForm(key: const ValueKey<String>('refund-form'), api: widget.api, onClose: () { setState(() => _refunding = false); _load(); });
    if (_invoicing) return InvoiceForm(key: const ValueKey<String>('invoice-form'), api: widget.api, onClose: () { setState(() => _invoicing = false); _load(); });
    if (_paying) return PaymentForm(key: const ValueKey<String>('payment-form'), api: widget.api, onClose: () { setState(() => _paying = false); _load(); });
    final list = _list;
    Widget body;
    if (_loading) {
      body = const Padding(padding: EdgeInsets.all(12), child: Text('Reading…', style: TextStyle(color: Color(0xFF6B625B))));
    } else if (_failed || list == null) {
      body = const Padding(padding: EdgeInsets.all(12), child: Text('The invoices could not be read. Try again.', key: Key('invoices-error')));
    } else if (list.rows.isEmpty) {
      body = const Padding(padding: EdgeInsets.all(12), child: Text('No invoices yet.', key: Key('invoices-empty')));
    } else {
      body = Column(children: [
        Padding(padding: const EdgeInsets.only(bottom: 8), child: Align(alignment: Alignment.centerLeft, child: Text('Owing in total: ${randFromMinor(list.owingMinor)}', key: const Key('invoices-owing'), style: const TextStyle(fontWeight: FontWeight.w600)))),
        if (_refreshing) const Padding(padding: EdgeInsets.only(bottom: 4), child: Align(alignment: Alignment.centerLeft, child: Text('Updating…', key: Key('invoices-updating'), style: TextStyle(fontSize: 12, color: Color(0xFF6B625B))))),
        if (_staleKept) const Padding(padding: EdgeInsets.only(bottom: 4), child: Align(alignment: Alignment.centerLeft, child: Text('Could not refresh, showing the last answer.', key: Key('invoices-stale'), style: TextStyle(fontSize: 12, color: Color(0xFF8A4B08))))),
        for (final i in list.rows) _row(i),
        if (list.truncated) Text('Showing the latest ${list.rows.length}.', key: const Key('invoices-truncated'), style: const TextStyle(fontSize: 12, color: Color(0xFF6B625B))),
      ]);
    }
    return SafeArea(
      child: ListView(padding: const EdgeInsets.fromLTRB(20, 12, 20, 24), children: [
        Row(children: [
          const Expanded(child: Text('Invoices', style: TextStyle(fontSize: 18, fontWeight: FontWeight.w600))),
          IconButton(key: const Key('invoices-add'), tooltip: 'Make an invoice', icon: const Icon(Icons.note_add_outlined), onPressed: () => setState(() => _invoicing = true)),
          IconButton(key: const Key('invoices-refund'), tooltip: 'Refund an overpayment', icon: const Icon(Icons.undo), onPressed: () => setState(() => _refunding = true)),
          IconButton(key: const Key('invoices-pay'), tooltip: 'Record a payment received', icon: const Icon(Icons.add), onPressed: () => setState(() => _paying = true)),
          IconButton(key: const Key('invoices-refresh'), tooltip: 'Check again', icon: const Icon(Icons.refresh), onPressed: _loading ? null : _load),
        ]),
        body,
      ]),
    );
  }
}
