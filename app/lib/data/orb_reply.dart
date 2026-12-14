// Reads the engine's answer to a sentence asked from a page (POST /engine/interpret with the page's scope) into what the orb draws. Pinned by app/test/orb_reply_test.dart. The margin answer is drawn as figures with their sources; any other answer is shown as the engine's own words; a refusal is said plainly. Nothing is worked out here and nothing is recorded.
import '../core/orb_answer.dart';
import 'business_answers.dart';
import 'margin_answer.dart';

Map<String, Object?>? _map(Object? v) => v is Map<String, Object?> ? v : (v is Map ? v.cast<String, Object?>() : null);

OrbAnswer? parseOrbReply(int status, Object? body) {
  final a = _read(status, body);
  final u = _map(_map(body)?['understood']);
  final cap = u == null ? null : u['capability'];
  return a == null || cap is! String ? a : OrbAnswer(a.title, a.views, a.notes, capability: cap);
}

OrbAnswer? _read(int status, Object? body) {
  final b = _map(body);
  if (b == null) return null;
  if (status == 409 && b['error'] == 'needs_page') return OrbAnswer('Open a page first', const <AnswerView>[], <String>['${b['message'] ?? 'Open the invoice or the job you mean, and ask again from there.'}']);
  if (status == 422 && b['error'] == 'not_understood') return OrbAnswer('Not understood', const <AnswerView>[], <String>['${b['message'] ?? 'I did not understand that. Nothing was done.'}']);
  if (status != 200 || b['status'] != 'ok') return null;
  final understood = _map(b['understood']);
  final r = _map(b['result']);
  if ((understood != null && understood['capability'] == 'reports.margin') || (r != null && r['measure'] == 'job_margin')) return parseMargin(status, body);
  final cap = understood == null ? null : understood['capability'];
  if (r != null) {
    switch (cap) {
      case 'reports.aged_receivables': return parseAged(r, owed: true);
      case 'reports.aged_payables': return parseAged(r, owed: false);
      case 'reports.job_profit': return parseJobProfit(r);
      case 'reports.change': return parseChange(r);
      case 'reports.monthly': return parseMonthly(r);
    }
  }
  final told = _map(b['told']);
  final words = told == null ? null : told['text'];
  if (words is String && words.trim().isNotEmpty) return OrbAnswer('Answer', const <AnswerView>[], <String>[words]);
  return OrbAnswer('Answer', const <AnswerView>[], const <String>['The engine has answered, but this screen cannot draw that kind of answer yet. Nothing has been recorded.']);
}
