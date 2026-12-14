// How the engine shell reaches the engine. The shell depends only on this interface, so it can be built and tested against recorded answers (FixtureEngineApi) before any real connection exists; a real one
// (signed in, over HTTP, to an engine business on staging) is a separate step that needs Pierre's approval. Nothing here decides what a member may see: the engine does, and the fixtures are the engine's own recorded answers
// (app/test/fixtures/slice, kept equal to the backend by tools/slice-mokoena.test.js).
import 'dart:convert';

class EngineResponse {
  final int status;
  final Object? body;
  const EngineResponse(this.status, this.body);

  /// Reads one fixture file ({"status": 200, "body": ...}). Null when it is not that shape.
  static EngineResponse? fromFixtureJson(String json) {
    try {
      final decoded = jsonDecode(json);
      if (decoded is! Map || decoded['status'] is! int) return null;
      return EngineResponse(decoded['status'] as int, decoded['body']);
    } catch (_) {
      return null;
    }
  }
}

/// Reads embedded fixture text (name to file text, as in engine_fixtures.dart) into responses. Anything not of the fixture shape is left out.
Map<String, EngineResponse> engineResponsesFrom(Map<String, String> json) {
  final out = <String, EngineResponse>{};
  json.forEach((name, text) {
    final response = EngineResponse.fromFixtureJson(text);
    if (response != null) out[name] = response;
  });
  return out;
}

abstract class EngineApi {
  /// Any engine read by its path (for the drill-down pages): GET <path>, for example /engine/stock/ledger?itemId=1.
  Future<EngineResponse> read(String path);

  /// What a customer owes: GET /engine/receivables?party=<name or number>.
  Future<EngineResponse> receivables(String party);

  /// A record opened from an answer: GET /engine/records/<kind>/<id>.
  Future<EngineResponse> record(String kind, int id);

  /// Proposes recording a payment: POST /engine/proposals. The engine HOLDS it; nothing is recorded until it is confirmed.
  Future<EngineResponse> proposePayment(Map<String, Object?> payload, String transcript);

  /// Proposes any capability from a form: POST /engine/proposals. The engine checks it exactly as it checks a sentence and HOLDS it; nothing is recorded until a person approves it.
  Future<EngineResponse> propose(String capability, Map<String, Object?> payload, String transcript);

  /// Payments received that are not all used up, and credit notes with credit left: GET /engine/credits.
  Future<EngineResponse> credits();

  /// Opens a draft invoice for a customer: POST /engine/drafts. A draft is a working copy, not a business fact: it needs no approval, and issuing it is still a held proposal.
  Future<EngineResponse> createDraft(int partyId);

  /// Reads a draft invoice with what is still wrong with it: GET /engine/drafts/:id. Used to show what issuing it would issue.
  Future<EngineResponse> draft(int draftId);

  /// Saves a draft's contents: PUT /engine/drafts/:id. The engine checks it field by field and answers with the new version and what is still wrong.
  Future<EngineResponse> saveDraft(int draftId, int expectedVersion, int partyId, Map<String, Object?> payload);

  /// What is waiting for approval: GET /actions/pending.
  Future<EngineResponse> pending();

  /// The expenses recorded: GET /engine/expenses (a read; an expense is recorded or voided only through a held proposal).
  Future<EngineResponse> expenses();

  /// What the business has of each stock item (GET /engine/stock). Read only.
  Future<EngineResponse> stock();

  /// The supplier bills still to be paid (GET /engine/supplier-invoices?status=outstanding). Read only.
  Future<EngineResponse> bills();

  /// The purchase orders still waiting for goods (GET /engine/purchase-orders?status=outstanding). Read only.
  Future<EngineResponse> orders();

  /// Profit and loss for a month the ENGINE dates (GET /engine/ledger/profit-and-loss?period=this_month|last_month). Read only.
  Future<EngineResponse> profitAndLoss(String period);

  /// What the business owns and owes today (GET /engine/ledger/balance-sheet; the engine says which day today is). Read only.
  Future<EngineResponse> balanceSheet();

  /// The control accounts against the records (GET /engine/ledger/reconciliation). Read only.
  Future<EngineResponse> reconciliation();

  /// Where the financial year ends, this year, and the years already closed (GET /engine/ledger/years; the engine says which day today is). Read only.
  Future<EngineResponse> years();

  /// The bank account against the latest bank statement (GET /engine/ledger/bank-reconciliation). Read only.
  Future<EngineResponse> bankReconciliation();

  /// The business's bank accounts with their ledger balances (GET /engine/ledger/bank-accounts). Read only.
  Future<EngineResponse> bankAccounts();

  /// Cash flow for a month the ENGINE dates (GET /engine/ledger/cash-flow?period=this_month|last_month). Read only.
  Future<EngineResponse> cashFlow(String period);

  /// Every customer invoice, newest first, with what is still owed on each (GET /engine/invoices). Read only.
  Future<EngineResponse> invoices();

  /// The last good answer already held for a read, if any, so a room can show it at once and refresh behind it. Null unless a client keeps one (only the real client does).
  EngineResponse? peekInvoices() => null;
  EngineResponse? peekRecord(String kind, int id) => null;

  /// The quotations that are not superseded (GET /engine/quotations). Read only.
  Future<EngineResponse> quotations();

  /// The open jobs, dated ones first (GET /engine/jobs). Read only.
  Future<EngineResponse> jobs({String? status});

  /// What needs attention now, worked out by the engine (GET /engine/attention). Read only.
  Future<EngineResponse> attention();

  /// The customers and suppliers (GET /engine/parties, optionally for one role). Read only.
  Future<EngineResponse> parties({String? role});

  /// A sentence the person typed, read by the engine's interpreter: POST /engine/interpret. The engine answers a read, HOLDS a write (nothing is recorded until it is confirmed), or says it did not understand.
  Future<EngineResponse> interpret(String text, {Map<String, Object?>? scope, String? previous});

  /// A recorded voice note: POST /engine/capture/audio (multipart). The engine keeps the file first, hears it, then reads it like typed text (a read is answered, a write is HELD). [idempotencyKey] makes a resend after a dropped network safe.
  Future<EngineResponse> captureAudio(List<int> bytes, {required String idempotencyKey, String? intent, int? partyId, int? jobId, String filename = 'note.m4a', String contentType = 'audio/m4a'});

  /// A photo or a document: POST /engine/capture/photo or /engine/capture/document (multipart). [kind] is 'photo' or 'document'. The engine keeps the file first and reads what it shows (a reading, never a command). Only when the person SAYS what it is
  /// ([intent] 'expense' for a receipt, 'supplier_bill' for a supplier's bill) does the engine try to HOLD a proposal from it; with no intent it is only kept and read. [caption] is anything the person typed with it. [idempotencyKey] makes a retry safe.
  Future<EngineResponse> captureImage(List<int> bytes, {required String kind, required String idempotencyKey, String? intent, int? partyId, int? jobId, String? caption, String filename = 'photo.jpg', String contentType = 'image/jpeg'});

  /// The logo picture on file (GET /engine/brand/logo), or null when there is none or it cannot be read.
  Future<List<int>?> brandLogo();

  /// A logo the owner chose: POST /engine/brand/logo (multipart, field "logo"). The engine checks it, tidies it (trims blank margins, brings it to a print size, says how sharp it will print) and HOLDS it as a proposal; nothing changes until it is approved.
  Future<EngineResponse> uploadLogo(List<int> bytes, {String filename = 'logo.png', String contentType = 'image/png'});

  /// Stops one customer link ([shareId]) or every working link of the document: POST /engine/shares/revoke. Stopping protects the business, so it is immediate, never held for approval.
  Future<EngineResponse> revokeShares({required int documentId, String? shareId});
  /// Remember something (POST /engine/memory): direct and attributed, never held. About a customer, supplier or document when [aboutKind] ('party' or 'document') and [aboutId] are given.
  Future<EngineResponse> rememberNote({required String text, String kind = 'note', String? aboutKind, int? aboutId});
  /// A person says which customer an inbox message belongs to (POST /engine/inbox/match): direct and attributed, never held. The earlier decision is kept in the history, not edited.
  Future<EngineResponse> matchMessage({required int messageId, required int partyId});

  /// The voice note or photo kept with a message (GET /engine/inbox/file), or null when there is none or the member may not see the message.
  /// The file kept with a message: its photo or voice note, or with [file] the attachment of that number (from 0) that came with an email.
  Future<List<int>?> messageFile(int messageId, {int? file});
  /// Withdraw a memory (POST /engine/memory/void): it stops being found; the history keeps it.
  Future<EngineResponse> withdrawMemory({required int memoryId, String? reason});

  /// Approves a held action: POST /actions/<id>/confirm.
  Future<EngineResponse> confirm(int actionId);

  /// Declines a held action: POST /actions/<id>/reject. Nothing is recorded.
  Future<EngineResponse> reject(int actionId);
}

/// Answers from recorded engine responses, chosen by who is asking and what the business has. [fixtures] is keyed by fixture name without its extension.
class FixtureEngineApi implements EngineApi {
  final Map<String, EngineResponse> fixtures;
  @override
  EngineResponse? peekInvoices() => null;
  @override
  EngineResponse? peekRecord(String kind, int id) => null;

  /// The member's role. An installer or sales member is refused by the engine; the recorded refusal is what comes back.
  final String role;

  /// False stands for a business without the capability (Business B).
  final bool capabilityAvailable;

  /// True stands for a business with two customers called Mokoena.
  final bool ambiguous;
  /// False stands for a member who may read but not record payments: the engine refuses the proposal.
  final bool canRecord;

  /// True stands for an account that changed between the proposal and the approval: the engine refuses the approval as stale.
  final bool staleApproval;

  /// What the shell sent, for tests to check: every proposed payload, and every action number approved.
  final List<Map<String, Object?>> proposals = <Map<String, Object?>>[];
  final List<int> confirmations = <int>[];
  final List<int> rejections = <int>[];
  bool _approved = false;
  bool _rejected = false;

  /// False stands for a member who may not decline a held payment: the engine refuses it and the payment still waits.
  final bool canDecline;

  /// True stands for a payment larger than what is owed (R1,000.00 against R850.00): the held view shows the unallocated remainder and, once approved, the customer owes nothing.
  final bool overpay;

  FixtureEngineApi(this.fixtures, {this.role = 'accountant', this.capabilityAvailable = true, this.ambiguous = false, this.canRecord = true, this.staleApproval = false, this.canDecline = true, this.overpay = false});

  static const EngineResponse _missing = EngineResponse(500, null);

  /// What the engine answers for a record that is hidden from the member or does not exist: the same thing either way.
  static const EngineResponse _notFound = EngineResponse(404, <String, Object?>{'error': 'not_found', 'message': 'There is no such record.'});

  /// The recorded record views, by what they open: the invoice, the customer, and the first payment (reversed).
  static const Map<String, String> _recordFixtures = <String, String>{
    'document/1': 'record-document',
    'party/1': 'record-party',
    'movement/1': 'record-movement-reversed',
    'party/3': 'record-party-supplier',
  };

  @override
  Future<EngineResponse> receivables(String party) async {
    if (!capabilityAvailable) return fixtures['unavailable-ask'] ?? _missing;
    if (role == 'installer' || role == 'sales') return fixtures['receivables-refused'] ?? _missing;
    if (party.trim().toLowerCase() != 'mokoena') return fixtures['receivables-not-found'] ?? _missing;
    return fixtures[ambiguous ? 'receivables-ambiguous' : (_approved ? (overpay ? 'receivables-after-overpay' : 'receivables-after-payment') : 'receivables-answer')] ?? _missing;
  }

  @override
  Future<EngineResponse> record(String kind, int id) async {
    if (!capabilityAvailable) return fixtures['unavailable-ask'] ?? _missing;
    if (role == 'installer' || role == 'sales') return _notFound;
    final name = _recordFixtures['$kind/$id'];
    if (name == null) return _notFound;
    return fixtures[(_approved && name == 'record-document') ? 'record-document-after-payment' : name] ?? _notFound;
  }

  @override
  Future<EngineResponse> proposePayment(Map<String, Object?> payload, String transcript) async {
    proposals.add(Map<String, Object?>.from(payload));
    if (!capabilityAvailable) return fixtures['unavailable-proposal'] ?? _missing;
    if (!canRecord || role == 'installer' || role == 'sales') return fixtures['proposal-refused'] ?? _missing;
    return fixtures['proposal-held'] ?? _missing;
  }

  @override
  Future<EngineResponse> credits() async => fixtures['assistant-credits'] ?? _missing;

  /// What the forms did with drafts, in order: 'create' with the customer, 'save' with the exact contents.
  final List<Map<String, Object?>> drafted = <Map<String, Object?>>[];

  @override
  Future<EngineResponse> draft(int draftId) async => fixtures['assistant-draft'] ?? _notFound;

  @override
  Future<EngineResponse> createDraft(int partyId) async {
    drafted.add(<String, Object?>{'create': partyId});
    return const EngineResponse(200, <String, Object?>{'id': 1, 'version': 1});
  }

  @override
  Future<EngineResponse> saveDraft(int draftId, int expectedVersion, int partyId, Map<String, Object?> payload) async {
    drafted.add(<String, Object?>{'save': draftId, 'expectedVersion': expectedVersion, 'partyId': partyId, 'payload': Map<String, Object?>.from(payload)});
    return const EngineResponse(200, <String, Object?>{'version': 2, 'validation': <String, Object?>{'ok': true, 'errors': <Object?>[], 'totals': null}});
  }

  /// What the forms proposed, in order: the capability and the exact payload sent.
  final List<Map<String, Object?>> proposed = <Map<String, Object?>>[];

  @override
  Future<EngineResponse> propose(String capability, Map<String, Object?> payload, String transcript) async {
    proposed.add(<String, Object?>{'capability': capability, 'payload': Map<String, Object?>.from(payload)});
    if (!capabilityAvailable) return fixtures['unavailable-proposal'] ?? _missing;
    if (!canRecord || role == 'installer' || role == 'sales') return fixtures['proposal-refused'] ?? _missing;
    return fixtures['proposal-held'] ?? _missing;
  }

  /// The assistant's recorded answers: which recorded answer a sentence gets is chosen here by a few words (the real interpreter is the engine's; this only stands in for it in a demo). A held action stays held until it is confirmed or declined.
  String? _heldKind; int? _heldId;       // 'party' or 'expense' while an assistant action waits
  bool _heldResolved = false;

  @override
  Future<EngineResponse> interpret(String text, {Map<String, Object?>? scope, String? previous}) async {
    final onPage = scope != null && text.toLowerCase().contains('margin') ? fixtures['read:/engine/reports/margin?documentId=${scope['id']}'] : null; if (onPage != null) return onPage;
    if (!capabilityAvailable) return fixtures['unavailable-ask'] ?? _missing;
    if (role == 'installer' || role == 'sales') return fixtures['assistant-refused-installer'] ?? _missing;
    final t = text.toLowerCase();
    String? name;
    // the more specific sentences first: a purchase that says "including VAT" is an expense, not a VAT question
    if (t.contains('patel')) {
      name = 'assistant-parties';
    } else if (t.contains('nobody')) {
      name = 'assistant-refused';
    } else if (t.contains('bought') || t.contains('plywood')) {
      name = 'assistant-held-expense';
    } else if (t.contains('dlamini') || (t.contains('add ') && t.contains('supplier'))) {
      name = 'assistant-held-party';
    } else if (t.contains('fuel') || t.contains('spend')) {
      name = 'assistant-expenses';
    } else if (t.contains('vat')) {
      name = 'assistant-vat';
    }
    final response = fixtures[name ?? 'assistant-not-understood'] ?? _missing;
    if (name == 'assistant-held-party' || name == 'assistant-held-expense') {
      _heldKind = name == 'assistant-held-party' ? 'party' : 'expense';
      _heldId = name == 'assistant-held-party' ? 1 : 2;
      _heldResolved = false;
    }
    return response;
  }

  @override
  Future<EngineResponse> expenses() async => fixtures['assistant-expenses'] ?? _missing;

  @override
  Future<EngineResponse> read(String path) async => fixtures['read:$path'] ?? _missing;

  @override
  Future<EngineResponse> stock() async => fixtures['assistant-stock'] ?? _missing;

  @override
  Future<EngineResponse> bills() async => fixtures['assistant-bills'] ?? _missing;

  @override
  Future<EngineResponse> orders() async => fixtures['assistant-orders'] ?? _missing;

  @override
  Future<EngineResponse> profitAndLoss(String period) async => fixtures['assistant-books-profit'] ?? _missing;

  @override
  Future<EngineResponse> balanceSheet() async => fixtures['assistant-books-balance'] ?? _missing;

  @override
  Future<EngineResponse> reconciliation() async => fixtures['assistant-books-reconciliation'] ?? _missing;

  @override
  Future<EngineResponse> years() async => fixtures['assistant-books-years'] ?? _missing;

  @override
  Future<EngineResponse> bankReconciliation() async => fixtures['assistant-bank-reconciliation'] ?? _missing;

  @override
  Future<EngineResponse> bankAccounts() async => fixtures['assistant-bank-accounts'] ?? _missing;

  @override
  Future<EngineResponse> cashFlow(String period) async => fixtures['assistant-bank-cash-flow'] ?? _missing;

  @override
  Future<EngineResponse> invoices() async => fixtures['assistant-invoices'] ?? _missing;

  @override
  Future<EngineResponse> quotations() async => fixtures['assistant-quotations'] ?? _missing;

  @override
  Future<EngineResponse> jobs({String? status}) async => fixtures['assistant-jobs'] ?? _missing;
  @override
  Future<EngineResponse> attention() async => fixtures['assistant-attention'] ?? _missing;

  @override
  Future<EngineResponse> parties({String? role}) async => fixtures['assistant-parties'] ?? _missing;

  @override
  Future<EngineResponse> captureAudio(List<int> bytes, {required String idempotencyKey, String? intent, int? partyId, int? jobId, String filename = 'note.m4a', String contentType = 'audio/m4a'}) async =>
      const EngineResponse(501, <String, Object?>{'error': 'not_available', 'message': 'Voice is not part of the recorded demo.'});

  @override
  Future<EngineResponse> captureImage(List<int> bytes, {required String kind, required String idempotencyKey, String? intent, int? partyId, int? jobId, String? caption, String filename = 'photo.jpg', String contentType = 'image/jpeg'}) async =>
      const EngineResponse(501, <String, Object?>{'error': 'not_available', 'message': 'Photos are not part of the recorded demo.'});

  @override
  Future<EngineResponse> pending() async => (_heldKind != null && !_heldResolved) ? (fixtures['assistant-pending-$_heldKind'] ?? _missing) : fixtures[_rejected ? 'pending-empty' : (overpay ? 'pending-held-over' : 'pending-held')] ?? _missing;

  @override
  Future<EngineResponse> revokeShares({required int documentId, String? shareId}) async => _missing;

  @override
  Future<EngineResponse> rememberNote({required String text, String kind = 'note', String? aboutKind, int? aboutId}) async => _missing;

  @override
  Future<List<int>?> messageFile(int messageId, {int? file}) async => null;

  @override
  Future<EngineResponse> matchMessage({required int messageId, required int partyId}) async =>
      const EngineResponse(501, <String, Object?>{'error': 'not_available', 'message': 'Matching is not part of the recorded demo.'});

  @override
  Future<EngineResponse> withdrawMemory({required int memoryId, String? reason}) async => _missing;

  @override
  Future<List<int>?> brandLogo() async => null;

  @override
  Future<EngineResponse> uploadLogo(List<int> bytes, {String filename = 'logo.png', String contentType = 'image/png'}) async => fixtures['logo-held'] ?? _missing;

  @override
  Future<EngineResponse> confirm(int actionId) async {
    confirmations.add(actionId);
    if (_heldKind != null && !_heldResolved && actionId == _heldId) {
      _heldResolved = true;
      return fixtures['assistant-confirm-$_heldKind'] ?? _missing;
    }
    if (_rejected) return fixtures['confirm-after-reject'] ?? _missing;
    if (staleApproval) return fixtures['confirm-stale'] ?? _missing;
    _approved = true;
    return fixtures['confirm-ok'] ?? _missing;
  }

  @override
  Future<EngineResponse> reject(int actionId) async {
    rejections.add(actionId);
    if (_heldKind != null && !_heldResolved && actionId == _heldId) {
      _heldResolved = true;
      return fixtures['reject-ok'] ?? _missing;
    }
    if (!canDecline || role == 'installer' || role == 'sales') return fixtures['reject-refused'] ?? _missing;
    _rejected = true;
    return fixtures['reject-ok'] ?? _missing;
  }
}
