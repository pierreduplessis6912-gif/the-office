// The assistant model (lib/engine/assistant_model.dart). What this pins: the readers understand the engine's REAL answers (the assistant-* files in test/fixtures/slice, which tools/slice-mokoena.test.js keeps equal to what the engine
// answers); a read is an answer, a write is HELD with exactly what the approver would approve (the totals are the engine's, never worked out here); anything unusable is reported as such and nothing throws; lists and text are bounded.
import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:the_office/engine/assistant_model.dart';

Map<String, Object?> _fx(String name) => jsonDecode(File('test/fixtures/slice/$name.json').readAsStringSync()) as Map<String, Object?>;
AssistantTurn _turn(String name) => parseInterpret(_fx(name)['status'] as int, _fx(name)['body']);
// These pin the app's OWN wording, used when the engine sends no card, so the card is left off (held_card_test.dart pins the card).
HeldAction _held(String name, int id) {
  final h = parseHeld(_fx(name)['status'] as int, _fx(name)['body'], id)!;
  return HeldAction(id: h.id, type: h.type, payload: h.payload, transcript: h.transcript);
}

String _value(List<HeldLine> lines, String label) => lines.firstWhere((l) => l.label == label, orElse: () => const HeldLine('', 'MISSING')).value;

void main() {
  group('reads are answers', () {
    test('finding a party', () {
      final t = _turn('assistant-parties');
      expect(t.kind, AssistantKind.parties);
      expect(t.capability, 'parties.find');
      expect(t.parties.length, 1);
      expect(t.parties.first.name, 'Patel Builders');
      expect(t.parties.first.roles, 'customer');
    });

    test('the VAT summary carries the engine\'s own figures', () {
      final raw = ((_fx('assistant-vat')['body'] as Map)['result']) as Map;
      final t = _turn('assistant-vat');
      expect(t.kind, AssistantKind.vat);
      expect(t.vat!.from, '2026-10-01');
      expect(t.vat!.to, '2026-10-31');
      expect(t.vat!.field1Minor, raw['field1Minor']);
      expect(t.vat!.field4Minor, raw['field4Minor']);
      expect(t.vat!.inputTaxMinor, raw['inputTaxMinor']);
      expect(t.vat!.netVatMinor, raw['netVatMinor']);
      expect(t.vat!.notes.isNotEmpty, isTrue);
    });

    test('expenses', () {
      final t = _turn('assistant-expenses');
      expect(t.kind, AssistantKind.expenses);
      expect(t.capability, 'expenses.find');
    });
  });

  group('writes are held', () {
    test('an expense is held with its action number', () {
      final t = _turn('assistant-held-expense');
      expect(t.kind, AssistantKind.held);
      expect(t.capability, 'expense.record');
      expect(t.actionId, 2);
    });

    test('a party is held', () {
      final t = _turn('assistant-held-party');
      expect(t.kind, AssistantKind.held);
      expect(t.actionId, 1);
    });

    test('what the approver would approve for an expense: the engine\'s totals, formatted, with the supplier named from a record read', () {
      final h = _held('assistant-pending-expense', 2);
      expect(h.type, 'engine.expense.record');
      expect(heldTitle(h.type), 'Record an expense');
      final lines = heldLines(h, names: const <int, String>{3: 'Timber Supplies'});
      expect(_value(lines, 'Supplier'), 'Timber Supplies');
      expect(_value(lines, 'Category'), 'materials');
      expect(_value(lines, 'Paid by'), 'eft');
      expect(_value(lines, 'Amount paid'), 'R230.00');
      expect(_value(lines, 'Before tax'), 'R200.00');
      expect(_value(lines, 'Tax'), 'R30.00');
      expect(_value(lines, 'Total'), 'R230.00');
      expect(_value(lines, 'Tax invoice held'), 'Yes');
    });

    test('a quotation made from a sentence shows the approver the customer, the line and the totals the engine stamped', () {
      const h = HeldAction(id: 7, type: 'engine.quotation.create', transcript: 'Quote Naidoo R10,000 plus VAT for the lounge floor', payload: <String, Object?>{
        'partyId': 4, 'issuedOn': '2026-12-01', 'currency': 'ZAR',
        'lines': <Object?>[<String, Object?>{'description': 'Lounge floor', 'quantityMilli': 1000, 'unit': null, 'unitPriceMinor': 1000000, 'taxBp': 1500}],
        'totals': <String, Object?>{'netMinor': 1000000, 'taxMinor': 150000, 'grossMinor': 1150000},
      });
      expect(heldTitle(h.type), 'Make a quotation');
      final lines = heldLines(h, names: const <int, String>{4: 'Naidoo Interiors'});
      expect(_value(lines, 'Customer'), 'Naidoo Interiors');
      expect(_value(lines, 'Date'), '2026-12-01');
      expect(_value(lines, 'Lounge floor'), '1 \u00d7 R10,000.00, VAT 15%');
      expect(_value(lines, 'Before tax'), 'R10,000.00');
      expect(_value(lines, 'Tax'), 'R1,500.00');
      expect(_value(lines, 'Total'), 'R11,500.00');
    });

    test('issuing an invoice shows what the draft holds (read from the engine), not just its number', () {
      const h = HeldAction(id: 8, type: 'engine.invoice.issue', transcript: "Issue Naidoo's invoice", payload: <String, Object?>{'draftId': 3, 'expectedVersion': 2});
      final draft = <String, Object?>{
        'id': 3, 'partyId': 4, 'version': 2,
        'payload': <String, Object?>{'currency': 'ZAR', 'issuedOn': '2026-10-01', 'lines': <Object?>[<String, Object?>{'description': 'Floor', 'quantityMilli': 2500, 'unit': 'm2', 'unitPriceMinor': 100000, 'taxBp': 0}]},
        'validation': <String, Object?>{'ok': true, 'totals': <String, Object?>{'netMinor': 250000, 'taxMinor': 0, 'grossMinor': 250000}},
      };
      final lines = heldLines(h, names: const <int, String>{4: 'Naidoo Interiors'}, draft: draft);
      expect(heldTitle(h.type), 'Issue an invoice');
      expect(_value(lines, 'Customer'), 'Naidoo Interiors');
      expect(_value(lines, 'Floor'), '2.5 m2 \u00d7 R1,000.00, no VAT');
      expect(_value(lines, 'Total'), 'R2,500.00');
    });

    test('if the draft cannot be read, the approver is told so and nothing is invented', () {
      const h = HeldAction(id: 8, type: 'engine.invoice.issue', transcript: 'x', payload: <String, Object?>{'draftId': 3, 'expectedVersion': 2});
      final lines = heldLines(h);
      expect(_value(lines, 'Draft invoice'), '#3');
      expect(_value(lines, 'Details'), contains('Could not be loaded'));
      expect(lines.any((l) => l.label == 'Total'), isFalse);
    });

    test('a draft invoice made from a sentence is shown in the engine\'s own words', () {
      final t = parseInterpret(200, <String, Object?>{
        'status': 'ok',
        'understood': <String, Object?>{'capability': 'invoice.draft', 'interpreter': 'model'},
        'result': <String, Object?>{'draftId': 5, 'message': 'Draft invoice #5 for Mokoena: R11,500.00 in total. Nothing is issued yet.'},
      });
      expect(t.kind, AssistantKind.captured);
      expect(t.message, contains('R11,500.00'));
    });

    test('what the business remembers is listed in the engine\'s own words, newest first, with dates', () {
      final t = parseInterpret(200, <String, Object?>{
        'status': 'ok',
        'understood': <String, Object?>{'capability': 'memory.recall', 'interpreter': 'model'},
        'result': <String, Object?>{'memories': <Object?>[
          <String, Object?>{'text': 'Naidoo wants the gate in matt black', 'at': '2026-12-01T17:48:00.282Z'},
          <String, Object?>{'text': 'Quote the lounge floor in oak', 'at': '2026-11-30T09:00:00.000Z'},
        ]},
      });
      expect(t.kind, AssistantKind.captured);
      expect(t.message, '\u2022 Naidoo wants the gate in matt black (2026-12-01)\n\u2022 Quote the lounge floor in oak (2026-11-30)');
    });

    test('nothing remembered is said plainly', () {
      final t = parseInterpret(200, <String, Object?>{'status': 'ok', 'understood': <String, Object?>{'capability': 'memory.recall', 'interpreter': 'model'}, 'result': <String, Object?>{'memories': <Object?>[]}});
      expect(t.message, 'Nothing is remembered about that.');
    });

    test('without a name the supplier is shown by number, never invented', () {
      final lines = heldLines(_held('assistant-pending-expense', 2));
      expect(_value(lines, 'Supplier'), 'Supplier #3');
    });

    test('what the approver would approve for a new party', () {
      final h = _held('assistant-pending-party', 1);
      expect(heldTitle(h.type), 'Add a customer or supplier');
      final lines = heldLines(h);
      expect(_value(lines, 'Name'), 'Dlamini Timber');
      expect(_value(lines, 'Role'), 'supplier');
      expect(_value(lines, 'Kind'), 'organisation');
    });

    test('any other held write shows its plain fields, money formatted, nothing invented', () {
      const h = HeldAction(id: 9, type: 'engine.credit_note.void', payload: <String, Object?>{'creditNoteId': 3, 'reason': 'wrong customer', 'amountMinor': 5000, 'lines': <Object?>[1], 'basedOn': <String, Object?>{'creditVersion': 4}}, transcript: '');
      expect(heldTitle(h.type), 'credit note void');
      final lines = heldLines(h);
      expect(_value(lines, 'Reason'), 'wrong customer');
      expect(_value(lines, 'Amount'), 'R50.00');
      expect(_value(lines, 'Credit note id'), '3');
      expect(lines.any((l) => l.label.toLowerCase().contains('based')), isFalse);
    });

    test('reading the pending list for the wrong number, or a damaged payload, finds nothing', () {
      expect(parseHeld(200, _fx('assistant-pending-expense')['body'], 99), isNull);
      expect(parseHeld(200, <String, Object?>{'pending': <Object?>[<String, Object?>{'id': 2, 'type': 'engine.expense.record', 'payload': '{not json'}]}, 2), isNull);
      expect(parseHeld(500, null, 2), isNull);
    });
  });

  group('honest refusals', () {
    test('not understood', () {
      final t = _turn('assistant-not-understood');
      expect(t.kind, AssistantKind.notUnderstood);
      expect(t.message, contains('did not understand'));
    });

    test('a supplier who does not exist is refused with the engine\'s own words', () {
      final t = _turn('assistant-refused');
      expect(t.kind, AssistantKind.refused);
      expect(t.message, contains('Nobody Ltd'));
    });

    test('a restricted member is refused', () {
      final t = _turn('assistant-refused-installer');
      expect(t.kind, AssistantKind.refused);
      expect(t.message, isNotNull);
    });
  });

  group('defensive reading', () {
    test('anything unusable is reported as such and nothing throws', () {
      expect(parseInterpret(200, null).kind, AssistantKind.unusable);
      expect(parseInterpret(200, 'text').kind, AssistantKind.unusable);
      expect(parseInterpret(200, <String, Object?>{'status': 'ok'}).kind, AssistantKind.unusable);
      expect(parseInterpret(200, <String, Object?>{'status': 'held'}).kind, AssistantKind.unusable);
      expect(parseInterpret(200, <String, Object?>{'status': 'ok', 'understood': <String, Object?>{'capability': 'vat.summary'}, 'result': <String, Object?>{'field1Minor': 'a lot'}}).kind, AssistantKind.unusable);
      expect(parseInterpret(500, null).kind, AssistantKind.unusable);
    });

    test('a list is kept whole (2026-12-30: rows after the fiftieth were dropped without a word), and long text is bounded', () {
      final many = <Object?>[for (var i = 1; i <= 200; i++) <String, Object?>{'id': i, 'name': 'Customer $i', 'roles': <Object?>['customer']}];
      final t = parseInterpret(200, <String, Object?>{'status': 'ok', 'understood': <String, Object?>{'capability': 'parties.find'}, 'result': <String, Object?>{'parties': many}});
      expect(t.parties.length, 200);
      final long = parseInterpret(200, <String, Object?>{'status': 'ok', 'understood': <String, Object?>{'capability': 'parties.find'}, 'result': <String, Object?>{'parties': <Object?>[<String, Object?>{'id': 1, 'name': 'x' * 5000, 'roles': <Object?>[]}]}});
      expect(long.parties.first.name.length, 400);
    });

    test('a choice between several suppliers is a question, not an answer', () {
      final t = parseInterpret(200, <String, Object?>{'status': 'ok', 'understood': <String, Object?>{'capability': 'expense.record'}, 'result': <String, Object?>{'parties': <Object?>[<String, Object?>{'id': 4, 'name': 'Tile Warehouse', 'roles': <Object?>['supplier']}, <String, Object?>{'id': 5, 'name': 'Tile Wholesalers', 'roles': <Object?>['supplier']}]}});
      expect(t.kind, AssistantKind.ambiguous);
      expect(t.parties.length, 2);
    });
  });

  group('the decision', () {
    test('confirming and declining say what happened, and a refusal says why', () {
      expect(parseDecision(200, _fx('assistant-confirm-expense')['body'], confirmed: true).message, 'Done: it is now recorded.');
      expect(parseDecision(200, _fx('reject-ok')['body'], confirmed: false).message, 'Declined: nothing was recorded.');
      final stale = parseDecision(_fx('confirm-stale')['status'] as int, _fx('confirm-stale')['body'], confirmed: true);
      expect(stale.ok, isFalse);
      expect(stale.message.isNotEmpty, isTrue);
      expect(parseDecision(200, null, confirmed: true).ok, isFalse);
    });

    test('a payment from the form and a supplier payment read as plain lines with names, not numbers', () {
      const pay = HeldAction(id: 5, type: 'engine.payment.record', transcript: 'Added from the Record a payment form', payload: <String, Object?>{'partyId': 3, 'amountMinor': 45050, 'currency': 'ZAR', 'occurredOn': '2026-11-16', 'method': 'eft', 'bankAccountId': 9, 'allocate': 'oldest_first'});
      final lines = heldLines(pay, names: const <int, String>{3: 'Mokoena'});
      expect(_value(lines, 'Customer'), 'Mokoena');
      expect(_value(lines, 'Amount'), 'R450.50');
      expect(_value(lines, 'Date'), '2026-11-16');
      expect(_value(lines, 'Paid by'), 'eft');
      expect(_value(lines, 'Bank account'), 'Account #9');
      expect(_value(lines, 'Settles'), 'Oldest invoices first');
      const sp = HeldAction(id: 6, type: 'engine.supplier_payment.record', transcript: '', payload: <String, Object?>{'supplierId': 4, 'amountMinor': 100000, 'currency': 'ZAR', 'paidOn': '2026-11-16', 'method': 'eft', 'allocate': 'oldest_first'});
      final l2 = heldLines(sp);
      expect(_value(l2, 'Supplier'), 'Supplier #4');
      expect(_value(l2, 'Settles'), 'Oldest bills first');
      expect(heldTitle(sp.type), 'Pay a supplier');
      expect(heldTitle('engine.payment.refund'), 'Refund an overpayment');
    });
  });

  group('words a model wrote about the answer', () {
    Map<String, Object?> body(Object? told, {String status = 'ok'}) => <String, Object?>{'status': status, 'understood': <String, Object?>{'capability': 'attention.find'}, 'result': <String, Object?>{'count': 1}, if (told != null) 'told': told};
    test('an answer with no structured card is shown as the words', () {
      final t = parseInterpret(200, body(<String, Object?>{'text': 'Mokoena owes R850,00.', 'from': 'attention.find'}));
      expect(t.kind, AssistantKind.explained);
      expect(t.told, 'Mokoena owes R850,00.');
    });
    test('words beside a structured answer keep that answer', () {
      final base = _fx('assistant-parties')['body'] as Map<String, Object?>;
      final t = parseInterpret(200, <String, Object?>{...base, 'told': <String, Object?>{'text': 'One customer matches.', 'from': 'parties.find'}});
      expect(t.kind, AssistantKind.parties);
      expect(t.told, 'One customer matches.');
    });
    test('no words, empty words or words on a held write change nothing', () {
      expect(parseInterpret(200, body(null)).kind, AssistantKind.unusable);
      expect(parseInterpret(200, body(<String, Object?>{'text': ''})).told, isNull);
      expect(parseInterpret(200, <String, Object?>{'status': 'held', 'actionId': 3, 'understood': <String, Object?>{'capability': 'x'}, 'told': <String, Object?>{'text': 'Done.'}}).told, isNull);
    });
  });
}
