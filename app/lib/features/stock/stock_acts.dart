// What a tap does along the line of stock (docs/decisions/stock-line.md): send an order, put away what came, load a job, say what came back. Each goes to the engine as a request and is approved on the spot, on one card.
import 'package:flutter/material.dart';

import '../../core/ui/approval_here.dart';
import '../../core/ui/photo_kinds.dart';
import '../../data/stock_line.dart';
import '../../engine/engine_api.dart';
import '../../engine/print_button.dart' show openShareSheet;
import '../../engine/record_page.dart' show RecordPage;
import 'back_page.dart';

String _today() {
  final d = DateTime.now();
  return '${d.year}-${d.month.toString().padLeft(2, '0')}-${d.day.toString().padLeft(2, '0')}';
}

void _tell(BuildContext context, Sent sent) {
  if (context.mounted && sent.said != null) ScaffoldMessenger.maybeOf(context)?.showSnackBar(SnackBar(content: Text(sent.said!)));
}

Future<void> sendOrder(BuildContext context, EngineApi api, int orderId) => openShareSheet(context, api, 'document/$orderId', documentId: orderId, quiet: true);

/// One card with everything still to come filled in as arrived. Somebody who may only say what came gets the order itself, where the earlier way is.
Future<void> itCame(BuildContext context, EngineApi api, int orderId) async {
  if (!await askWhatCame(context, api, orderId) || !context.mounted) return;
  final sent = await sendAndDecide(context, api, 'delivery.arrive', <String, Object?>{'orderId': orderId, 'receivedOn': _today()}, 'A delivery arrived', failed: 'The Office could not take that. Try again.');
  if (!context.mounted) return;
  if (const <String>{'not_permitted', 'unknown_capability', 'capability_unavailable'}.contains(sent.refused)) {
    await Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => RecordPage(api: api, kind: 'document', id: orderId)));
    return;
  }
  _tell(context, sent);
}

/// Everything that is kept for the job, on one card, where an amount can still be changed.
Future<void> loadTheJob(BuildContext context, EngineApi api, int jobId) async {
  final sent = await sendAndDecide(context, api, 'job.load', <String, Object?>{'jobId': jobId}, 'Load the job', failed: 'The Office could not take that. Try again.');
  if (context.mounted) _tell(context, sent);
}

/// Somebody has it, from a shop close by. What it cost comes with the slip.
Future<void> gotLocally(BuildContext context, EngineApi api, int jobId, LineOf l) async {
  final sent = await sendAndDecide(context, api, 'job.sourced', <String, Object?>{'jobId': jobId, 'lines': <Object?>[<String, Object?>{'itemId': l.itemId, 'quantityMilli': l.milli}]}, 'Got it locally', failed: 'The Office could not take that. Try again.');
  if (context.mounted) _tell(context, sent);
}

/// What was invoiced and is here, given to them; [all]: they have all of it already, so the count is put right first.
Future<void> handOver(BuildContext context, EngineApi api, int invoiceId, {bool all = false}) async {
  final sent = await sendAndDecide(context, api, 'sale.handover', <String, Object?>{'invoiceId': invoiceId, if (all) 'all': true}, all ? 'They have it all' : 'Handed over', failed: 'The Office could not take that. Try again.');
  if (context.mounted) _tell(context, sent);
}

Future<void> whatCameBack(BuildContext context, EngineApi api, int jobId) => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => BackPage(api: api, jobId: jobId)));
