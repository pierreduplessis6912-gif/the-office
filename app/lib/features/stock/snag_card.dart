// One open snag on its job's page (docs/decisions/snags.md): what is wrong, where each thing it needs stands, and one button, always for what comes next: order it, it came, choose the day, or it is fixed.
import 'package:flutter/material.dart';

import '../../core/office_theme.dart';
import '../../core/plain_words.dart';
import '../../core/ui/approval_here.dart';
import '../../core/ui/order_or_local.dart';
import '../../core/ui/paper_button.dart';
import '../../data/job_days.dart' show todayIso;
import '../../data/papers.dart' show PapersApi;
import '../../data/snag.dart';
import '../../engine/engine_api.dart';
import 'order_page.dart';
import 'second_thoughts.dart';
import 'snag_page.dart';
import 'stock_acts.dart';

String needSays(SnagNeed n) => switch (n.stands) {
      'here' => 'Here',
      'local' => 'Get it locally',
      'way' => '${n.late ? 'Late' : 'On the way'} from ${n.supplier ?? 'the supplier'}${n.number == null ? '' : ', order ${n.number}'}${n.expectedOn == null ? '' : ', due ${plain(n.expectedOn!)}'}',
      _ => 'To order',
    };

/// Says one thing about a snag and shows what came of it.
Future<bool> changeSnag(BuildContext context, EngineApi api, int jobId, int snagId, Map<String, Object?> what, {String capability = 'job.snag_change', String said = 'The snag'}) async {
  final sent = await sendAndDecide(context, api, capability, <String, Object?>{'jobId': jobId, 'snagId': snagId, ...what}, said, failed: 'The Office could not take that. Try again.');
  if (context.mounted && sent.said != null) ScaffoldMessenger.maybeOf(context)?.showSnackBar(SnackBar(content: Text(sent.said!)));
  return sent.approved;
}

class SnagCard extends StatelessWidget {
  const SnagCard({super.key, required this.api, required this.jobId, required this.customer, required this.snag, required this.onChanged});
  final EngineApi api;
  final int jobId;
  final String customer;
  final JobSnag snag;
  final VoidCallback onChanged;
  static const TextStyle _quiet = TextStyle(fontSize: 14, color: OfficeColors.quiet), _care = TextStyle(fontSize: 14, color: OfficeColors.care);

  Future<void> _order(BuildContext context) => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => OrderPage(api: api, quoteIds: const <int>[], shelf: const <({int itemId, int milli})>[], sales: [for (final n in snag.toOrder) (invoiceId: null, snagId: snag.id, itemId: n.itemId!, milli: n.toBuyMilli)])));

  Future<void> _day(BuildContext context) async {
    final now = DateTime.now(), today = DateTime(now.year, now.month, now.day), held = DateTime.tryParse(snag.fixOn ?? '');
    final d = await showDatePicker(context: context, initialDate: held == null || held.isBefore(today) ? today : held, firstDate: today, lastDate: today.add(const Duration(days: 365)), helpText: 'Which day will you fix it?');
    if (d != null && context.mounted) await changeSnag(context, api, jobId, snag.id, <String, Object?>{'on': '${d.year}-${'${d.month}'.padLeft(2, '0')}-${'${d.day}'.padLeft(2, '0')}'});
  }

  Future<bool> _fixed(BuildContext context) => changeSnag(context, api, jobId, snag.id, const <String, Object?>{}, capability: 'job.snag_close', said: 'The snag is fixed');

  Future<void> _needs(BuildContext context) async {
    final said = await openSnag(context, api, jobId, snag: snag);
    if (said != null && said.isNotEmpty && context.mounted) ScaffoldMessenger.maybeOf(context)?.showSnackBar(SnackBar(content: Text(said)));
  }

  Future<void> _local(BuildContext context, SnagNeed n, bool on) async {
    final why = await keepSnagLocal(api, snag.id, n.itemId!, on);
    if (why != null && context.mounted) ScaffoldMessenger.maybeOf(context)?.showSnackBar(SnackBar(content: Text(why)));
  }

  /// Ticked off, and then its slip: without it the job looks as if that cost nothing.
  Future<void> _got(BuildContext context, SnagNeed n) async {
    final sent = await changeSnag(context, api, jobId, snag.id, <String, Object?>{'got': <String>[n.key]}, said: 'Got it locally');
    if (!sent || api is! PapersApi || !context.mounted) return;
    await showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      builder: (c) => SafeArea(
        child: Padding(
          padding: const EdgeInsets.all(20),
          child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            Text('What did it cost?', style: officeFigure(size: 24)),
            const SizedBox(height: 6),
            const Text('Photograph the slip, and what it cost goes to this job. Without it the job looks as if it was free.', style: _quiet),
            const SizedBox(height: 14),
            PaperButton(api: api, place: 'job:$jobId', words: 'Photograph the slip', onDone: () => Navigator.of(c).maybePop()),
            TextButton(key: const Key('slip-later'), onPressed: () => Navigator.of(c).pop(), child: const Text('Not now')),
          ]),
        ),
      ),
    );
  }

  ({String words, Future<void> Function(BuildContext) go}) get _next {
    final way = snag.needs.where((n) => n.stands == 'way' && n.orderId != null).firstOrNull;
    if (snag.toOrder.isNotEmpty) return (words: 'Place the order', go: _order);
    if (way != null) return (words: 'It came', go: (c) => itCame(c, api, way.orderId!));
    if (snag.fixOn == null && snag.stands != 'order') return (words: 'Choose the day', go: _day);
    return (words: 'It is fixed', go: _fixed);
  }

  @override
  Widget build(BuildContext context) {
    final next = _next, on = snag.fixOn, missed = on != null && on.compareTo(todayIso()) < 0;
    Future<void> act(Future<void> Function(BuildContext) go) async {
      await go(context);
      onChanged();
    }

    return Container(
      key: Key('snag-${snag.id}'),
      margin: const EdgeInsets.only(bottom: 10),
      padding: const EdgeInsets.fromLTRB(16, 10, 6, 14),
      decoration: BoxDecoration(color: OfficeColors.paper, borderRadius: BorderRadius.circular(18), border: Border.all(color: OfficeColors.line)),
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Expanded(child: Padding(padding: const EdgeInsets.only(top: 10), child: Text(plain(snag.note), style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w600)))),
          PopupMenuButton<String>(
            key: Key('snag-menu-${snag.id}'),
            tooltip: 'Do something with this snag',
            onSelected: (v) => act(switch (v) { 'needs' => _needs, 'day' => _day, _ => _fixed }),
            itemBuilder: (_) => <PopupMenuEntry<String>>[
              PopupMenuItem<String>(value: 'needs', child: Text(snag.needs.isEmpty ? 'It needs something' : 'Change what it needs')),
              PopupMenuItem<String>(value: 'day', child: Text(on == null ? 'Choose the day' : 'Change the day')),
              const PopupMenuItem<String>(value: 'fixed', child: Text('It is fixed')),
            ],
          ),
        ]),
        for (final n in snag.needs)
          Padding(
            padding: const EdgeInsets.only(top: 8, right: 10),
            child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              Row(children: [
              Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [Text(<String>[plain(n.name), if (n.amount.isNotEmpty) n.amount].join(', ')), Text(needSays(n), style: n.stands == 'here' ? const TextStyle(fontSize: 14, color: OfficeColors.good) : n.late || n.stands == 'order' || n.stands == 'local' ? _care : _quiet)])),
              if (n.stands == 'local') OutlinedButton(key: Key('snag-got-${n.key}'), onPressed: () => act((c) => _got(c, n)), child: const Text('Got it')),
            ]),
              if (n.itemId != null && n.toBuyMilli > 0 && (n.stands == 'order' || n.stands == 'local')) OrderOrLocal(id: '${n.itemId}', local: n.stands == 'local', orders: 'It goes on an order.', onPick: (v) => act((c) => _local(c, n, v))),
              if (n.stands == 'way' && n.orderId != null && n.itemId != null) Align(alignment: Alignment.centerLeft, child: TextButton(key: Key('snag-mind-${n.itemId}'), style: TextButton.styleFrom(padding: EdgeInsets.zero), onPressed: () => act((c) => getItLocallyAfterAll(c, api, snag.id, n)), child: const Text('Get it locally after all'))),
            ]),
          ),
        if (on != null) Padding(padding: const EdgeInsets.only(top: 8), child: Text('${missed ? 'It was to be fixed on' : 'To be fixed on'} ${plain(on)}${snag.fixer == null ? '' : ', ${snag.fixer}'}', style: missed ? _care : _quiet)),
        Padding(padding: const EdgeInsets.only(top: 12, right: 10), child: OutlinedButton(key: Key('snag-next-${snag.id}'), onPressed: () => act(next.go), child: Text(next.words))),
      ]),
    );
  }
}
