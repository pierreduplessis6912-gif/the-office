// The quotations room: the quotations that are not superseded, as the engine lists them (GET /engine/quotations): customer, number, issue date, valid-until date, status (open or accepted) and the total. It only
// READS; a quotation is made, accepted or changed through a held proposal the person approves. Nothing here computes a figure.
import 'package:flutter/material.dart';

import '../core/plain_words.dart';
import '../data/job_days.dart';
import '../core/records_changed.dart';
import '../core/ui/sentence_filter.dart';
import '../slice_model.dart' show randFromMinor;
import 'assistant_model.dart';
import 'engine_api.dart';
import 'record_page.dart';
import 'quotation_form.dart';
import '../data/after_yes.dart' show AfterYesApi;
import '../features/quoting/after_yes_page.dart';
import '../features/quoting/quote_maker_page.dart';
import '../features/quoting/quote_workspace_page.dart';
import '../data/quote_compare.dart' show QuoteCompareApi;
import '../data/quote_draft.dart' show QuoteDraftApi;
import '../data/quote_made.dart' show QuoteReopenApi;

class QuotesRoom extends StatefulWidget {
  final EngineApi api;
  const QuotesRoom({super.key, required this.api});

  @override
  State<QuotesRoom> createState() => _QuotesRoomState();
}

class _QuotesRoomState extends State<QuotesRoom> with ReloadOnChange<QuotesRoom> {
  @override
  void reload() => _load();

  List<AssistantQuote> _rows = <AssistantQuote>[];
  bool _loading = true;
  bool _failed = false;
  bool _adding = false;
  String _state = 'any', _over = '0', _by = 'next';

  /// What the sentence above the list asks for; the engine's own order is kept unless another one is said.
  List<AssistantQuote> get _shown {
    final l = _rows.where((q) => (_state == 'any' || (_state == 'yes') == (q.status == 'accepted')) && q.grossMinor > int.parse(_over) * 100).toList();
    if (_by == 'big') l.sort((a, b) => b.grossMinor.compareTo(a.grossMinor));
    if (_by == 'old') l.sort((a, b) => a.issuedOn.compareTo(b.issuedOn));
    if (_by == 'new') l.sort((a, b) => b.issuedOn.compareTo(a.issuedOn));
    return l;
  }

  Widget _sentence() => Padding(
        padding: const EdgeInsets.only(top: 6, bottom: 14),
        child: SentenceFilter(
          start: countWords(_shown.length, 'quote', 'quotes'),
          onChange: (id, v) => setState(() => id == 'state' ? _state = v : id == 'over' ? _over = v : _by = v),
          words: <SentenceWord>[
            SentenceWord('state', '', const <(String, String, String)>[('any', 'in all', 'All of them'), ('wait', 'still waiting', 'Still waiting'), ('yes', 'accepted', 'Accepted')], _state),
            SentenceWord('over', _over == '0' ? 'for' : 'over', const <(String, String, String)>[('0', 'any amount', 'Any amount'), ('10000', 'R10,000', 'Over R10,000'), ('25000', 'R25,000', 'Over R25,000'), ('50000', 'R50,000', 'Over R50,000')], _over),
            SentenceWord('by', '', const <(String, String, String)>[('next', 'next step first', 'Next step first'), ('big', 'largest first', 'Largest first'), ('old', 'oldest first', 'Oldest first'), ('new', 'newest first', 'Newest first')], _by),
          ],
        ),
      );

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _failed = false;
    });
    List<AssistantQuote>? rows;
    try {
      final response = await widget.api.quotations();
      rows = parseQuoteList(response.status, response.body);
    } catch (_) {
      rows = null;
    }
    if (!mounted) return;
    setState(() {
      // what a customer said yes to stands first until it is approved, then what still needs a step
      _rows = <AssistantQuote>[...?rows?.where((q) => q.saidYes), ...?rows?.where((q) => !q.saidYes && q.next != null), ...?rows?.where((q) => !q.saidYes && q.next == null)];
      _failed = rows == null;
      _loading = false;
    });
  }

  String _statusWords(String status) {
    if (status == 'open') return 'Open';
    if (status == 'accepted') return 'Accepted';
    return status;
  }

  /// A quotation opens on the page it was made on, to go on with it. An engine that cannot open it again shows the quote workspace, or the plain record.
  Future<void> _open(AssistantQuote q, String title) async {
    final page = (q.next != null || q.workOn != null) && widget.api is AfterYesApi ? AfterYesPage(api: widget.api, quotationId: q.id) : widget.api is QuoteReopenApi && widget.api is QuoteDraftApi ? QuoteMakerPage(api: widget.api, quotationId: q.id, title: title) : widget.api is QuoteCompareApi ? QuoteWorkspacePage(api: widget.api, quotationId: q.id, title: title) : RecordPage(api: widget.api, kind: 'document', id: q.id);
    await Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => page));
    if (mounted) await _load();
  }

  /// A quote is made on its own page, where its cost and margin are; without an engine that can work it out (the recorded demo) the plain form stands in.
  Future<void> _new() async {
    if (widget.api is! QuoteDraftApi) return setState(() => _adding = true);
    await Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => QuoteMakerPage(api: widget.api)));
    if (mounted) await _load();
  }

  Widget _row(AssistantQuote q) {
    const grey = TextStyle(fontSize: 12, color: Color(0xFF6B625B));
    final title = q.number == null ? q.customer : '${q.customer} · #${q.number}';
    return InkWell(onTap: () => _open(q, title), child: Card(
      key: Key('quote-row-${q.id}'),
      child: Padding(
        padding: const EdgeInsets.all(12),
        child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(title, style: const TextStyle(fontWeight: FontWeight.w600)),
              if (q.issuedOn.isNotEmpty) Text(plain('Issued ${q.issuedOn}'), style: grey),
              if (q.validUntil.isNotEmpty) Text(plain('Valid until ${q.validUntil}'), style: grey),
            ]),
          ),
          Column(crossAxisAlignment: CrossAxisAlignment.end, children: [
            Text(randFromMinor(q.grossMinor)),
            if (q.saidYes) const Text('They said yes', style: TextStyle(fontSize: 13, fontWeight: FontWeight.w600, color: Color(0xFFC0452B))) else if (q.next != null) Text(q.next!, key: Key('quote-next-${q.id}'), style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w600, color: Color(0xFFC0452B))) else if (q.workOn != null) Text('Work ${jobDaysWords(q.workOn!, q.workTo, year: false)}', key: Key('quote-work-${q.id}'), style: grey) else if (q.status.isNotEmpty) Text(_statusWords(q.status), style: grey),
          ]),
        ]),
      ),
    ));
  }

  @override
  Widget build(BuildContext context) {
    if (_adding) return QuotationForm(key: const ValueKey<String>('quotation-form'), api: widget.api, onClose: () { setState(() => _adding = false); _load(); });
    Widget body;
    if (_loading) {
      body = const Padding(padding: EdgeInsets.all(12), child: Text('Reading…', style: TextStyle(color: Color(0xFF6B625B))));
    } else if (_failed) {
      body = const Padding(padding: EdgeInsets.all(12), child: Text('The quotations could not be read. Try again.', key: Key('quotes-error')));
    } else if (_rows.isEmpty) {
      body = const Padding(padding: EdgeInsets.all(12), child: Text('No quotations yet.', key: Key('quotes-empty')));
    } else {
      body = Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [_sentence(), for (final q in _shown) _row(q)]);
    }
    return SafeArea(
      child: ListView(padding: const EdgeInsets.fromLTRB(20, 12, 20, 88), children: [
        Row(children: [
          ActionChip(key: const Key('quotes-add'), avatar: const Icon(Icons.add), label: const Text('New quotation'), onPressed: _new),
          const Spacer(),
          IconButton(key: const Key('quotes-refresh'), tooltip: 'Check again', icon: const Icon(Icons.refresh), onPressed: _loading ? null : _load),
        ]),
        body,
      ]),
    );
  }
}
