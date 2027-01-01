// It is on order, and somebody gets it from a shop close by after all (docs/decisions/snags.md, section 6). The order is cancelled by the ordinary card, and the supplier still has to hear of it: the words are ready, the person sends them. An order that holds other things too is never cancelled for one of them: that is said, and it opens.
import 'dart:async';

import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../core/office_theme.dart';
import '../../core/ui/approval_here.dart';
import '../../data/job_days.dart' show todayIso;
import '../../data/snag.dart';
import '../../engine/assistant_model.dart' show parsePartyList;
import '../../engine/engine_api.dart';
import '../../engine/print_button.dart' show whatsAppTo;
import '../../engine/record_page.dart' show RecordPage;

Future<bool> _ask(BuildContext context, String title, String words, String yes, String no) async => await showDialog<bool>(
      context: context,
      builder: (c) => AlertDialog(
        title: Text(title, style: officeFigure(size: 22)),
        content: Text(words, key: const Key('mind-words')),
        actions: [
          TextButton(key: const Key('mind-no'), onPressed: () => Navigator.of(c).pop(false), child: Text(no)),
          FilledButton(key: const Key('mind-yes'), onPressed: () => Navigator.of(c).pop(true), child: Text(yes)),
        ],
      ),
    ) ?? false;

Future<void> getItLocallyAfterAll(BuildContext context, EngineApi api, int snagId, SnagNeed n) async {
  final what = 'order${n.number == null ? '' : ' #${n.number}'}', who = n.supplier ?? 'the supplier';
  if (!n.alone) {
    if (await _ask(context, 'More is on that order', '${n.name} is on $what from $who, with other things. Change it there.', 'Open the order', 'Leave it') && context.mounted) await Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => RecordPage(api: api, kind: 'document', id: n.orderId!)));
    return;
  }
  if (!await _ask(context, 'Get it locally after all?', '${n.name} is on $what from $who. That order is cancelled, and it goes on your shopping list.', 'Cancel the order', 'Leave it') || !context.mounted) return;
  final sent = await sendAndDecide(context, api, 'purchase_order.cancel', <String, Object?>{'orderId': n.orderId, 'reason': 'Got locally instead', 'cancelledOn': todayIso()}, 'The order is not needed', failed: 'The Office could not take that. Try again.');
  if (!context.mounted) return;
  if (!sent.approved) {
    if (sent.said != null) ScaffoldMessenger.maybeOf(context)?.showSnackBar(SnackBar(content: Text(sent.said!)));
    return;
  }
  final why = await keepSnagLocal(api, snagId, n.itemId!, true);
  if (!context.mounted) return;
  if (why != null) ScaffoldMessenger.maybeOf(context)?.showSnackBar(SnackBar(content: Text(why)));
  final words = 'Hi, please cancel $what: ${n.name}. We do not need it any more. Thank you.';
  if (!await _ask(context, 'Tell $who', words, 'Send on WhatsApp', 'Not now')) return;
  String? phone;
  try {
    final r = await api.read('/engine/parties?id=${n.supplierId}');
    phone = parsePartyList(r.status, r.body)?.where((p) => p.id == n.supplierId).firstOrNull?.phone;
  } catch (_) {}   // WhatsApp asks who it is for
  unawaited(launchUrl(whatsAppTo(phone, words), mode: LaunchMode.externalApplication).catchError((_) => false));
}
