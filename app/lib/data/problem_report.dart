// When something breaks on somebody's phone, it says so itself (docs/decisions/reliability.md, section 3). What is sent: the KIND of error, which page it was on, which build, and which lines of our own code it came through. Never the
// error's own words: they can hold a name or an amount. A dropped connection is not a break. The same break is sent once in a run of the app, and what cannot be sent yet waits for the next one that can.
import 'dart:async';

import 'package:flutter/foundation.dart';

import '../core/app_build.dart';
import '../engine/engine_api.dart';
import 'sent_once.dart';

/// An engine that takes a report of something that broke (the real one over HTTP).
abstract class ProblemsApi {
  Future<EngineResponse> reportProblem(Map<String, Object?> report);
}

class ProblemReports {
  ProblemReports();
  static final ProblemReports instance = ProblemReports();

  ProblemsApi? _api;
  final Set<String> _seen = <String>{};
  final List<Map<String, Object?>> _waiting = <Map<String, Object?>>[];
  bool _sending = false;
  static const int _most = 20;
  static final RegExp _frame = RegExp(r'^#\d+\s+.+ \((package|dart):[^)]+\)$');

  /// Somebody is signed in: reports can go.
  set api(ProblemsApi? to) {
    _api = to;
    unawaited(_send());
  }

  @visibleForTesting
  List<Map<String, Object?>> get waiting => _waiting;

  void saw(Object error, StackTrace? stack, {String? page}) {
    if (error is NoAnswer || error is TimeoutException || RegExp('SocketException|ClientException|HandshakeException').hasMatch('${error.runtimeType}')) return;
    final frames = <String>[for (final l in '${stack ?? ''}'.split('\n')) if (_frame.hasMatch(l.trim())) l.trim()].take(12).toList();
    // the one break whose words are always the framework's own: something does not fit on the screen
    final what = '$error'.contains(' overflowed by ') ? 'Does not fit the screen' : '${error.runtimeType}';
    if (_seen.length >= _most || !_seen.add('$what|$page|${frames.take(3).join('|')}')) return;
    _waiting.add(<String, Object?>{'what': what, if (page != null) 'page': page, 'build': '$appBuild', 'frames': frames});
    unawaited(_send());
  }

  Future<void> _send() async {
    final api = _api;
    if (api == null || _sending) return;
    _sending = true;
    try {
      while (_waiting.isNotEmpty) {
        await api.reportProblem(_waiting.first);
        _waiting.removeAt(0);
      }
    } catch (_) {
      // no connection: it waits. A report that fails must never become a problem of its own
    } finally {
      _sending = false;
    }
  }
}
