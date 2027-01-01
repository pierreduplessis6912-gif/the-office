// The REAL way the engine shell reaches the engine: the same EngineApi the shell already runs on, over HTTP, to the routes the backend slice test walks (/engine/receivables, /engine/records/<kind>/<id>, /engine/proposals, /actions/pending,
// /actions/<id>/confirm), signed in with the same bearer session token the production app uses. NOTHING USES IT YET: the demo entry point (lib/engine_main.dart) runs on recorded answers, and connecting the shell to a real engine business
// (which needs a signed-in session for a business that is in engine mode) is a separate step that needs Pierre's approval. It holds no credential: the token is handed in, never stored here, never logged, and never put in a URL.
import 'dart:convert';

import 'package:http/http.dart' as http;
import 'package:http_parser/http_parser.dart' show MediaType;

import '../core/request_timings.dart';
import '../data/import_preview.dart' show Importer; import '../data/fault_report.dart' show LastSteps;
import '../data/orb_asker.dart' show Converser, OfficeAsker;
import '../data/glossary.dart' show GlossaryWriter;
import '../data/calendar.dart' show CalendarApi;
import '../data/count_plan.dart' show CountApi;
import '../data/stock.dart' show StockApi;
import '../data/price_list.dart' show PriceListApi;
import '../data/same_sort.dart' show SameSortApi;
import '../data/quote_compare.dart' show QuoteCompareApi;
import '../data/http_quotes.dart';
import '../data/reminders.dart' show RemindersApi;
import '../data/team_admin.dart' show TeamAdmin;
import '../data/approvable.dart' show HeldEdits, PendingOne;
import '../data/finder.dart';
import '../data/own_card.dart';
import '../data/papers.dart';
import '../data/push_news.dart' show PushApi;
import '../data/problem_report.dart';
import '../data/read_cache.dart';
import '../data/sent_once.dart';
import 'assistant_panel.dart' show EngineCaptureFile;
import 'engine_api.dart';

class HttpEngineApi with HttpQuotes implements EngineApi, Converser, OfficeAsker, Importer, TeamAdmin, GlossaryWriter, RemindersApi, CalendarApi, CountApi, StockApi, QuoteCompareApi, PriceListApi, SameSortApi, PendingOne, HeldEdits, PapersApi, FinderApi, OwnCardApi, ProblemsApi, PushApi {
  final String baseUrl;
  final String sessionToken;
  final http.Client client;
  final Duration timeout;
  final SentOnce once;

  /// Memory-only last answers (cleared by every write) and request timings. Both optional; a client without them behaves as before.
  final ReadCache? cache;
  final RequestTimings? timings;

  /// Gets a pass from a fresh Google sign-in when the server asks for one on a money approval (lib/data/step_up.dart). Null where there is no way to ask.
  final Future<String?> Function()? stepUpPass;

  /// [baseUrl] must be https (or a local address for development); a token is never sent in the clear to anywhere else.
  HttpEngineApi({required String baseUrl, required this.sessionToken, http.Client? client, this.timeout = const Duration(seconds: 20), this.cache, this.timings, this.stepUpPass, SentOnce? once})
      : once = once ?? SentOnce(),
        baseUrl = baseUrl.endsWith('/') ? baseUrl.substring(0, baseUrl.length - 1) : baseUrl,
        client = client ?? http.Client() {
    final secure = baseUrl.startsWith('https://');
    final local = baseUrl.startsWith('http://localhost') || baseUrl.startsWith('http://127.0.0.1');
    if (!secure && !local) throw ArgumentError('The engine address must be https.');
    if (sessionToken.isEmpty) throw ArgumentError('A session token is needed.');
  }

  static final RegExp _safeSegment = RegExp(r'^[a-z_]{1,32}$');
  static const EngineResponse _notFound = EngineResponse(404, <String, Object?>{'error': 'not_found', 'message': 'There is no such record.'});

  Map<String, String> _headers({bool json = false, String? stepUp}) => <String, String>{'Authorization': 'Bearer $sessionToken', if (json) 'Content-Type': 'application/json', if (stepUp != null) 'X-Step-Up': stepUp};

  EngineResponse _wrap(http.Response response) {
    Object? body;
    try {
      body = response.bodyBytes.isEmpty ? null : jsonDecode(utf8.decode(response.bodyBytes));
    } catch (_) { body = null; }
    LastSteps.instance.answer(response.request?.method ?? '', response.request?.url.path ?? '', response.statusCode, body);
    return EngineResponse(response.statusCode, body);
  }

  Future<EngineResponse> _get(String path) async {
    final watch = Stopwatch()..start();
    final response = _wrap(await client.get(Uri.parse('$baseUrl$path'), headers: _headers()).timeout(timeout));
    timings?.record(path.split('?').first, watch.elapsedMilliseconds);
    cache?.put(path, response);
    return response;
  }

  @override
  EngineResponse? peekInvoices() => cache?.peek('/engine/invoices')?.response;

  @override
  EngineResponse? peekRecord(String kind, int id) => _safeSegment.hasMatch(kind) && id >= 1 ? cache?.peek('/engine/records/$kind/$id')?.response : null;

  Future<EngineResponse> _put(String path, Object body) => _change('PUT', path, body);
  Future<EngineResponse> _post(String path, Object body) => _change('POST', path, body);

  @override Future<EngineResponse> notTheSame(List<int> a, List<int> b) => _post('/engine/sorts/no', <String, Object?>{'a': a, 'b': b});
  Future<EngineResponse> _change(String method, String path, Object body, {Duration? wait}) { cache?.clear(); return _postSent(path, body, method: method, first: wait); }

  /// Everything sent goes through here: a dropped connection never makes it happen twice (data/sent_once.dart).
  Future<EngineResponse> _postSent(String path, Object body, {String? stepUp, String method = 'POST', Duration? first}) async {
    final said = jsonEncode(body), send = method == 'PUT' ? client.put : client.post;
    return _wrap(await once.send('$method $path ${stepUp ?? ''} $said', first ?? timeout, (key, wait) => send(Uri.parse('$baseUrl$path'), headers: <String, String>{..._headers(json: true, stepUp: stepUp), 'X-Sent-Once': key}, body: said).timeout(wait)));
  }

  @override
  Future<EngineResponse> reportProblem(Map<String, Object?> report) async => _wrap(await client.post(Uri.parse('$baseUrl/engine/problem'), headers: _headers(json: true), body: jsonEncode(report)).timeout(timeout));

  @override
  Future<EngineResponse> receivables(String party) => _get('/engine/receivables?party=${Uri.encodeQueryComponent(party)}');

  @override
  Future<EngineResponse> record(String kind, int id) => !_safeSegment.hasMatch(kind) || id < 1 ? Future<EngineResponse>.value(_notFound) : _get('/engine/records/$kind/$id');

  @override
  Future<EngineResponse> proposePayment(Map<String, Object?> payload, String transcript) =>
      _post('/engine/proposals', <String, Object?>{'capability': 'payment.record', 'payload': payload, 'transcript': transcript, 'source': 'app'});

  @override
  Future<EngineResponse> propose(String capability, Map<String, Object?> payload, String transcript) =>
      _post('/engine/proposals', <String, Object?>{'capability': capability, 'payload': payload, 'transcript': transcript, 'source': 'app'});

  @override
  Future<EngineResponse> credits() => _get('/engine/credits');
  @override
  Future<EngineResponse> createDraft(int partyId) => _post('/engine/drafts', <String, Object?>{'kind': 'invoice', 'direction': 'sell', 'partyId': partyId});

  @override
  Future<EngineResponse> draft(int draftId) => draftId < 1 ? Future<EngineResponse>.value(_notFound) : _get('/engine/drafts/$draftId');

  @override
  Future<EngineResponse> saveDraft(int draftId, int expectedVersion, int partyId, Map<String, Object?> payload) {
    if (draftId < 1) return Future<EngineResponse>.value(_notFound);
    return _put('/engine/drafts/$draftId', <String, Object?>{'expectedVersion': expectedVersion, 'partyId': partyId, 'payload': payload});
  }

  @override
  Future<EngineResponse> interpret(String text, {Map<String, Object?>? scope, String? previous}) => _post('/engine/interpret', <String, Object?>{'text': text, 'explain': true, if (scope != null) 'scope': scope, if (previous != null) 'previous': <String, Object?>{'capability': previous}});

  @override
  Future<EngineResponse> previewImport(String entity, String? role, String csv) => _post('/engine/import/$entity/preview', <String, Object?>{if (role != null) 'role': role, 'csv': csv});

  @override
  Future<EngineResponse> askOffice(String text, {List<Map<String, Object?>>? history, Map<String, Object?>? scope, String? previous, Map<String, Object?>? picking}) => _post('/engine/ask', <String, Object?>{'text': text, 'opens': const <String>['quote'], if (history != null && history.isNotEmpty) 'history': history, if (scope != null) 'scope': scope, if (previous != null) 'previous': <String, Object?>{'capability': previous}, if (picking != null) 'picking': picking});

  @override
  Future<EngineResponse> converse(String text, {List<Map<String, Object?>>? history, Map<String, Object?>? scope}) => _post('/engine/converse', <String, Object?>{'text': text, if (history != null && history.isNotEmpty) 'history': history, if (scope != null) 'scope': scope});

  @override
  Future<EngineResponse> captureAudio(List<int> bytes, {required String idempotencyKey, String? intent, int? partyId, int? jobId, String filename = 'note.m4a', String contentType = 'audio/m4a'}) async {
    // Checked here so nothing useless is sent: the engine checks the same again.
    if (bytes.isEmpty) return const EngineResponse(422, <String, Object?>{'error': 'invalid_payload', 'message': 'There is no recording to send.'});
    if (idempotencyKey.isEmpty || idempotencyKey.length > 100) return const EngineResponse(422, <String, Object?>{'error': 'invalid_payload', 'message': 'The recording needs a retry key of up to 100 characters.'});
    if (intent != null && intent != 'inbox') return const EngineResponse(422, <String, Object?>{'error': 'invalid_payload', 'message': 'That is not something a voice note can be filed as.'});
    final request = http.MultipartRequest('POST', Uri.parse('$baseUrl/engine/capture/audio'))
      ..headers['Authorization'] = 'Bearer $sessionToken'
      ..fields['idempotency_key'] = idempotencyKey
      ..files.add(http.MultipartFile.fromBytes('audio', bytes, filename: filename, contentType: MediaType.parse(contentType)));
    if (intent != null) request.fields['intent'] = intent;
    if (partyId != null && intent == 'inbox') request.fields['partyId'] = '$partyId';
    if (jobId != null && partyId != null && intent == 'inbox') request.fields['jobId'] = '$jobId';
    cache?.clear();
    return _wrap(await http.Response.fromStream(await client.send(request).timeout(timeout)));
  }

  static const Set<String> _imageKinds = <String>{'photo', 'document'};
  static const Set<String> _intents = <String>{'expense', 'supplier_bill', 'inbox', 'evidence', 'show'};

  @override
  Future<EngineResponse> captureImage(List<int> bytes, {required String kind, required String idempotencyKey, String? intent, int? partyId, int? jobId, String? caption, String filename = 'photo.jpg', String contentType = 'image/jpeg'}) async {
    // Checked here so nothing useless is sent: the engine checks the same again.
    if (!_imageKinds.contains(kind)) return const EngineResponse(422, <String, Object?>{'error': 'invalid_payload', 'message': 'That kind of file cannot be sent.'});
    if (intent != null && !_intents.contains(intent)) return const EngineResponse(422, <String, Object?>{'error': 'invalid_payload', 'message': 'That is not something a picture can be recorded as.'});
    if (bytes.isEmpty) return const EngineResponse(422, <String, Object?>{'error': 'invalid_payload', 'message': 'There is no file to send.'});
    if (idempotencyKey.isEmpty || idempotencyKey.length > 100) return const EngineResponse(422, <String, Object?>{'error': 'invalid_payload', 'message': 'The upload needs a retry key of up to 100 characters.'});
    final request = http.MultipartRequest('POST', Uri.parse('$baseUrl/engine/capture/$kind'))
      ..headers['Authorization'] = 'Bearer $sessionToken'
      ..fields['idempotency_key'] = idempotencyKey
      ..files.add(http.MultipartFile.fromBytes(kind, bytes, filename: filename, contentType: MediaType.parse(contentType)));
    if (intent != null) request.fields['intent'] = intent;
    if (partyId != null && intent == 'inbox') request.fields['partyId'] = '$partyId';
    if (jobId != null && partyId != null && intent == 'inbox') request.fields['jobId'] = '$jobId';
    if (caption != null && caption.trim().isNotEmpty) request.fields['caption'] = caption.trim();
    cache?.clear();
    return _wrap(await http.Response.fromStream(await client.send(request).timeout(timeout)));
  }

  @override
  Future<EngineResponse> pending() => _get('/actions/pending');
  @override
  Future<EngineResponse> pendingOne(int actionId) => _get('/actions/pending?id=$actionId');

  @override
  Future<EngineResponse> expenses() => _get('/engine/expenses');

  @override
  Future<EngineResponse> read(String path) => _get(path);

  @override
  Future<EngineResponse> stock() => _get('/engine/stock');

  @override
  Future<EngineResponse> bills() => _get('/engine/supplier-invoices?status=outstanding');

  @override
  Future<EngineResponse> orders() => _get('/engine/purchase-orders?status=outstanding');

  @override
  Future<EngineResponse> profitAndLoss(String period) => _get('/engine/ledger/profit-and-loss?period=${Uri.encodeQueryComponent(period)}');

  @override
  Future<EngineResponse> balanceSheet() => _get('/engine/ledger/balance-sheet');

  @override
  Future<EngineResponse> reconciliation() => _get('/engine/ledger/reconciliation');

  @override
  Future<EngineResponse> years() => _get('/engine/ledger/years');

  @override
  Future<EngineResponse> bankReconciliation() => _get('/engine/ledger/bank-reconciliation');

  @override
  Future<EngineResponse> bankAccounts() => _get('/engine/ledger/bank-accounts');

  @override
  Future<EngineResponse> cashFlow(String period) => _get('/engine/ledger/cash-flow?period=${Uri.encodeQueryComponent(period)}');

  @override
  Future<EngineResponse> invoices() => _get('/engine/invoices');

  @override
  Future<EngineResponse> quotations() => _get('/engine/quotations');

  @override
  Future<EngineResponse> quoteCompare(int quotationId) => quotationId < 1 ? Future<EngineResponse>.value(_notFound) : _postSent('/engine/quotes/compare', <String, Object?>{'quotationId': quotationId});

  @override
  Future<EngineResponse> addQuoteOption({required int quotationId, required int fromItemId, required int toItemId, String? unit, String? name}) =>
      _post('/engine/quotes/scenarios', <String, Object?>{'quotationId': quotationId, 'fromItemId': fromItemId, 'toItemId': toItemId, if (unit != null) 'unit': unit, if (name != null) 'name': name});

  @override
  Future<EngineResponse> previewQuoteMargin({required int quotationId, required int scenarioId, required double marginPercent}) =>
      _postSent('/engine/quotes/compare', <String, Object?>{'quotationId': quotationId, 'preview': <String, Object?>{'scenarioId': scenarioId, 'marginPercent': marginPercent}});

  @override
  Future<EngineResponse> setQuoteMargin({required int scenarioId, required double marginPercent}) => _post('/engine/quotes/scenarios/margin', <String, Object?>{'scenarioId': scenarioId, 'marginPercent': marginPercent});

  @override
  Future<EngineResponse> previewQuoteReprice({required int quotationId, required double marginPercent}) =>
      _postSent('/engine/quotes/compare', <String, Object?>{'quotationId': quotationId, 'reprice': <String, Object?>{'marginPercent': marginPercent}});

  @override
  Future<EngineResponse> dropQuoteOption(int scenarioId) => _post('/engine/quotes/scenarios/drop', <String, Object?>{'scenarioId': scenarioId});
  @override
  Future<EngineResponse> askEngine(String path, Map<String, Object?> body) => _postSent(path, body);
  @override
  Future<EngineResponse> tellEngine(String path, Map<String, Object?> body) => _post(path, body);
  @override
  Future<EngineResponse> attention() => _get('/engine/attention');
  @override
  Future<EngineResponse> jobs({String? status}) => _get(status == null ? '/engine/jobs' : '/engine/jobs?status=${Uri.encodeQueryComponent(status)}');
  @override
  Future<EngineResponse> parties({String? role}) => _get(role == null ? '/engine/parties' : '/engine/parties?role=${Uri.encodeQueryComponent(role)}');
  @override
  Future<EngineResponse> revokeShares({required int documentId, String? shareId}) => _post('/engine/shares/revoke', <String, Object?>{'documentId': documentId, if (shareId != null) 'shareId': shareId});

  @override
  Future<EngineResponse> rememberNote({required String text, String kind = 'note', String? aboutKind, int? aboutId}) => _post('/engine/memory', <String, Object?>{'text': text, 'kind': kind, 'channel': 'app', if (aboutKind != null && aboutId != null) ...<String, Object?>{'aboutKind': aboutKind, 'aboutId': aboutId}});

  @override
  Future<List<int>?> messageFile(int messageId, {int? file}) async {
    final r = await client.get(Uri.parse('$baseUrl/engine/inbox/file?messageId=$messageId${file == null ? '' : '&file=$file'}'), headers: _headers()).timeout(timeout);
    return r.statusCode == 200 ? r.bodyBytes : null;
  }

  @override
  Future<EngineResponse> matchMessage({required int messageId, required int partyId}) => _post('/engine/inbox/match', <String, Object?>{'messageId': messageId, 'partyId': partyId});

  @override
  Future<EngineResponse> withdrawMemory({required int memoryId, String? reason}) => _post('/engine/memory/void', <String, Object?>{'memoryId': memoryId, if (reason != null) 'reason': reason});

  @override
  Future<List<int>?> brandLogo() => _bytes('/engine/brand/logo');
  @override
  Future<List<int>?> cardPhoto() => _bytes('/engine/card/photo');
  Future<List<int>?> _bytes(String path) async {
    try {
      final response = await client.get(Uri.parse('$baseUrl$path'), headers: _headers()).timeout(timeout);
      return response.statusCode == 200 && response.bodyBytes.isNotEmpty ? response.bodyBytes : null;
    } catch (_) {
      return null;
    }
  }

  /// One file on its own, sent once.
  Future<EngineResponse> _file(String path, String field, List<int> bytes, String filename, MediaType type, int seconds) async {
    final request = http.MultipartRequest('POST', Uri.parse('$baseUrl$path'))
      ..headers['Authorization'] = 'Bearer $sessionToken'
      ..files.add(http.MultipartFile.fromBytes(field, bytes, filename: filename, contentType: type));
    return _wrap(await http.Response.fromStream(await client.send(request).timeout(Duration(seconds: seconds))));
  }

  @override
  Future<EngineResponse> sendCardPhoto(List<int> jpeg) => _file('/engine/card/photo', 'photo', jpeg, 'card.jpg', MediaType('image', 'jpeg'), 90);
  @override
  Future<EngineResponse> readPriceList(List<int> bytes, String filename) => _file('/engine/price-lists/read', 'list', bytes, filename, MediaType('application', 'octet-stream'), 90);
  @override
  Future<EngineResponse> checkPriceList(Map<String, Object?> list) => _postSent('/engine/price-lists/check', list);

  @override
  Future<EngineResponse> uploadLogo(List<int> bytes, {String filename = 'logo.png', String contentType = 'image/png'}) async {
    if (bytes.isEmpty) return const EngineResponse(422, <String, Object?>{'error': 'invalid_payload', 'message': 'There is no picture to send.'});
    cache?.clear();
    return _file('/engine/brand/logo', 'logo', bytes, filename, MediaType.parse(contentType), 60);
  }

  /// A paper is read before it is answered, so this waits longer than anything else.
  @override
  Future<EngineResponse> sendPaper(List<EngineCaptureFile> pages, {required String idempotencyKey, String? place, String note = '', int? addTo, String? seen, int? paper}) async {
    final request = http.MultipartRequest('POST', Uri.parse('$baseUrl/engine/capture/paper'))
      ..headers['Authorization'] = 'Bearer $sessionToken'
      ..fields.addAll(<String, String>{'idempotency_key': idempotencyKey, if (place != null) 'place': place, if (note.isNotEmpty) 'note': note, if (addTo != null) 'addTo': '$addTo', if (seen != null) 'seen': seen, if (paper != null) 'paper': '$paper'});
    for (final (i, p) in pages.indexed) {
      request.files.add(http.MultipartFile.fromBytes('page${i + 1}', p.bytes, filename: p.filename, contentType: MediaType.parse(p.contentType)));
    }
    cache?.clear();
    return _wrap(await http.Response.fromStream(await client.send(request).timeout(const Duration(seconds: 150))));
  }

  @override
  Future<EngineResponse> fileMessage(int messageId, {int? file}) => _change('POST', '/engine/inbox/paper', <String, Object?>{'messageId': messageId, if (file != null) 'file': file}, wait: const Duration(seconds: 150));

  @override
  Future<EngineResponse> find({String text = '', String? kind, int? party, String? role, bool open = false, int offset = 0}) => _get(Uri(path: '/engine/find', queryParameters: <String, String>{'offset': '$offset', if (text.isNotEmpty) 'text': text, if (kind != null) 'kind': kind, if (party != null) 'party': '$party', if (role != null) 'role': role, if (open) 'open': '1'}).toString());

  @override
  Future<EngineResponse> papers() => _get('/engine/papers');
  @override
  Future<EngineResponse> confirm(int actionId) => _confirm(actionId, const <String, Object?>{});

  @override
  Future<List<int>?> evidencePhoto(int photoId) async {
    final r = await client.get(Uri.parse('$baseUrl/engine/evidence?photoId=$photoId'), headers: _headers()).timeout(timeout);
    return r.statusCode == 200 ? r.bodyBytes : null;
  }

  @override
  Future<EngineResponse> confirmSeen(int actionId, String seen) => _confirm(actionId, <String, Object?>{'seen': seen});

  @override
  Future<EngineResponse> editHeld(int actionId, String seen, Map<String, String> changes) => _post('/actions/$actionId/edit-field', <String, Object?>{
        'seen': seen,
        'changes': <Object?>[for (final c in changes.entries) <String, Object?>{'path': c.key, 'value': c.value}],
      });

  Future<EngineResponse> _confirm(int actionId, Map<String, Object?> sent) async {
    final path = '/actions/$actionId/confirm';
    final first = await _post(path, sent);
    final body = first.body;
    final asked = first.status == 403 && body is Map && body['code'] == 'step_up_required';
    final getPass = stepUpPass;
    if (!asked || getPass == null) return first;
    final pass = await getPass();
    if (pass == null) return first;
    return _postSent(path, sent, stepUp: pass);
  }

  @override
  Future<EngineResponse> reject(int actionId) => _post('/actions/$actionId/reject', <String, Object?>{});

  @override
  Future<EngineResponse> invite(String email, String role, String firstName, String surname) =>
      _post('/team/invite', <String, Object?>{'email': email.trim(), 'role': role, 'firstName': firstName.trim(), 'surname': surname.trim()});

  @override
  Future<EngineResponse> revokeInvitation(int id) => _post('/team/invitations/$id/revoke', <String, Object?>{});

  @override
  Future<EngineResponse> saveWord(String term, String meaning) => _post('/engine/glossary', <String, Object?>{'term': term.trim(), 'meaning': meaning.trim()});

  // Reminders (docs/decisions/reminders.md): recorded at once, never held.
  @override
  Future<EngineResponse> stockItems() => _get('/engine/items?active=true');
  @override
  Future<EngineResponse> stockLedger(int itemId) => _get('/engine/stock/ledger?itemId=$itemId');
  @override
  Future<EngineResponse> countPlan({int? limit}) => _get('/engine/stock/count-plan${limit == null ? '' : '?limit=$limit'}');
  @override
  Future<EngineResponse> calendar({required String from, required String to, String? asOf}) => _get('/engine/calendar?from=$from&to=$to${asOf == null ? '' : '&asOf=$asOf'}');

  static const Set<String> _reminderActions = <String>{'done', 'drop', 'reopen', 'move'};

  @override
  Future<EngineResponse> listReminders({String status = 'open', String? about}) =>
      _get('/engine/reminders?status=${Uri.encodeQueryComponent(status)}${about == null ? '' : '&about=${Uri.encodeQueryComponent(about)}'}');

  @override
  Future<EngineResponse> addReminders(List<Map<String, Object?>> items, {String? said}) => _post('/engine/reminders', <String, Object?>{'items': items, if (said != null) 'said': said, 'channel': 'app'});

  @override
  Future<EngineResponse> reminderAction(int id, String action, {String? dueOn, String? dueTime, String? reason}) {
    if (!_reminderActions.contains(action)) return Future<EngineResponse>.value(_notFound);
    return _post('/engine/reminders/$action', <String, Object?>{'reminderId': id, if (action == 'move') 'dueOn': dueOn,
      if (action == 'move' && dueTime != null) 'dueTime': dueTime, if (reason != null) 'reason': reason});
  }
}
