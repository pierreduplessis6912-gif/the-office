// What the customer said of finished work, whether it may be shown, and the words for a post (docs/decisions/sign-off.md), as the engine says it.
import '../engine/engine_api.dart';

abstract class SignOffApi {
  /// GET /engine/jobs/signoff.
  Future<EngineResponse> jobSignOff(int jobId);

  /// POST /engine/jobs/show {jobId, allowed} or {jobId, where, photoIds}: the member's own word, or where a post went.
  Future<EngineResponse> jobShow(Map<String, Object?> body);
}

class SignOff {
  const SignOff({required this.jobId, required this.done, required this.customer, required this.sendWith, required this.signedBy, required this.signedOn, required this.problems, required this.show, required this.showOn, required this.showByCustomer, required this.shown, required this.reviewLink, required this.business, required this.before, required this.after, required this.words, this.shorts = const <String>[]});
  final int jobId;
  final bool done;

  /// The paper whose link leads to the page; null when the job has none that stands.
  final int? sendWith;
  final String customer, business;
  final String? signedBy, signedOn, showOn, reviewLink;
  final List<String> words;

  /// The few words on the picture of a status, one for each of [words].
  final List<String> shorts;

  /// What they said is not right, with the photo they added.
  final List<({String note, int? photo})> problems;

  /// May the photos be shown: null while nobody said.
  final bool? show;
  final bool showByCustomer;
  final List<({String where, String on})> shown;
  final List<int> before, after;
}

SignOff? parseSignOff(int status, Object? body) {
  final r = status == 200 && body is Map ? body['result'] : null;
  if (r is! Map || r['jobId'] is! int || r['words'] is! List) return null;
  String? text(Object? v) => v is String && v.isNotEmpty ? v : null;
  List<int> ids(Object? v) => <int>[if (v is List) for (final x in v) if (x is int) x];
  return SignOff(
    jobId: r['jobId'] as int,
    done: r['done'] == true,
    customer: text(r['customer']) ?? 'The customer',
    sendWith: r['sendWith'] is int ? r['sendWith'] as int : null,
    signedBy: text(r['signedBy']),
    signedOn: text(r['signedOn']),
    problems: <({String note, int? photo})>[if (r['problems'] is List) for (final p in r['problems'] as List<Object?>) if (p is Map && text(p['note']) != null) (note: p['note'] as String, photo: p['photoId'] is int ? p['photoId'] as int : null)],
    show: r['show'] is bool ? r['show'] as bool : null,
    showOn: text(r['showOn']),
    showByCustomer: r['showBy'] == 'customer',
    shown: <({String where, String on})>[if (r['shown'] is List) for (final s in r['shown'] as List<Object?>) if (s is Map && text(s['where']) != null) (where: s['where'] as String, on: '${s['on'] ?? ''}')],
    reviewLink: text(r['reviewLink']),
    business: text(r['business']) ?? '',
    before: ids(r['before']),
    after: ids(r['after']),
    words: <String>[for (final w in r['words'] as List<Object?>) if (w is String) w],
    shorts: <String>[if (r['shorts'] is List) for (final w in r['shorts'] as List<Object?>) if (w is String) w],
  );
}
