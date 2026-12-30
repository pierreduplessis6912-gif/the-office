// The orb's way of asking a page's question (docs/decisions/orb-conversational-bi.md, "The conversational layer"): the sentence goes to the quick interpreter first (POST /engine/interpret, the page as its scope); only when that does not understand it, and the engine can converse, it goes to the conversational layer (POST /engine/converse) with the last few turns of the conversation, which the app holds and the engine never stores. Pinned by app/test/orb_asker_test.dart.
import '../core/orb_answer.dart';
import '../engine/engine_api.dart';
import 'approvable.dart';
import 'orb_reply.dart';
import 'sent_once.dart';

/// An engine that can hold a conversation (the real one over HTTP; the recorded demo cannot, and the orb then says it did not understand).
abstract class Converser {
  Future<EngineResponse> converse(String text, {List<Map<String, Object?>>? history, Map<String, Object?>? scope});
}

/// An engine with one door for whatever is said (POST /engine/ask): it decides itself whether the quick reader or the conversation answers. [previous] is what answered last.
abstract class OfficeAsker {
  Future<EngineResponse> askOffice(String text, {List<Map<String, Object?>>? history, Map<String, Object?>? scope, String? previous, Map<String, Object?>? picking});
}

class OrbAsker {
  OrbAsker._(this.api, this.scope);
  final EngineApi api;
  final Map<String, Object?>? scope;
  /// ONE conversation, wherever it is held (docs/decisions/orb-everywhere.md): what was said on Home is still known on the invoice it led to. The engine is told with every sentence which page the person is on now.
  static final List<Map<String, Object?>> _history = <Map<String, Object?>>[];
  static DateTime _at = DateTime.fromMillisecondsSinceEpoch(0);
  static EngineApi? _of;
  static const int _keep = 6, _clip = 550;

  /// What the engine last answered when the orb could not draw it (for the screen that says it did not catch that); null once an answer was drawn.
  static String? lastNote;
  static const Duration _idle = Duration(minutes: 5);

  /// What was asked and never answered, exactly as it went: said again, it is the same request, however long ago that was, so nothing in it is done twice.
  static ({String sentence, List<Map<String, Object?>> history, Map<String, Object?>? scope, String? previous, Map<String, Object?>? picking})? _unanswered;

  static OrbAsker forPage(EngineApi api, String kind, int id) => OrbAsker._(api, <String, Object?>{'kind': kind, 'id': id});

  /// Whatever page the person is on, as it describes itself; null for the business as a whole.
  static OrbAsker at(EngineApi api, Map<String, Object?>? scope) => OrbAsker._(api, scope);

  /// The business-wide conversation, for questions asked away from any page (the setup card): no page is named.
  static OrbAsker forBusiness(EngineApi api) => OrbAsker._(api, null);

  /// The question that is open ("Which one do you mean?"): whatever is said next may be its answer.
  static Map<String, Object?>? _which;

  Future<OrbAnswer?> ask(String sentence, String? previous) => _ask(sentence, previous);

  Future<OrbAnswer?> _ask(String sentence, String? previous, {Map<String, Object?>? picked}) async {
    final now = DateTime.now();
    if (now.difference(_at) > _idle || !identical(_of, api)) {
      _history.clear();
      _which = null;
    }
    _of = api;
    final door = api;
    final kept = _unanswered?.sentence == sentence ? _unanswered! : (sentence: sentence, history: List<Map<String, Object?>>.of(_history), scope: scope, previous: previous, picking: picked ?? (_which == null ? null : <String, Object?>{'which': _which}));
    _unanswered = null;
    EngineResponse? r;
    try {
      r = door is OfficeAsker ? await (door as OfficeAsker).askOffice(sentence, history: kept.history, scope: kept.scope, previous: kept.previous, picking: kept.picking) : null;
    } on NoAnswer {
      _unanswered = kept;
      rethrow;
    }
    // an engine from before the one door does not know it: the two steps are then taken here, as they were
    if (r == null || r.status == 404 && r.body is Map && (r.body as Map)['message'] == 'There is no such engine route.') r = await api.interpret(sentence, previous: previous, scope: scope);
    final body = r.body;
    lastNote = 'the engine answered ${r.status}${body is Map && body['error'] != null ? ' (${body['error']})' : ''}';
    final conversed = body is Map && (body['layer'] == 'conversation' || body['status'] == 'conversed');
    final notUnderstood = body is Map && body['layer'] == null && r.status == 422 && body is Map && body['error'] == 'not_understood';
    final engine = api;
    OrbAnswer? answer;
    if (notUnderstood && engine is Converser) {
      final x = await (engine as Converser).converse(sentence, history: List<Map<String, Object?>>.of(_history), scope: scope);
      lastNote = 'the engine answered ${x.status} to the longer question';
      answer = parseConverseReply(x.status, x.body);
    } else {
      answer = conversed ? parseConverseReply(r.status, body) : parseOrbReply(r.status, body);
    }
    if (answer != null) lastNote = null;
    final w = answer?.which;
    if (answer != null) _which = w?.token;
    if (answer != null && w != null) answer = answer.copyWith(which: w.going(({int? id, String? newName}) => _ask(newName ?? w.options.firstWhere((o) => o.id == id).name, previous, picked: <String, Object?>{'which': w.token, if (id != null) 'id': id, if (newName != null) 'newName': newName})));
    if (answer != null && answer.held.isNotEmpty) answer = answer.copyWith(approvals: <Approvable>[for (final id in answer.held) Approvable(api, id)]);
    if (answer != null && answer.title != 'Not understood' && answer.title != 'Try again') {
      final said = answer.notes.isNotEmpty ? answer.notes.first : answer.title;
      _history
        ..add(<String, Object?>{'role': 'person', 'text': sentence.length > _clip ? sentence.substring(0, _clip) : sentence})
        ..add(<String, Object?>{'role': 'office', 'text': said.length > _clip ? said.substring(0, _clip) : said});
      while (_history.length > _keep) {
        _history.removeAt(0);
      }
      _at = now;
    }
    return answer;
  }
}
