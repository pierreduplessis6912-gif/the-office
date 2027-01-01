// What a person says is wrong (docs/decisions/reliability.md, "A fault, reported by a person"), and what the app knew at that moment: the pages they came through and what the server last refused, with its reason. Kept in memory only, and it leaves the phone only inside a report the person sends.
import '../core/app_build.dart';
import '../engine/engine_api.dart' show EngineResponse;

/// An engine that takes such a report (the real one over HTTP).
abstract class FaultsApi {
  Future<EngineResponse> sendFault(Map<String, Object?> report);
  Future<EngineResponse> faults();
  Future<EngineResponse> faultPicture(int id);
  Future<EngineResponse> faultState(int id, String state);
}

class LastSteps {
  LastSteps({this.clock = DateTime.now});
  static final LastSteps instance = LastSteps();
  final DateTime Function() clock;
  final List<String> steps = <String>[], refused = <String>[];

  String _now() {
    final d = clock();
    return '${'${d.hour}'.padLeft(2, '0')}:${'${d.minute}'.padLeft(2, '0')}:${'${d.second}'.padLeft(2, '0')}';
  }

  String? _last;
  void page(String label) {
    if (label == _last) return;
    _last = label;
    _keep(steps, '${_now()} $label', 12);
  }

  /// The address without what was asked for (a search can hold a name), and the server's own words.
  void answer(String method, String path, int status, Object? body) {
    if (status < 400) return;
    final why = body is Map && body['message'] is String ? body['message'] as String : body is Map && body['error'] is String ? body['error'] as String : '';
    _keep(refused, '${_now()} $method $path: $status${why.isEmpty ? '' : ', $why'}', 5);
  }

  void clear() {
    steps.clear();
    refused.clear();
    _last = null;
  }

  static void _keep(List<String> list, String line, int most) {
    list.add(line);
    if (list.length > most) list.removeAt(0);
  }

  Map<String, Object?> facts(String? page) => <String, Object?>{if (page != null) 'page': page, 'build': '$appBuild', 'steps': <String>[...steps], 'refused': <String>[...refused]};
}

class SentFault {
  const SentFault({required this.id, required this.on, required this.words, required this.page, required this.state, required this.picture, required this.by, required this.steps, required this.refused});
  final int id;
  final String on, words, page, state, by;
  final bool picture;
  final List<String> steps, refused;

  /// In words, to hand to whoever fixes it.
  String get told => <String>[
        words.isEmpty ? 'Something is wrong on this page.' : words,
        if (page.isNotEmpty) 'Page: $page',
        if (refused.isNotEmpty) 'The server said:\n${refused.join('\n')}',
        if (steps.isNotEmpty) 'Before it:\n${steps.join('\n')}',
      ].join('\n\n');
}

String faultStateWords(String s) => switch (s) { 'doing' => 'Being fixed', 'fixed' => 'Fixed', _ => 'New' };

({List<SentFault> all, bool mayChange})? parseFaults(int status, Object? body) {
  final r = status == 200 && body is Map ? body['result'] : null;
  if (r is! Map || r['reports'] is! List) return null;
  String t(Object? v) => v is String ? v : '';
  List<String> l(Object? v) => <String>[for (final x in v is List ? v : const <Object?>[]) if (x is String) x];
  return (
    mayChange: r['mayChange'] == true,
    all: <SentFault>[
      for (final x in r['reports'] as List)
        if (x is Map && x['id'] is int)
          () {
            final f = x['facts'] is Map ? x['facts'] as Map : const <String, Object?>{};
            return SentFault(id: x['id'] as int, on: t(x['at']).split('T').first, words: t(x['words']), page: t(f['page']), state: t(x['state']), picture: x['picture'] == true, by: x['mine'] == true ? '' : t(x['by']), steps: l(f['steps']), refused: l(f['refused']));
          }(),
    ],
  );
}
