// The reminder scenarios for the gallery: how a reminder surfaces from the main orb, from a record's small orb and from a page's small orb, and the To do list that gathers them. Sample words and an in-memory stand-in for the engine; nothing here is business data. Days are fixed to 17 December 2026 so the picture is the same every time.
import 'package:flutter/material.dart';

import '../../core/office_theme.dart';
import '../../core/ui/items_page.dart';
import '../../core/ui/orb_reply.dart';
import '../../core/ui/reminder_tile.dart';
import '../../core/ui/todo_page.dart';
import '../../data/reminder_offer.dart';
import '../../data/reminders.dart';
import '../../engine/assistant_model.dart' show AttentionEntry;
import '../../engine/engine_api.dart';

final DateTime _today = DateTime(2026, 12, 17);

/// An in-memory list that answers the way the engine's reminder routes do, so the real To do page can be tried here.
class SampleReminders implements RemindersApi {
  SampleReminders() {
    _add('Buy dog food', null, null);
    _add('Get silicone for the shower', '2026-12-18', 'Naidoo: bathroom refit', time: '08:00');
    _add('Order trims', '2026-12-17', 'Mkize: invoice 31', time: '14:00');
    _add('Query expenses with the accountant', null, 'Profit and loss');
    _add('Chase Mokoena about the gate code', '2026-12-14', 'Mokoena');
  }
  final List<Map<String, Object?>> _rows = <Map<String, Object?>>[];
  int _next = 1;

  void _add(String text, String? due, String? where, {String? time}) => _rows.add(<String, Object?>{'id': _next++, 'text': text, 'dueOn': due, 'dueTime': time, 'status': 'open', 'aboutLabel': where, 'about': where == null ? null : <String, Object?>{'kind': 'page', 'key': 'x'}});

  EngineResponse _ok(Object? body) => EngineResponse(200, body);

  @override
  Future<EngineResponse> listReminders({String status = 'open', String? about}) async {
    final open = _rows.where((r) => r['status'] == 'open').toList();
    final shown = open.where((r) => about == null || r['aboutLabel'] == about).map((r) {
      final due = r['dueOn'] as String?;
      return <String, Object?>{...r, 'overdue': due != null && due.compareTo('2026-12-17') < 0};
    }).toList();
    return _ok(<String, Object?>{'status': 'ok', 'result': <String, Object?>{'reminders': shown, 'counts': <String, Object?>{'open': open.length}}});
  }

  @override
  Future<EngineResponse> addReminders(List<Map<String, Object?>> items, {String? said}) async {
    for (final i in items) {
      _add(i['text'] as String, i['dueOn'] as String?, null);
    }
    return _ok(<String, Object?>{'status': 'ok'});
  }

  @override
  Future<EngineResponse> reminderAction(int id, String action, {String? dueOn, String? dueTime, String? reason}) async {
    for (final r in _rows) {
      if (r['id'] != id) continue;
      if (action == 'done') r['status'] = 'done';
      if (action == 'drop') r['status'] = 'dropped';
      if (action == 'reopen') r['status'] = 'open';
      if (action == 'move') {
        r['dueOn'] = dueOn;
        r['dueTime'] = dueTime;
      }
    }
    return _ok(<String, Object?>{'status': 'ok'});
  }
}

class ReminderSamples extends StatefulWidget {
  const ReminderSamples({super.key});

  @override
  State<ReminderSamples> createState() => _ReminderSamplesState();
}

class _ReminderSamplesState extends State<ReminderSamples> {
  final SampleReminders _api = SampleReminders();

  static const List<AttentionEntry> _offered = <AttentionEntry>[
    AttentionEntry(
      kind: 'invoice_late',
      title: 'Mkize: invoice 31',
      detail: 'Eight days late.',
      amountMinor: 1250000,
      offer: ReminderOffer(text: 'Chase Mkize about the invoice', aboutKind: 'document', aboutId: 31, dueOn: '2026-12-18', dueTime: '09:00'),
    ),
    AttentionEntry(kind: 'bill_due_soon', title: 'Cape Timber: bill', detail: 'Due on Friday.', amountMinor: 480000),
  ];

  Widget _head(String t, String sub) => Padding(
        padding: const EdgeInsets.only(top: 22, bottom: 8),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text(t, style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w600, color: OfficeColors.ink)),
          Text(sub, style: const TextStyle(fontSize: 13, color: OfficeColors.quiet)),
        ]),
      );

  Widget _page(String title, List<Widget> children) => Container(
        padding: const EdgeInsets.fromLTRB(16, 14, 16, 8),
        decoration: BoxDecoration(color: OfficeColors.paper, borderRadius: BorderRadius.circular(16), border: Border.all(color: OfficeColors.line)),
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Text(title, style: const TextStyle(fontSize: 12, color: OfficeColors.quiet)),
          const SizedBox(height: 6),
          ...children,
        ]),
      );

  @override
  Widget build(BuildContext context) {
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      const Text('Where a reminder is kept follows what it is about. Say it in one breath and the Office splits it and files each part where it belongs.', style: TextStyle(fontSize: 13, color: OfficeColors.quiet)),
      _head('1. The main orb splits one sentence', 'Two things, said together. One is general; one belongs to Naidoo\'s job.'),
      const OrbReply(
        question: 'Remind me to buy dog food and get silicone for Naidoo\'s job',
        sentence: 'Added two things to your list.',
      ),
      _page('What was kept', const [
        ReminderTile(text: 'Buy dog food', where: 'General'),
        ReminderTile(text: 'Get silicone', where: 'Naidoo: bathroom refit', due: 'Tomorrow, 08:00'),
      ]),
      _head('2. On Mkize\'s invoice, the small orb', 'Said on the page, so it belongs to the page. Nothing to choose.'),
      const OrbReply(question: 'Remind me to order trims', sentence: 'Done. I\'ll keep it with Mkize\'s invoice 31.'),
      _page('Invoice 31 · Mkize', const [
        ReminderTile(text: 'Order trims', where: 'Mkize: invoice 31', due: 'Today, 14:00'),
      ]),
      _head('3. On the Profit and loss page', 'The same, for a report. It shows up there each time you open it.'),
      const OrbReply(question: 'Remind me to query expenses with the accountant', sentence: 'Kept with your Profit and loss.'),
      _page('Profit and loss', const [
        ReminderTile(text: 'Query expenses with the accountant', where: 'Profit and loss'),
      ]),
      _head('4. Saying a time, and moving to one', 'Say the day and time and it is kept to the minute. Later, tap the words, then "Pick a day and time". A time with no day means today, or tomorrow if that time has passed.'),
      const OrbReply(question: 'Remind me to call the accountant tomorrow at 8am', sentence: 'Added. Tomorrow at 08:00.'),
      _page('What was kept', const [
        ReminderTile(text: 'Call the accountant', where: 'General', due: 'Tomorrow, 08:00'),
      ]),
      const OrbReply(question: 'Remind me to phone the plumber at 8am', sentence: 'Added. Tomorrow at 08:00.'),
      _head('5. The Office offers a reminder', 'On a page of things needing attention, an overdue item can carry "Remind me tomorrow at 09:00". Nothing is kept until you tap it.'),
      Container(
        padding: const EdgeInsets.fromLTRB(16, 4, 16, 16),
        decoration: BoxDecoration(color: OfficeColors.daylight, borderRadius: BorderRadius.circular(16), border: Border.all(color: OfficeColors.line)),
        child: ItemsPage(name: 'Money', embedded: true, items: _offered, onEverything: () {}, onRemind: (o) async => true),
      ),
      _head('6. The To do list gathers all of it', 'Late first, then today, then coming up, then no day. Tick, tap the words to move or drop. Try it.'),
      Container(
        padding: const EdgeInsets.fromLTRB(16, 4, 16, 16),
        decoration: BoxDecoration(color: OfficeColors.daylight, borderRadius: BorderRadius.circular(16), border: Border.all(color: OfficeColors.line)),
        child: TodoPage(api: _api, embedded: true, now: () => _today),
      ),
    ]);
  }
}
