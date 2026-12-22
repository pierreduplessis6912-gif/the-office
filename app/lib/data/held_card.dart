// The approval card as the ENGINE worded it (GET /actions/pending, the `card` of each action; docs/decisions/approval-cards.md): a title and lines, drawn as they arrive. The app adds no words and works nothing out.
class HeldLine {
  final String label;
  final String value;
  const HeldLine(this.label, this.value);
}

class HeldCard {
  final String title;
  final List<HeldLine> lines;
  const HeldCard(this.title, this.lines);
}

/// Null when there is no card or any part of it cannot be read: half a card would hide something from the person approving.
HeldCard? parseHeldCard(Object? v) {
  if (v is! Map) return null;
  final title = v['title'];
  final raw = v['lines'];
  if (title is! String || title.isEmpty || raw is! List) return null;
  final lines = <HeldLine>[];
  for (final l in raw) {
    if (l is! Map || l['label'] is! String || l['value'] is! String) return null;
    lines.add(HeldLine(l['label'] as String, l['value'] as String));
  }
  return HeldCard(title, lines);
}

/// The app's own title for a held action, used only when the engine sent no card.
String heldTitle(String type) {
  switch (type) {
    case 'engine.party.create':
      return 'Add a customer or supplier';
    case 'engine.party.edit':
      return 'Change a customer or supplier';
    case 'engine.expense.record':
      return 'Record an expense';
    case 'engine.expense.void':
      return 'Void an expense';
    case 'engine.supplier_invoice.record':
      return 'Record a supplier bill';
    case 'engine.payment.record':
      return 'Record a payment';
    case 'engine.supplier_payment.record':
      return 'Pay a supplier';
    case 'engine.payment.refund':
      return 'Refund an overpayment';
    case 'engine.refund.record':
      return 'Refund credit';
    case 'engine.job.create':
      return 'Make a job';
    case 'engine.job.schedule':
      return 'Schedule a job';
    case 'engine.job.assign':
      return 'Put someone on a job';
    case 'engine.job.cancel':
      return 'Cancel a job';
    case 'engine.job.link':
      return 'Tie money to a job';
    case 'engine.job.complete':
      return 'Mark a job done';
    case 'engine.job.snag_raise':
      return 'Note a snag';
    case 'engine.job.snag_close':
      return 'Close a snag';
    case 'engine.quotation.create':
      return 'Make a quotation';
    case 'engine.invoice.issue':
      return 'Issue an invoice';
    default:
      final bare = type.startsWith('engine.') ? type.substring(7) : type;
      return bare.replaceAll('_', ' ').replaceAll('.', ' ');
  }
}
