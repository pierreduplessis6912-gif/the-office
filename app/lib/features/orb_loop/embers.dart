// What waits, sorted into five, and which of them stands on Today. An ember is lit when something is waiting on the person. The sorting is the engine's: each needs-attention item carries a kind, and this file only says which ember a kind belongs to. It never decides what counts as late or overdue. Held approvals come from their own read. Reminders and to-dos will fold into Inbox when the engine has them; today Inbox is messages nobody has claimed and open cases.
import '../../engine/assistant_model.dart' show AttentionEntry;

enum EmberKind { approve, jobs, money, todo, inbox }

const Map<EmberKind, String> emberNames = <EmberKind, String>{
  EmberKind.approve: 'Approve',
  EmberKind.money: 'Money',
  EmberKind.jobs: 'Jobs',
  EmberKind.todo: 'To do',
  EmberKind.inbox: 'Inbox',
};

const Set<String> _moneyKinds = <String>{'invoice_late', 'bill_overdue', 'bill_due_soon', 'quote_expired', 'payment_said', 'quote_chosen', 'quote_won', 'balance_to_invoice', 'delivery_problem'};
const Set<String> _jobKinds = <String>{'job_overdue', 'job_snag', 'capacity_clash', 'material_short', 'sale_owed', 'work_show'};
const Set<String> _inboxKinds = <String>{'message', 'message_unmatched', 'case_open'};

/// A next step on a quote that is about its job (choose the days, is the work done?) belongs with the jobs, where he looked for it (Pierre, 2026-12-30).
EmberKind? _of(AttentionEntry a) => a.kind == 'quote_won' && a.jobId != null || _jobKinds.contains(a.kind) ? EmberKind.jobs : _moneyKinds.contains(a.kind) ? EmberKind.money : _inboxKinds.contains(a.kind) ? EmberKind.inbox : null;

class EmberCount {
  const EmberCount(this.kind, this.count);
  final EmberKind kind;
  final int count;

  String get label => emberNames[kind]!;
  bool get lit => count > 0;
}

/// All five embers, always in the same order. [held] is how many actions wait for approval; [attention] is the engine's list; [todo] is how many reminders are open (the engine counts them; a due reminder also appears in [attention] as 'reminder_due', which belongs to no other ember, so it is not counted twice).
List<EmberCount> embersFrom({required int held, required List<AttentionEntry> attention, int todo = 0}) {
  int of(EmberKind kind) => itemsFor(kind, attention).length;
  return <EmberCount>[
    EmberCount(EmberKind.approve, held),
    EmberCount(EmberKind.jobs, of(EmberKind.jobs)),
    EmberCount(EmberKind.money, of(EmberKind.money)),
    EmberCount(EmberKind.todo, todo),
    EmberCount(EmberKind.inbox, of(EmberKind.inbox)),
  ];
}

/// The needs-attention items behind one ember, for the page it opens.
List<AttentionEntry> itemsFor(EmberKind kind, List<AttentionEntry> attention) => attention.where((a) => _of(a) == kind).toList();

const Map<String, Set<String>> _roomKinds = <String, Set<String>>{
  'jobs': _jobKinds,
  'marketing': <String>{'work_show'},
  'quotes': <String>{'quote_expired', 'quote_chosen', 'quote_won', 'balance_to_invoice'},
  'money': <String>{'invoice_late', 'bill_overdue', 'bill_due_soon', 'payment_said'},
  'stock': <String>{'stock_low', 'delivery_problem'},
  'inbox': _inboxKinds,
};

/// How much waits in a room, for the number on its tile. An item counts in one room.
int waitsIn(String room, List<AttentionEntry> attention) => attention.where((a) => a.kind == 'work_show' ? room == 'marketing' : a.kind == 'quote_won' && a.jobId != null ? room == 'jobs' : _roomKinds[room]?.contains(a.kind) ?? false).length;
