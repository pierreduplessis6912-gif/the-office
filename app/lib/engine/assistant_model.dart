// What the assistant screen reads from the engine's interpreter (POST /engine/interpret, GET /actions/pending and the confirm route) for everything built since the first slice: customers and suppliers, expenses and the VAT summary,
// and any held write (a new party, an expense; later a credit note and the rest). Backend contract: tools/engine-interpret-stack.test.js; the files in test/fixtures/slice named assistant-* are the engine's real answers, kept equal to
// the backend by tools/slice-mokoena.test.js, so the app and the engine cannot drift apart unseen.
//
// THE SCREEN COMPUTES NOTHING. A figure arrives as a whole number of minor units (or a total the ENGINE stamped on the held action) and is only formatted here; no total, tax, balance or status is worked out. Every reader is defensive:
// it never throws, returns an "unusable" turn for anything it does not understand, and bounds lists and text so a hostile or very large answer cannot make the app do unbounded work. No Flutter import, so it can be tested without a device.
import '../data/snag.dart' show FixedSnag, JobOrder, JobSnag, parseFixed, parseJobOrders, parseSnags;
import 'dart:convert';
import '../core/plain_words.dart';
import '../data/reminder_offer.dart';
import '../slice_model.dart' show randFromMinor;
import '../data/job_photos.dart' show JobPhoto; import '../data/held_card.dart'; import '../data/place.dart';
export '../data/held_card.dart';

const int _maxList = 5000;   // only a guard against nonsense: how long a list may be is the engine's to say (docs/decisions/finding.md, "The first fifty")
const int _maxText = 400;

String? _text(Object? v) => v is String ? (v.length > _maxText ? v.substring(0, _maxText) : v) : null;
int? _int(Object? v) {
  if (v is int) return v;
  if (v is double && v.isFinite && v == v.roundToDouble()) return v.toInt();
  return null;
}

Map<String, Object?>? _map(Object? v) => v is Map ? <String, Object?>{for (final e in v.entries) e.key.toString(): e.value} : null;
List<Object?> _list(Object? v) => v is List ? v.take(_maxList).toList() : const <Object?>[];

enum AssistantKind { explained, parties, vat, expenses, held, ambiguous, notUnderstood, refused, captured, unusable }

class AssistantParty {
  final int id;
  final String name;
  final String roles;
  const AssistantParty({required this.id, required this.name, required this.roles});
}

class AssistantVat {
  final String from;
  final String to;
  final int field1Minor;
  final int field4Minor;
  final int inputTaxMinor;
  final int netVatMinor;
  final bool locked;
  final int incompleteDocuments;
  final List<String> notes;
  const AssistantVat({required this.from, required this.to, required this.field1Minor, required this.field4Minor, required this.inputTaxMinor, required this.netVatMinor, required this.locked, required this.incompleteDocuments, required this.notes});
}

class AssistantExpense {
  final int id;
  final String supplier;
  final String category;
  final String incurredOn;
  final int grossMinor;
  final bool claimable;
  const AssistantExpense({required this.id, required this.supplier, required this.category, required this.incurredOn, required this.grossMinor, required this.claimable});
}

class AssistantTurn {
  final AssistantKind kind;
  final String? capability;
  final String? message;
  final int? actionId;
  final List<AssistantParty> parties;
  final AssistantVat? vat;
  final List<AssistantExpense> expenses;
  /// Plain words a model wrote about the engine's own answer (POST /engine/interpret with explain). Only ever shown beside what the engine answered, never instead of a write's approval card.
  final String? told;
  const AssistantTurn({required this.kind, this.capability, this.message, this.actionId, this.parties = const <AssistantParty>[], this.vat, this.expenses = const <AssistantExpense>[], this.told});
  AssistantTurn withTold(String words) => AssistantTurn(kind: kind == AssistantKind.unusable ? AssistantKind.explained : kind, capability: capability, message: message, actionId: actionId, parties: parties, vat: vat, expenses: expenses, told: words);
  const AssistantTurn.unusable() : this(kind: AssistantKind.unusable);
}

List<AssistantParty> _parties(Object? v) {
  final out = <AssistantParty>[];
  for (final item in _list(v)) {
    final m = _map(item);
    final id = m == null ? null : _int(m['id']);
    final name = m == null ? null : _text(m['name']);
    if (m == null || id == null || name == null) continue;
    final roles = _list(m['roles']).whereType<String>().join(', ');
    out.add(AssistantParty(id: id, name: name, roles: roles));
  }
  return out;
}

/// Reads the answer of POST /engine/interpret. A read is shown as the engine's own answer; a write is HELD (nothing is recorded until it is confirmed); anything else is an honest refusal.
AssistantTurn parseInterpret(int status, Object? body) {
  final turn = _parseInterpret(status, body);
  final b = _map(body);
  final t = status == 200 && b != null && b['status'] == 'ok' ? _map(b['told']) : null;
  final words = t == null ? null : _text(t['text']);
  return words == null || words.trim().isEmpty ? turn : turn.withTold(words);
}

AssistantTurn _parseInterpret(int status, Object? body) {
  final b = _map(body);
  if (b == null) return const AssistantTurn.unusable();
  if (status == 422 && b['error'] == 'not_understood') return AssistantTurn(kind: AssistantKind.notUnderstood, message: _text(b['message']));
  if (status != 200) return AssistantTurn(kind: AssistantKind.refused, message: _text(b['message']) ?? _text(b['error']) ?? 'That was not possible.');
  // A voice note, photo or document that was KEPT (and perhaps read or heard) but not turned into anything: said plainly, nothing was done with it.
  if (b['status'] == 'captured' || b['status'] == 'filed') return AssistantTurn(kind: AssistantKind.captured, message: _text(b['message']) ?? 'Saved. Nothing was done with it.');
  final understood = _map(b['understood']);
  final capability = understood == null ? null : _text(understood['capability']);
  if (b['status'] == 'held') {
    final id = _int(b['actionId']);
    if (id == null) return const AssistantTurn.unusable();
    return AssistantTurn(kind: AssistantKind.held, capability: capability, actionId: id, message: _text(b['message']));
  }
  if (b['status'] != 'ok') return const AssistantTurn.unusable();
  final r = _map(b['result']);
  if (r == null) return const AssistantTurn.unusable();
  // what was remembered, said in the engine's words: a note's own text and its date, newest first. Nothing is added, ranked or summarised here.
  if (capability == 'memory.note') {
    final said = _text(r['message']);
    if (said == null) return const AssistantTurn.unusable();
    return AssistantTurn(kind: AssistantKind.captured, capability: capability, message: said);
  }
  if (capability == 'memory.recall') {
    final found = _list(r['memories']);
    if (found.isEmpty) return AssistantTurn(kind: AssistantKind.captured, capability: capability, message: 'Nothing is remembered about that.');
    final lines = <String>[];
    for (final m in found) {
      final item = _map(m);
      if (item == null) continue;
      final text = _text(item['text']);
      if (text == null) continue;
      final at = _text(item['at']);
      lines.add('\u2022 $text${at == null || at.length < 10 ? '' : ' (${at.substring(0, 10)})'}');
    }
    if (lines.isEmpty) return const AssistantTurn.unusable();
    return AssistantTurn(kind: AssistantKind.captured, capability: capability, message: lines.join('\n'));
  }
  // a draft invoice made from a sentence: the engine's own words about it (the draft number and total), shown plainly. It is a working copy, not a sale.
  if (capability == 'invoice.draft') {
    final said = _text(r['message']);
    if (said == null) return const AssistantTurn.unusable();
    return AssistantTurn(kind: AssistantKind.captured, capability: capability, message: said);
  }
  if (capability == 'vat.summary') {
    final period = _map(r['period']);
    final f1 = _int(r['field1Minor']), f4 = _int(r['field4Minor']), input = _int(r['inputTaxMinor']), net = _int(r['netVatMinor']);
    final from = period == null ? null : _text(period['from']), to = period == null ? null : _text(period['to']);
    if (f1 == null || f4 == null || input == null || net == null || from == null || to == null) return const AssistantTurn.unusable();
    return AssistantTurn(kind: AssistantKind.vat, capability: capability, vat: AssistantVat(from: from, to: to, field1Minor: f1, field4Minor: f4, inputTaxMinor: input, netVatMinor: net, locked: r['locked'] == true, incompleteDocuments: _int(r['incompleteDocuments']) ?? 0, notes: _list(r['notes']).whereType<String>().map((n) => n.length > _maxText ? n.substring(0, _maxText) : n).toList()));
  }
  if (capability == 'expenses.find') {
    final rows = <AssistantExpense>[];
    for (final item in _list(r['expenses'])) {
      final m = _map(item);
      final id = m == null ? null : _int(m['id']);
      final gross = m == null ? null : _int(m['grossMinor']);
      if (m == null || id == null || gross == null) continue;
      rows.add(AssistantExpense(id: id, supplier: _text(m['supplierName']) ?? 'Supplier', category: _text(m['category']) ?? '', incurredOn: _text(m['incurredOn']) ?? '', grossMinor: gross, claimable: m['inputTaxClaimable'] == true));
    }
    return AssistantTurn(kind: AssistantKind.expenses, capability: capability, expenses: rows);
  }
  final parties = _parties(r['parties']);
  if (r['parties'] is List) {
    // finding parties answers a lookup; a list that came back because a NAME matched several people (a supplier or customer to choose from) is a question, not an answer
    return AssistantTurn(kind: capability == 'parties.find' ? AssistantKind.parties : AssistantKind.ambiguous, capability: capability, parties: parties);
  }
  return const AssistantTurn.unusable();
}

/// A write that is waiting for a person, read from GET /actions/pending.
class HeldAction {
  final int id;
  final String type;
  final Map<String, Object?> payload;
  final String transcript;

  /// What is being approved, as the engine worded it; null from an engine that sends none, or when it cannot be read whole.
  final HeldCard? card;
  const HeldAction({required this.id, required this.type, required this.payload, required this.transcript, this.card});
}

HeldAction? parseHeld(int status, Object? body, int actionId) {
  final b = _map(body);
  if (status != 200 || b == null) return null;
  for (final item in _list(b['pending'])) {
    final m = _map(item);
    if (m == null || _int(m['id']) != actionId) continue;
    final type = _text(m['type']);
    final raw = m['payload'];
    Map<String, Object?>? payload;
    if (raw is String) {
      try {
        payload = _map(jsonDecode(raw));
      } catch (_) {
        payload = null;
      }
    } else {
      payload = _map(raw);
    }
    if (type == null || payload == null) return null;
    return HeldAction(id: actionId, type: type, payload: payload, transcript: _text(m['source_transcript']) ?? '', card: parseHeldCard(m['card']));
  }
  return null;
}

/// The expenses the engine listed (GET /engine/expenses). Null when the answer cannot be read at all; a row that cannot be read is left out, nothing is guessed.
List<AssistantExpense>? parseExpenseList(int status, Object? body) {
  final b = _map(body);
  if (status != 200 || b == null || b['status'] != 'ok') return null;
  final r = _map(b['result']);
  if (r == null || r['expenses'] is! List) return null;
  final rows = <AssistantExpense>[];
  for (final item in _list(r['expenses'])) {
    final m = _map(item);
    final id = m == null ? null : _int(m['id']);
    final gross = m == null ? null : _int(m['grossMinor']);
    if (m == null || id == null || gross == null) continue;
    rows.add(AssistantExpense(id: id, supplier: _text(m['supplierName']) ?? 'Supplier', category: _text(m['category']) ?? '', incurredOn: _text(m['incurredOn']) ?? '', grossMinor: gross, claimable: m['inputTaxClaimable'] == true));
  }
  return rows;
}

/// Every engine action waiting for a person, in the order the engine gave them. An action that is not the engine's (a legacy one) or cannot be read is left out: nothing is guessed.
List<HeldAction> parseHeldList(int status, Object? body) {
  final b = _map(body);
  if (status != 200 || b == null) return const <HeldAction>[];
  final out = <HeldAction>[];
  for (final item in _list(b['pending'])) {
    final m = _map(item);
    final id = m == null ? null : _int(m['id']);
    final type = m == null ? null : _text(m['type']);
    if (id == null || type == null || !type.startsWith('engine.')) continue;
    final held = parseHeld(status, body, id);
    if (held != null) out.add(held);
  }
  return out;
}

/// The title of a held action: the engine's own words when it sent a card.
String heldHeading(HeldAction a) => a.card?.title ?? heldTitle(a.type);

String _titleCase(String key) {
  final spaced = key.replaceAllMapped(RegExp(r'([a-z])([A-Z])'), (m) => '${m[1]} ${m[2]}');
  return spaced.isEmpty ? spaced : spaced[0].toUpperCase() + spaced.substring(1).toLowerCase();
}

String _yesNo(Object? v) => v == true ? 'Yes' : 'No';

/// What the approver would be approving, in lines. [names] maps a record number to the name the engine's own record read gave (the held payload holds only numbers). Money is formatted, never worked out: the totals are the ones the engine stamped.
List<HeldLine> heldLines(HeldAction a, {Map<int, String> names = const <int, String>{}, Map<String, Object?>? draft}) {
  final card = a.card;
  if (card != null) return card.lines;
  final p = a.payload;
  final currency = _text(p['currency']);
  String money(Object? v) {
    final n = _int(v);
    return n == null ? '' : randFromMinor(n, currency: currency);
  }

  final out = <HeldLine>[];
  if (a.type == 'engine.party.create') {
    final name = _text(p['name']);
    if (name != null) out.add(HeldLine('Name', name));
    final kind = _text(p['kind']);
    if (kind != null) out.add(HeldLine('Kind', kind));
    final roles = _list(p['roles']).whereType<String>().join(', ');
    if (roles.isNotEmpty) out.add(HeldLine('Role', roles));
    final contact = _map(p['contact']);
    if (contact != null) {
      for (final k in const <String>['contactPerson', 'email', 'phone', 'address', 'vatNumber']) {
        final v = _text(contact[k]);
        if (v != null) out.add(HeldLine(_titleCase(k), v));
      }
      final term = _text(contact['paymentTermsDays']);
      if (term != null) out.add(HeldLine('Payment term', '$term days'));
    }
    return out;
  }
  if (a.type == 'engine.party.edit') {
    final id = _int(p['partyId']);
    if (id != null) out.add(HeldLine('Customer or supplier', names[id] ?? '#$id'));
    final name = _text(p['name']);
    if (name != null) out.add(HeldLine('New name', name));
    final contact = _map(p['contact']);
    if (contact != null) {
      for (final k in const <String>['contactPerson', 'email', 'phone', 'address', 'vatNumber', 'paymentTermsDays', 'hourlyRateMinor']) {
        if (!contact.containsKey(k)) continue;
        final v = _text(contact[k]);
        final label = k == 'paymentTermsDays' ? 'Payment term' : (k == 'hourlyRateMinor' ? 'Hourly rate' : _titleCase(k));
        out.add(HeldLine(label, v == null ? 'Cleared' : (k == 'paymentTermsDays' ? '$v days' : (k == 'hourlyRateMinor' ? 'R${(int.parse(v) / 100).toStringAsFixed(2)} an hour' : v))));
      }
    }
    return out;
  }
  if (a.type == 'engine.expense.record') {
    final sid = _int(p['supplierId']);
    if (sid != null) out.add(HeldLine('Supplier', names[sid] ?? 'Supplier #$sid'));
    final cat = _text(p['category']);
    if (cat != null) out.add(HeldLine('Category', cat.replaceAll('_', ' ')));
    final date = _text(p['incurredOn']);
    if (date != null) out.add(HeldLine('Date', date));
    final method = _text(p['method']);
    if (method != null) out.add(HeldLine('Paid by', method));
    final paid = money(p['amountPaidMinor']);
    if (paid.isNotEmpty) out.add(HeldLine('Amount paid', paid));
    final totals = _map(p['totals']);
    if (totals != null) {
      final net = money(totals['netMinor']), tax = money(totals['taxMinor']), gross = money(totals['grossMinor']);
      if (net.isNotEmpty) out.add(HeldLine('Before tax', net));
      if (tax.isNotEmpty) out.add(HeldLine('Tax', tax));
      if (gross.isNotEmpty) out.add(HeldLine('Total', gross));
    }
    out.add(HeldLine('Tax invoice held', _yesNo(p['taxInvoiceHeld'])));
    return out;
  }
  if (a.type == 'engine.payment.record' || a.type == 'engine.supplier_payment.record') {
    final supplierSide = a.type == 'engine.supplier_payment.record';
    final id = _int(p[supplierSide ? 'supplierId' : 'partyId']);
    if (id != null) out.add(HeldLine(supplierSide ? 'Supplier' : 'Customer', names[id] ?? '${supplierSide ? 'Supplier' : 'Customer'} #$id'));
    final amount = money(p['amountMinor']);
    if (amount.isNotEmpty) out.add(HeldLine('Amount', amount));
    final date = _text(p[supplierSide ? 'paidOn' : 'occurredOn']);
    if (date != null) out.add(HeldLine('Date', date));
    final method = _text(p['method']);
    if (method != null) out.add(HeldLine('Paid by', method));
    final account = _int(p['bankAccountId']);
    if (account != null) out.add(HeldLine('Bank account', 'Account #$account'));
    if (p['allocate'] == 'oldest_first') out.add(HeldLine('Settles', supplierSide ? 'Oldest bills first' : 'Oldest invoices first'));
    return out;
  }
  if (a.type == 'engine.payment.refund' || a.type == 'engine.refund.record') {
    final credit = a.type == 'engine.refund.record';
    final id = _int(p[credit ? 'creditNoteId' : 'paymentId']);
    if (id != null) out.add(HeldLine(credit ? 'Credit note' : 'Payment', '${credit ? 'Credit note' : 'Payment'} #$id'));
    final amount = money(p['amountMinor']);
    if (amount.isNotEmpty) out.add(HeldLine('Refund', amount));
    final date = _text(p['refundedOn']);
    if (date != null) out.add(HeldLine('Date', date));
    final method = _text(p['method']);
    if (method != null) out.add(HeldLine('Paid back by', method));
    final account = _int(p['bankAccountId']);
    if (account != null) out.add(HeldLine('Bank account', 'Account #$account'));
    return out;
  }
  if (a.type.startsWith('engine.job.')) {
    final party = _int(p['partyId']);
    if (party != null) out.add(HeldLine('Customer', names[party] ?? 'Customer #$party'));
    final job = _int(p['jobId']);
    if (job != null) out.add(HeldLine('Job', 'Job #$job'));
    final what = _text(p['description']);
    if (what != null) out.add(HeldLine('Work', what));
    final site = _text(p['siteAddress']);
    if (site != null) out.add(HeldLine('Site', site));
    if (a.type == 'engine.job.schedule') {
      out.add(HeldLine('On', _text(p['scheduledOn']) ?? 'No date (off the calendar)'));
    } else {
      final date = _text(p['scheduledOn']);
      if (date != null) out.add(HeldLine('On', date));
    }
    if (a.type == 'engine.job.assign' && p['assigneeId'] == null) {
      out.add(const HeldLine('Person', 'Nobody (taken off)'));
    } else {
      final who = _int(p['assigneeId']);
      if (who != null) out.add(HeldLine('Person', names[who] ?? 'Person #$who'));
    }
    final ref = _text(p['reference']);
    if (ref != null) out.add(HeldLine('Reference', ref));
    final note = _text(p['note']);
    if (note != null) out.add(HeldLine('Snag', note));
    final snag = _int(p['snagId']);
    if (snag != null) out.add(HeldLine('Snag', 'Snag #$snag'));
    final doc = _int(p['documentId']);
    if (doc != null) out.add(HeldLine('Document', 'Document #$doc'));
    final why = _text(p['reason']);
    if (why != null) out.add(HeldLine('Reason', why));
    return out;
  }
  // a quotation, or a draft invoice about to be issued: the customer, the date and each line as the engine holds them, and the totals the ENGINE stamped. Nothing is worked out here.
  if (a.type == 'engine.quotation.create' || a.type == 'engine.invoice.issue') {
    final isIssue = a.type == 'engine.invoice.issue';
    final draftPayload = draft == null ? null : _map(draft['payload']);
    final d = isIssue ? draftPayload : p;
    if (isIssue && d == null) {
      out.add(HeldLine('Draft invoice', '#${_int(p['draftId']) ?? ''}'));
      out.add(const HeldLine('Details', 'Could not be loaded. Open the draft invoice to check it before approving.'));
      return out;
    }
    final doc = d ?? p;
    final cur = _text(doc['currency']) ?? currency;
    String m(Object? v) { final n = _int(v); return n == null ? '' : randFromMinor(n, currency: cur); }
    final draftParty = draft == null ? null : draft['partyId'];
    final who = _int(isIssue ? draftParty : p['partyId']);
    if (who != null) out.add(HeldLine('Customer', names[who] ?? 'Customer #$who'));
    final date = _text(doc['issuedOn']);
    if (date != null) out.add(HeldLine('Date', date));
    final until = _text(p['validUntil']);
    if (until != null) out.add(HeldLine('Valid until', until));
    for (final l in _list(doc['lines'])) {
      final line = _map(l);
      if (line == null) continue;
      final what = _text(line['description']) ?? 'Line';
      final qty = _int(line['quantityMilli']);
      final price = m(line['unitPriceMinor']);
      final bp = _int(line['taxBp']);
      final parts = <String>[
        if (qty != null) '${qty % 1000 == 0 ? (qty ~/ 1000).toString() : (qty / 1000).toString()}${_text(line['unit']) == null ? '' : ' ${_text(line['unit'])}'} \u00d7 $price' else price,
        if (bp != null) (bp == 0 ? 'no VAT' : 'VAT ${bp % 100 == 0 ? (bp ~/ 100).toString() : (bp / 100).toString()}%'),
      ];
      out.add(HeldLine(what, parts.join(', ')));
    }
    final validation = draft == null ? null : _map(draft['validation']);
    final draftTotals = validation == null ? null : validation['totals'];
    final totals = _map(isIssue ? draftTotals : p['totals']);
    if (totals != null) {
      final net = m(totals['netMinor']);
      final tax = m(totals['taxMinor']);
      final gross = m(totals['grossMinor']);
      if (net.isNotEmpty) out.add(HeldLine('Before tax', net));
      if (tax.isNotEmpty) out.add(HeldLine('Tax', tax));
      if (gross.isNotEmpty) out.add(HeldLine('Total', gross));
    }
    return out;
  }
  // any other held write: its plain fields, money formatted; nothing is invented, and what this cannot draw is said, never left out quietly
  var hidden = false;
  for (final e in p.entries) {
    final v = e.value;
    if (e.key == 'basedOn') continue;
    if (v is Map || v is List) {
      hidden = true;
      continue;
    }
    if (e.key.endsWith('Minor')) {
      final m = money(v);
      if (m.isNotEmpty) out.add(HeldLine(_titleCase(e.key.substring(0, e.key.length - 5)), m));
    } else if (v is String) {
      out.add(HeldLine(_titleCase(e.key), v.length > _maxText ? v.substring(0, _maxText) : v));
    } else if (v is bool) {
      out.add(HeldLine(_titleCase(e.key), _yesNo(v)));
    } else if (v is num) {
      out.add(HeldLine(_titleCase(e.key), v.toString()));
    }
  }
  if (hidden) out.add(const HeldLine('Not shown here', 'Part of this could not be shown. Check it before you approve.'));
  return out;
}

/// The outcome of confirming or declining a held action.
class AssistantOutcome {
  final bool ok;
  final String message;
  const AssistantOutcome({required this.ok, required this.message});
}

AssistantOutcome parseDecision(int status, Object? body, {required bool confirmed}) {
  final b = _map(body);
  if (b == null) return const AssistantOutcome(ok: false, message: 'The Office did not answer that clearly.');
  if (status == 200) {
    return AssistantOutcome(ok: true, message: confirmed ? 'Done: it is now recorded.' : 'Declined: nothing was recorded.');
  }
  return AssistantOutcome(ok: false, message: _text(b['message']) ?? _text(b['error']) ?? 'That was not possible.');
}

/// One stock item as the engine reports it. Quantities are in thousandths of the unit; the value is null when the person may not see money.
class AssistantStockRow {
  final int id;
  final String name;
  final String unit;
  final int quantityMilli;
  final int reservedMilli;
  final int availableMilli;
  final bool belowReorder;
  final int? valueMinor;
  const AssistantStockRow({required this.id, required this.name, required this.unit, required this.quantityMilli, required this.reservedMilli, required this.availableMilli, required this.belowReorder, required this.valueMinor});
}

/// A quantity in thousandths as a plain number: 12000 is "12", 2500 is "2.5".
String quantityFromMilli(int milli) {
  final whole = milli ~/ 1000;
  final frac = (milli.abs() % 1000).toString().padLeft(3, '0').replaceFirst(RegExp(r'0+$'), '');
  final sign = milli < 0 && whole == 0 ? '-' : '';
  return frac.isEmpty ? '$whole' : '$sign$whole.$frac';
}

/// The stock the engine listed, or null when the answer cannot be read. A row without its figures is left out; nothing is guessed.
List<AssistantStockRow>? parseStockList(int status, Object? body) {
  final b = _map(body);
  if (status != 200 || b == null || b['status'] != 'ok') return null;
  final r = _map(b['result']);
  if (r == null || r['stock'] is! List) return null;
  final rows = <AssistantStockRow>[];
  for (final item in _list(r['stock'])) {
    final m = _map(item);
    final id = m == null ? null : _int(m['itemId']);
    final q = m == null ? null : _int(m['quantityMilli']);
    if (m == null || id == null || q == null) continue;
    rows.add(AssistantStockRow(id: id, name: _text(m['name']) ?? 'Item', unit: _text(m['unit']) ?? '', quantityMilli: q, reservedMilli: _int(m['reservedMilli']) ?? 0, availableMilli: _int(m['availableMilli']) ?? q, belowReorder: m['belowReorder'] == true, valueMinor: _int(m['valueMinor'])));
  }
  return rows;
}

/// One supplier bill as the engine reports it, in the engine's own figures.
class AssistantBill {
  final int id;
  final String supplier;
  final String invoiceNumber;
  final String dueOn;
  final int grossMinor;
  final int outstandingMinor;
  final String status;
  const AssistantBill({required this.id, required this.supplier, required this.invoiceNumber, required this.dueOn, required this.grossMinor, required this.outstandingMinor, required this.status});
}

/// The bills the engine listed, or null when the answer cannot be read. A row without its figures is left out; nothing is guessed.
List<AssistantBill>? parseBillList(int status, Object? body) {
  final b = _map(body);
  if (status != 200 || b == null || b['status'] != 'ok') return null;
  final r = _map(b['result']);
  if (r == null || r['bills'] is! List) return null;
  final rows = <AssistantBill>[];
  for (final item in _list(r['bills'])) {
    final m = _map(item);
    final id = m == null ? null : _int(m['id']);
    final gross = m == null ? null : _int(m['grossMinor']);
    final owing = m == null ? null : _int(m['outstandingMinor']);
    if (m == null || id == null || gross == null || owing == null) continue;
    rows.add(AssistantBill(id: id, supplier: _text(m['supplierName']) ?? 'Supplier', invoiceNumber: _text(m['supplierInvoiceNumber']) ?? '', dueOn: _text(m['dueOn']) ?? '', grossMinor: gross, outstandingMinor: owing, status: _text(m['status']) ?? ''));
  }
  return rows;
}

/// One purchase order as the engine reports it, in the engine's own figures.
class AssistantOrder {
  final int id;
  final int? number;
  final String supplier;
  final String orderedOn;
  final String expectedOn;
  final int grossMinor;
  final String status;
  const AssistantOrder({required this.id, required this.number, required this.supplier, required this.orderedOn, required this.expectedOn, required this.grossMinor, required this.status});
}

/// The purchase orders the engine listed, or null when the answer cannot be read. A row without its figures is left out; nothing is guessed.
List<AssistantOrder>? parseOrderList(int status, Object? body) {
  final b = _map(body);
  if (status != 200 || b == null || b['status'] != 'ok') return null;
  final r = _map(b['result']);
  if (r == null || r['orders'] is! List) return null;
  final rows = <AssistantOrder>[];
  for (final item in _list(r['orders'])) {
    final m = _map(item);
    final id = m == null ? null : _int(m['id']);
    final gross = m == null ? null : _int(m['grossMinor']);
    if (m == null || id == null || gross == null) continue;
    rows.add(AssistantOrder(id: id, number: _int(m['number']), supplier: _text(m['supplierName']) ?? 'Supplier', orderedOn: _text(m['orderedOn']) ?? '', expectedOn: _text(m['expectedOn']) ?? '', grossMinor: gross, status: _text(m['status']) ?? ''));
  }
  return rows;
}

/// One quotation as the engine reports it, in the engine's own figures.
class AssistantQuote {
  final int id;
  final int? number;
  final String customer;
  final String issuedOn;
  final String validUntil;
  final int grossMinor;
  final String status;   final bool saidYes; final String? next, workOn, workTo;   // said on the page behind their link, and nobody approved it yet; what an accepted one still needs
  const AssistantQuote({required this.id, required this.number, required this.customer, required this.issuedOn, required this.validUntil, required this.grossMinor, required this.status, this.next, this.workOn, this.workTo, this.saidYes = false});
}

/// The quotations the engine listed, or null when the answer cannot be read. A row without its figures is left out; nothing is guessed.
List<AssistantQuote>? parseQuoteList(int status, Object? body) {
  final b = _map(body);
  if (status != 200 || b == null || b['status'] != 'ok') return null;
  final r = _map(b['result']);
  if (r == null || r['quotations'] is! List) return null;
  final rows = <AssistantQuote>[];
  for (final item in _list(r['quotations'])) {
    final m = _map(item);
    final id = m == null ? null : _int(m['id']);
    final gross = m == null ? null : _int(m['grossMinor']);
    if (m == null || id == null || gross == null) continue;
    rows.add(AssistantQuote(next: _text(m['next']), workOn: _text(_map(m['working'])?['from']), workTo: _text(_map(m['working'])?['to']), id: id, number: _int(m['number']), customer: _text(m['partyName']) ?? 'Customer', issuedOn: _text(m['issuedOn']) ?? '', validUntil: _text(m['validUntil']) ?? '', grossMinor: gross, status: _text(m['status']) ?? '', saidYes: m['saidYes'] == true));
  }
  return rows;
}

/// One line of the stock a job took (an issue) or has held for it, as the engine reads it: [tied] is "job" when the stock was tied to the job's record and "name" when only the job's name was typed on it.
class JobStockLine {
  final int id;
  final int itemId;
  final String name;
  final String unit;
  final int quantityMilli;
  final int remainingMilli;
  final int? valueMinor;
  final String occurredOn;
  final String tied;
  const JobStockLine({required this.id, required this.itemId, required this.name, required this.unit, required this.quantityMilli, this.remainingMilli = 0, this.valueMinor, this.occurredOn = '', this.tied = 'job'});
}

/// One entry of time worked on a job. The rate and cost are null for a member who may not see them.
class JobTimeLine {
  final int id;
  final String workedOn;
  final int minutes;
  final int? rateMinor;
  final int? costMinor;
  final String note;
  const JobTimeLine({required this.id, required this.workedOn, required this.minutes, this.rateMinor, this.costMinor, this.note = ''});
}

class JobDocument {
  final int id;
  final String kind;
  final int? number;
  const JobDocument(this.id, this.kind, this.number);
}

/// One job as the engine lists it (GET /engine/jobs). `overdue` is the engine's own word (an open job dated before today); the app never works it out.
class JobEntry {
  final int id;
  final int partyId;
  final String customer;
  final String description;
  final String site; final Place? place;   // its own address; where it is, with the customer's when it has none
  final String reference;
  final String scheduledOn; final String endsOn; final bool weekends;   // its first day, and its last one when it takes more than a day
  final String assignee;
  final bool overdue; final bool workDone;   // somebody said that the work is done, with a snag that may still be open
  final int linked;
  final int quotedMinor;
  final int invoicedMinor;
  final int paidMinor;
  final int spentMinor;
  final int leftOverMinor;
  final int openSnags;
  final List<String> snagNotes;
  final List<JobSnag> openSnagList; final List<FixedSnag> fixedSnags; final List<JobOrder> orders;
  final String status;
  final List<JobDocument> documents;
  final List<JobStockLine> stockIssued;
  final List<JobStockLine> stockHeld;
  final int? stockCostMinor;
  final List<JobTimeLine> time;
  final int labourMinutes;
  final int? labourCostMinor; final List<JobPhoto> photos;
  const JobEntry({this.photos = const <JobPhoto>[], this.fixedSnags = const <FixedSnag>[], this.orders = const <JobOrder>[], required this.id, required this.partyId, required this.customer, required this.description, required this.site, required this.reference, required this.scheduledOn, required this.assignee, required this.overdue, this.workDone = false, this.place, this.endsOn = '', this.weekends = false, this.linked = 0, this.quotedMinor = 0, this.invoicedMinor = 0, this.paidMinor = 0, this.spentMinor = 0, this.leftOverMinor = 0, this.openSnags = 0, this.snagNotes = const <String>[], this.openSnagList = const <JobSnag>[], this.status = 'open', this.documents = const <JobDocument>[], this.stockIssued = const <JobStockLine>[], this.stockHeld = const <JobStockLine>[], this.stockCostMinor, this.time = const <JobTimeLine>[], this.labourMinutes = 0, this.labourCostMinor});
}

/// The jobs the engine listed, or null when the answer cannot be read. A row without a number or a description is left out; nothing is guessed.
List<JobEntry>? parseJobList(int status, Object? body) {
  final b = _map(body);
  if (status != 200 || b == null || b['status'] != 'ok') return null;
  final r = _map(b['result']);
  if (r == null || r['jobs'] is! List) return null;
  final rows = <JobEntry>[];
  for (final item in _list(r['jobs'])) {
    final m = _map(item);
    final id = m == null ? null : _int(m['id']);
    final what = m == null ? null : _text(m['description']);
    if (m == null || id == null || what == null) continue;
    final money = _map(m['money']);
    rows.add(JobEntry(photos: JobPhoto.read(m['photos']), fixedSnags: parseFixed(m['snags']), orders: parseJobOrders(m['orders']), id: id, partyId: _int(m['partyId']) ?? 0, customer: _text(m['partyName']) ?? 'Customer', description: what, site: _text(m['siteAddress']) ?? '', place: Place.read(m['place']), reference: _text(m['reference']) ?? '', scheduledOn: _text(m['scheduledOn']) ?? '', endsOn: _text(m['endsOn']) ?? '', weekends: m['weekends'] == true, assignee: _text(m['assigneeName']) ?? '', overdue: m['overdue'] == true, workDone: m['markedDone'] == true, linked: _int(money?['linked']) ?? 0, quotedMinor: _int(money?['quotedMinor']) ?? 0, invoicedMinor: _int(money?['invoicedMinor']) ?? 0, paidMinor: _int(money?['paidMinor']) ?? 0, spentMinor: _int(money?['spentMinor']) ?? 0, leftOverMinor: _int(money?['leftOverMinor']) ?? 0, openSnags: _int(m['openSnags']) ?? 0, snagNotes: [for (final s in _list(m['snags'])) if (_map(s) != null && _map(s)!['open'] == true && _text(_map(s)!['note']) != null) _text(_map(s)!['note'])!], openSnagList: parseSnags(m['snags']), status: _text(m['status']) ?? 'open', time: _jobTime(_map(m['labour'])), labourMinutes: _int(_map(m['labour'])?['minutes']) ?? 0, labourCostMinor: _int(_map(m['labour'])?['costMinor']), stockIssued: _jobStock(_map(m['stock']), 'issued'), stockHeld: _jobStock(_map(m['stock']), 'held'), stockCostMinor: _int(_map(m['stock'])?['costMinor']), documents: [for (final d in _list(m['documents'])) if (_map(d) != null && _int(_map(d)!['id']) != null && _text(_map(d)!['kind']) != null) JobDocument(_int(_map(d)!['id'])!, _text(_map(d)!['kind'])!, _int(_map(d)!['number']))]));
  }
  return rows;
}

class InvoiceEntry {
  final int id;
  final int? number;
  final String customer;
  final String issuedOn;
  final int grossMinor;
  final int outstandingMinor;

  /// The due date the invoice was issued with ('' when none was recorded) and the engine's own word for whether it is overdue; the app never works either out.
  final String dueOn;
  final bool overdue;
  const InvoiceEntry({required this.id, required this.number, required this.customer, required this.issuedOn, required this.grossMinor, required this.outstandingMinor, this.dueOn = '', this.overdue = false});
}

class InvoiceList {
  final List<InvoiceEntry> rows;
  final int owingMinor;
  final bool truncated;
  const InvoiceList(this.rows, this.owingMinor, this.truncated);
}

/// The invoices the engine listed, or null when the answer cannot be read. A row without its figures is left out; the total owing is the engine's.
InvoiceList? parseInvoiceList(int status, Object? body) {
  final b = _map(body);
  if (status != 200 || b == null || b['status'] != 'ok') return null;
  final r = _map(b['result']);
  if (r == null || r['invoices'] is! List) return null;
  final rows = <InvoiceEntry>[];
  for (final item in _list(r['invoices'])) {
    final m = _map(item);
    final id = m == null ? null : _int(m['id']);
    final gross = m == null ? null : _int(m['grossMinor']);
    final out = m == null ? null : _int(m['outstandingMinor']);
    if (m == null || id == null || gross == null || out == null) continue;
    rows.add(InvoiceEntry(id: id, number: _int(m['number']), customer: _text(m['partyName']) ?? 'Customer', issuedOn: _text(m['issuedOn']) ?? '', grossMinor: gross, outstandingMinor: out, dueOn: _text(m['dueOn']) ?? '', overdue: m['overdue'] == true));
  }
  final owing = _int(r['owingMinor']);
  if (owing == null) return null;
  return InvoiceList(rows, owing, r['truncated'] == true);
}

/// One customer or supplier as the engine reports it.
class PartyEntry {
  final int id;
  final String name;
  final List<String> roles;
  final String email;
  final String phone;
  final String address, contactPerson; final String? mapPin;   // the person to ask for at a business
  final String vatNumber;

  /// The customer's default payment term in whole days, as the engine holds it ('' when none).
  final String paymentTermsDays;

  /// A worker's own hourly cost in whole cents ('' when none is on file, or when the viewer may not see costs).
  final String hourlyRateMinor;
  const PartyEntry({required this.id, required this.name, required this.roles, required this.email, required this.phone, this.address = '', this.mapPin, this.contactPerson = '', this.vatNumber = '', this.paymentTermsDays = '', this.hourlyRateMinor = ''});

  bool get isCustomer => roles.contains('customer');
  bool get isWorker => roles.contains('worker');
}

List<JobTimeLine> _jobTime(Map<String, Object?>? labour) {
  final out = <JobTimeLine>[];
  if (labour == null) return out;
  for (final x in _list(labour['entries'])) {
    final m = _map(x);
    final id = m == null ? null : _int(m['id']);
    final minutes = m == null ? null : _int(m['minutes']);
    if (m == null || id == null || minutes == null) continue;
    out.add(JobTimeLine(id: id, workedOn: _text(m['workedOn']) ?? '', minutes: minutes, rateMinor: _int(m['rateMinor']), costMinor: _int(m['costMinor']), note: _text(m['note']) ?? ''));
  }
  return out;
}

List<JobStockLine> _jobStock(Map<String, Object?>? stock, String which) {
  final out = <JobStockLine>[];
  if (stock == null) return out;
  for (final x in _list(stock[which])) {
    final m = _map(x);
    if (m == null) continue;
    final item = _int(m['itemId']);
    final qty = _int(m['quantityMilli']);
    if (item == null || qty == null) continue;
    out.add(JobStockLine(
      id: _int(m[which == 'issued' ? 'moveId' : 'reservationId']) ?? 0,
      itemId: item,
      name: _text(m['name']) ?? 'Item',
      unit: _text(m['unit']) ?? '',
      quantityMilli: qty,
      remainingMilli: _int(m['remainingMilli']) ?? 0,
      valueMinor: _int(m['valueMinor']),
      occurredOn: _text(m['occurredOn']) ?? '',
      tied: _text(m['tied']) ?? 'job',
    ));
  }
  return out;
}

/// The parties the engine listed, or null when the answer cannot be read. A row without an id or a name is left out; nothing is guessed.
List<PartyEntry>? parsePartyList(int status, Object? body) {
  final b = _map(body);
  if (status != 200 || b == null || b['status'] != 'ok') return null;
  final r = _map(b['result']);
  if (r == null || r['parties'] is! List) return null;
  final rows = <PartyEntry>[];
  for (final item in _list(r['parties'])) {
    final m = _map(item);
    final id = m == null ? null : _int(m['id']);
    final name = m == null ? null : _text(m['name']);
    if (m == null || id == null || name == null) continue;
    final contact = _map(m['contact']);
    rows.add(PartyEntry(id: id, name: name, roles: <String>[for (final x in _list(m['roles'])) if (_text(x) != null) _text(x)!], email: contact == null ? '' : (_text(contact['email']) ?? ''), phone: contact == null ? '' : (_text(contact['phone']) ?? ''), address: contact == null ? '' : (_text(contact['address']) ?? ''), mapPin: contact == null ? null : _text(contact['mapPin']), contactPerson: contact == null ? '' : (_text(contact['contactPerson']) ?? ''), vatNumber: contact == null ? '' : (_text(contact['vatNumber']) ?? ''), paymentTermsDays: contact == null ? '' : (_text(contact['paymentTermsDays']) ?? ''), hourlyRateMinor: contact == null ? '' : (_text(contact['hourlyRateMinor']) ?? '')));
  }
  return rows;
}

/// One account line on a report: a name and an amount in the engine's own minor units.
class BookLine {
  final String name;
  final int amountMinor;
  const BookLine(this.name, this.amountMinor);
}

class BookProfit {
  final String from;
  final String to;
  final List<BookLine> income;
  final List<BookLine> costOfSales;
  final List<BookLine> expenses;
  final int incomeMinor;
  final int grossProfitMinor;
  final int profitMinor;
  const BookProfit({required this.from, required this.to, required this.income, required this.costOfSales, required this.expenses, required this.incomeMinor, required this.grossProfitMinor, required this.profitMinor});
}

class BookBalance {
  final String asOf;
  final List<BookLine> assets;
  final List<BookLine> liabilities;
  final List<BookLine> equity;
  final int earningsMinor;
  final int assetsMinor;
  final bool balanced;
  const BookBalance({required this.asOf, required this.assets, required this.liabilities, required this.equity, required this.earningsMinor, required this.assetsMinor, required this.balanced});
}

class BookCheck {
  final String label;
  final int differenceMinor;
  const BookCheck(this.label, this.differenceMinor);
}

class BookReconciliation {
  final List<BookCheck> checks;
  final bool agrees;
  const BookReconciliation(this.checks, this.agrees);
}

List<BookLine> _bookLines(Object? v) {
  final out = <BookLine>[];
  for (final item in _list(v)) {
    final m = _map(item);
    final amount = m == null ? null : _int(m['amountMinor']);
    if (m == null || amount == null) continue;
    out.add(BookLine(_text(m['name']) ?? 'Account', amount));
  }
  return out;
}

Map<String, Object?>? _bookResult(int status, Object? body) {
  final b = _map(body);
  if (status != 200 || b == null || b['status'] != 'ok') return null;
  return _map(b['result']);
}

BookProfit? parseProfit(int status, Object? body) {
  final r = _bookResult(status, body);
  final t = r == null ? null : _map(r['totals']);
  if (r == null || t == null) return null;
  final income = _int(t['incomeMinor']), gross = _int(t['grossProfitMinor']), profit = _int(t['profitMinor']);
  if (income == null || gross == null || profit == null) return null;
  return BookProfit(from: _text(r['from']) ?? '', to: _text(r['to']) ?? '', income: _bookLines(r['income']), costOfSales: _bookLines(r['costOfSales']), expenses: _bookLines(r['expenses']), incomeMinor: income, grossProfitMinor: gross, profitMinor: profit);
}

BookBalance? parseBalance(int status, Object? body) {
  final r = _bookResult(status, body);
  final t = r == null ? null : _map(r['totals']);
  if (r == null || t == null) return null;
  final assets = _int(t['assetsMinor']), earnings = _int(r['earningsMinor']);
  if (assets == null || earnings == null) return null;
  return BookBalance(asOf: _text(r['asOf']) ?? '', assets: _bookLines(r['assets']), liabilities: _bookLines(r['liabilities']), equity: _bookLines(r['equity']), earningsMinor: earnings, assetsMinor: assets, balanced: r['balanced'] == true);
}

BookReconciliation? parseReconciliation(int status, Object? body) {
  final r = _bookResult(status, body);
  if (r == null || r['lines'] is! List) return null;
  final checks = <BookCheck>[];
  for (final item in _list(r['lines'])) {
    final m = _map(item);
    final d = m == null ? null : _int(m['differenceMinor']);
    if (m == null || d == null) continue;
    checks.add(BookCheck(_text(m['label']) ?? 'Check', d));
  }
  return BookReconciliation(checks, r['agrees'] == true);
}

/// An open item on the bank reconciliation: a date, what it is and the amount in minor units.
class BankItem {
  final String date;
  final String what;
  final int amountMinor;
  const BankItem(this.date, this.what, this.amountMinor);
}

class BankRec {
  final String periodTo;
  final int ledgerMinor;
  final int statementMinor;
  final int unexplainedMinor;
  final bool reconciled;
  final List<BankItem> notOnStatement;
  final List<BankItem> notInBooks;
  const BankRec({required this.periodTo, required this.ledgerMinor, required this.statementMinor, required this.unexplainedMinor, required this.reconciled, required this.notOnStatement, required this.notInBooks});
}

/// True when the engine answered and says there is no bank statement yet (statement: null).
bool bankRecHasNoStatement(int status, Object? body) {
  final r = _bookResult(status, body);
  return r != null && r.containsKey('statement') && r['statement'] == null;
}

BankRec? parseBankRec(int status, Object? body) {
  final r = _bookResult(status, body);
  final st = r == null ? null : _map(r['statement']);
  if (r == null || st == null) return null;
  final ledger = _int(r['ledgerMinor']), statement = _int(r['statementMinor']), unexplained = _int(r['unexplainedMinor']);
  if (ledger == null || statement == null || unexplained == null) return null;
  List<BankItem> items(Object? v, String textKey) {
    final out = <BankItem>[];
    for (final item in _list(v)) {
      final m = _map(item);
      final a = m == null ? null : _int(m['amountMinor']);
      if (m == null || a == null) continue;
      out.add(BankItem(_text(m['date']) ?? '', _text(m[textKey]) ?? _text(m['memo']) ?? 'Entry', a));
    }
    return out;
  }
  return BankRec(periodTo: _text(st['periodTo']) ?? '', ledgerMinor: ledger, statementMinor: statement, unexplainedMinor: unexplained, reconciled: r['reconciled'] == true, notOnStatement: items(r['outstandingEntries'], 'party'), notInBooks: items(r['unmatchedLines'], 'description'));
}

class CashFlow {
  final String from;
  final String to;
  final int openingMinor;
  final List<BookLine> inflows;
  final List<BookLine> outflows;
  final int netMinor;
  final int closingMinor;
  const CashFlow({required this.from, required this.to, required this.openingMinor, required this.inflows, required this.outflows, required this.netMinor, required this.closingMinor});
}

CashFlow? parseCashFlow(int status, Object? body) {
  final r = _bookResult(status, body);
  if (r == null) return null;
  final opening = _int(r['openingMinor']), net = _int(r['netMinor']), closing = _int(r['closingMinor']);
  if (opening == null || net == null || closing == null) return null;
  return CashFlow(from: _text(r['from']) ?? '', to: _text(r['to']) ?? '', openingMinor: opening, inflows: _bookLines(r['inflows']), outflows: _bookLines(r['outflows']), netMinor: net, closingMinor: closing);
}

class ClosedYearEntry {
  final String end;
  final int profitMinor;
  const ClosedYearEntry(this.end, this.profitMinor);
}

class BookYears {
  final String monthName;
  final String currentFrom;
  final String currentTo;
  final List<ClosedYearEntry> closed;
  final String? nextEnd;
  final bool nextEnded;
  const BookYears({required this.monthName, required this.currentFrom, required this.currentTo, required this.closed, required this.nextEnd, required this.nextEnded});
}

BookYears? parseYears(int status, Object? body) {
  final r = _bookResult(status, body);
  final cur = r == null ? null : _map(r['current']);
  if (r == null || cur == null) return null;
  final from = _text(cur['start']), to = _text(cur['end']);
  if (from == null || to == null) return null;
  final closed = <ClosedYearEntry>[];
  for (final item in _list(r['closed'])) {
    final m = _map(item);
    final p = m == null ? null : _int(m['profitMinor']);
    final e = m == null ? null : _text(m['end']);
    if (m == null || p == null || e == null) continue;
    closed.add(ClosedYearEntry(e, p));
  }
  final next = _map(r['nextToClose']);
  return BookYears(monthName: _text(r['yearEndMonthName']) ?? '', currentFrom: from, currentTo: to, closed: closed, nextEnd: next == null ? null : _text(next['end']), nextEnded: next != null && next['ended'] == true);
}

/// A payment received that is not all used up (an overpayment), as GET /engine/credits lists it: how much of it can still be refunded or put against an invoice.
class OverpaymentEntry {
  final int id;
  final String partyName;
  final String currency;
  final String receivedOn;
  final int availableMinor;
  const OverpaymentEntry({required this.id, required this.partyName, required this.currency, required this.receivedOn, required this.availableMinor});
}

/// The overpayments the engine listed, or null when the answer cannot be read. An entry without its figures is left out; nothing is guessed.
List<OverpaymentEntry>? parseOverpayments(int status, Object? body) {
  final r = _bookResult(status, body);
  if (r == null || r['payments'] is! List) return null;
  final out = <OverpaymentEntry>[];
  for (final item in _list(r['payments'])) {
    final m = _map(item);
    final id = m == null ? null : _int(m['id']);
    final available = m == null ? null : _int(m['availableMinor']);
    final on = m == null ? null : _text(m['receivedOn']);
    final currency = m == null ? null : _text(m['currency']);
    if (m == null || id == null || available == null || available < 1 || on == null || currency == null) continue;
    out.add(OverpaymentEntry(id: id, partyName: _text(m['partyName']) ?? 'Customer', currency: currency, receivedOn: on, availableMinor: available));
  }
  return out;
}

class BankAccountEntry {
  final int id;
  final String name;
  final bool isDefault;
  final int balanceMinor;
  const BankAccountEntry({required this.id, required this.name, required this.isDefault, required this.balanceMinor});
}

/// The bank accounts the engine listed (the default first), or null when the answer cannot be read. A row without its figures is left out; the balances are the engine's.
List<BankAccountEntry>? parseBankAccounts(int status, Object? body) {
  final r = _bookResult(status, body);
  if (r == null || r['accounts'] is! List) return null;
  final out = <BankAccountEntry>[];
  for (final item in _list(r['accounts'])) {
    final m = _map(item);
    final id = m == null ? null : _int(m['id']);
    final bal = m == null ? null : _int(m['balanceMinor']);
    final name = m == null ? null : _text(m['name']);
    if (m == null || id == null || bal == null || name == null) continue;
    out.add(BankAccountEntry(id: id, name: name, isDefault: m['isDefault'] == true, balanceMinor: bal));
  }
  return out;
}

/// One thing the engine says needs attention (GET /engine/attention). The words and the order are the engine's; the app only shows them. An item without a kind or a title is left out.
class AttentionEntry {
  final String kind, title, detail;   final int? amountMinor, refId, jobId;   // jobId: the job a next step on a quote is about
  final String? refKind;   // the record it is about (a document or a job)
  final ReminderOffer? offer;   // a reminder the engine offers: only an offer until tapped (data/reminder_offer.dart)
  const AttentionEntry({required this.kind, required this.title, required this.detail, this.amountMinor, this.offer, this.refKind, this.refId, this.jobId});
}

/// The attention list, or null when the answer cannot be read. `truncated` says the engine held back some items.
({List<AttentionEntry> items, bool truncated, int count})? parseAttention(int status, Object? body) {
  final b = _map(body);
  if (status != 200 || b == null || b['status'] != 'ok') return null;
  final r = _map(b['result']);
  if (r == null || r['items'] is! List) return null;
  final rows = <AttentionEntry>[];
  for (final item in _list(r['items'])) {
    final m = _map(item);
    final kind = m == null ? null : _text(m['kind']);
    final title = m == null ? null : _text(m['title']);
    if (m == null || kind == null || title == null) continue;
    rows.add(AttentionEntry(kind: kind, title: plain(title), detail: plain(_text(m['detail']) ?? ''), amountMinor: _int(m['amountMinor']), offer: parseReminderOffer(m['suggestion']), refKind: _text(_map(m['ref'])?['kind']), refId: _int(_map(m['ref'])?['id']), jobId: _int(m['jobId'])));
  }
  // the engine's own count (it may be more than the rows it sent); never less than the rows
  final said = _int(r['count']);
  return (items: rows, truncated: r['truncated'] == true, count: said != null && said >= rows.length ? said : rows.length);
}
