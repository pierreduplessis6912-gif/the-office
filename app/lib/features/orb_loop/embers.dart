// The five embers on the home screen, and which of them is lit. An ember is lit when something is waiting on the person. The sorting is the engine's: each needs-attention item carries a kind, and this file only says which ember a kind belongs to. It never decides what counts as late or overdue. Held approvals come from their own read. Reminders and to-dos will fold into Inbox when the engine has them; today Inbox is messages nobody has claimed and open cases.
import '../../engine/assistant_model.dart' show AttentionEntry;

enum EmberKind { approve, money, jobs, todo, inbox }

const Map<EmberKind, String> emberNames = <EmberKind, String>{
  EmberKind.approve: 'Approve',
  EmberKind.money: 'Money',
  EmberKind.jobs: 'Jobs',
  EmberKind.todo: 'To do',
  EmberKind.inbox: 'Inbox',
};

const Set<String> _moneyKinds = <String>{'invoice_late', 'bill_overdue', 'bill_due_soon', 'quote_expired', 'payment_said', 'quote_chosen', 'quote_won', 'balance_to_invoice', 'delivery_problem'};
const Set<String> _jobKinds = <String>{'job_overdue', 'job_snag', 'capacity_clash', 'material_short', 'sale_owed'};
const Set<String> _inboxKinds = <String>{'message', 'message_unmatched', 'case_open'};

class EmberCount {
  const EmberCount(this.kind, this.count);
  final EmberKind kind;
  final int count;

  String get label => emberNames[kind]!;
  bool get lit => count > 0;
}

/// All five embers, always in the same order. [held] is how many actions wait for approval; [attention] is the engine's list; [todo] is how many reminders are open (the engine counts them; a due reminder also appears in [attention] as 'reminder_due', which belongs to no other ember, so it is not counted twice).
List<EmberCount> embersFrom({required int held, required List<AttentionEntry> attention, int todo = 0}) {
  int of(Set<String> kinds) => attention.where((a) => kinds.contains(a.kind)).length;
  return <EmberCount>[
    EmberCount(EmberKind.approve, held),
    EmberCount(EmberKind.money, of(_moneyKinds)),
    EmberCount(EmberKind.jobs, of(_jobKinds)),
    EmberCount(EmberKind.todo, todo),
    EmberCount(EmberKind.inbox, of(_inboxKinds)),
  ];
}

/// The needs-attention items behind one ember, for the page it opens.
List<AttentionEntry> itemsFor(EmberKind kind, List<AttentionEntry> attention) {
  final kinds = switch (kind) {
    EmberKind.money => _moneyKinds,
    EmberKind.jobs => _jobKinds,
    EmberKind.inbox => _inboxKinds,
    EmberKind.approve || EmberKind.todo => const <String>{},
  };
  return attention.where((a) => kinds.contains(a.kind)).toList();
}
