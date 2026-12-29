// What The Office brings up by itself (docs/decisions/findings.md): at most two things that stand out, each with its figures and the question that shows what is behind it. Worked out by the engine from the records; the app only says it, opens it, or puts it away.
import '../engine/engine_api.dart';
import 'insight.dart';

abstract class FindingsApi {
  /// POST /engine/insight/known: the person knows this one. It is not said again until it is half as much again, or after a quarter of a year.
  Future<EngineResponse> findingKnown(String key);
}

class Finding {
  const Finding({required this.key, required this.says, required this.more, required this.ask});
  final String key, says, more;
  final InsightAsk ask;
}

List<Finding> findingsOf(Object? result) {
  final r = result is Map ? result : const <Object?, Object?>{}, l = r['findings'];
  if (r['measure'] != 'insight_worth_knowing' || l is! List) return const <Finding>[];
  final out = <Finding>[];
  for (final f in l) {
    if (f is! Map || f['key'] is! String || f['says'] is! String) continue;
    final show = f['show'], w = show is Map ? show['with'] : null;
    if (w is! Map) continue;
    out.add(Finding(key: f['key'] as String, says: f['says'] as String, more: f['more'] is String ? f['more'] as String : '', ask: InsightAsk(show['door'] == 'suppliers' ? InsightDoor.suppliers : InsightDoor.ask, <String, String>{for (final e in w.entries) '${e.key}': '${e.value}'})));
  }
  return out;
}

List<Finding> parseFindings(int status, Object? body) => status == 200 && body is Map ? findingsOf(body['result']) : const <Finding>[];
