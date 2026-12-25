// A connection that drops must never do something twice, and never leave the person guessing (docs/decisions/reliability.md, section 1 and 2). Whatever is sent carries a key; when no answer comes it is sent again with the SAME key,
// which the engine answers without doing it again (worker/src/sent-once.ts). If there is still no answer the key is remembered, so that the person's own "try again" is the same request too.
import 'dart:async';
import 'dart:convert';
import 'dart:math';

import 'package:crypto/crypto.dart';
import 'package:http/http.dart' as http;

/// No answer came, after trying again. [maybe]: it may have arrived all the same; otherwise it never left the phone.
class NoAnswer implements Exception {
  const NoAnswer({required this.maybe});
  final bool maybe;
  @override
  String toString() => maybe ? 'the connection dropped before an answer came' : 'there is no connection';
}

/// What to say when something did not get through. [other] is said for anything that is not the connection.
String noAnswerWords(Object error, {required String other}) => error is! NoAnswer
    ? other
    : error.maybe
        ? 'The connection dropped before I got an answer. Try again as it is: it will not be done twice.'
        : 'There is no connection, so nothing was sent. Try again when you have signal.';

typedef SendWithKey = Future<http.Response> Function(String key, Duration wait);

class _Open {
  _Open(this.key, this.at);
  final String key;
  final DateTime at;
}

class SentOnce {
  SentOnce({Future<void> Function(Duration)? pause, DateTime Function()? clock})
      : _pause = pause ?? ((d) => Future<void>.delayed(d)),
        _clock = clock ?? DateTime.now;
  final Future<void> Function(Duration) _pause;
  final DateTime Function() _clock;

  /// What was sent and not yet answered, by what it says. Two taps on one button are one request.
  final Map<String, _Open> _open = <String, _Open>{};
  static const Duration _remember = Duration(hours: 1), _wait = Duration(seconds: 10);
  static const List<Duration> _lost = <Duration>[Duration(seconds: 1), Duration(seconds: 2)];
  static const List<Duration> _busy = <Duration>[Duration(seconds: 1), Duration(seconds: 2), Duration(seconds: 4), Duration(seconds: 6)];
  static final Random _dice = Random.secure();

  static String _newKey() => base64Url.encode(List<int>.generate(18, (_) => _dice.nextInt(256)));

  /// [what]: the address and the exact words. [first]: how long the first try may take.
  Future<http.Response> send(String what, Duration first, SendWithKey sender) async {
    final said = sha256.convert(utf8.encode(what)).toString(), now = _clock();
    _open.removeWhere((_, o) => now.difference(o.at) > _remember);
    final before = _open[said], mine = _open[said] = before ?? _Open(_newKey(), now);
    var maybe = before != null, lost = 0, busy = 0, wait = first;
    while (true) {
      Duration? again;
      try {
        final r = await sender(mine.key, wait);
        if (_working(r)) {
          maybe = true;
          again = busy < _busy.length ? _busy[busy++] : null;
        } else if (_fromUs(r)) {
          _open.remove(said);
          return r;
        } else {
          maybe = true;
          again = lost < _lost.length ? _lost[lost++] : null;
        }
      } on Exception catch (e) {
        if (!_neverLeft(e)) maybe = true;
        again = lost < _lost.length ? _lost[lost++] : null;
      }
      if (again == null) {
        if (!maybe) _open.remove(said);
        throw NoAnswer(maybe: maybe);
      }
      await _pause(again);
      wait = _wait;
    }
  }

  /// The engine is still busy with the first one.
  static bool _working(http.Response r) => r.statusCode == 409 && r.body.contains('"still_processing"');

  /// An answer of the engine's own, whatever it says. A page of the network in between (502 to 599, not JSON) is no answer.
  static bool _fromUs(http.Response r) => r.statusCode < 502 || r.body.trimLeft().startsWith('{');

  /// The phone could not even find or reach the address, so nothing arrived.
  static bool _neverLeft(Exception e) => RegExp('Failed host lookup|Network is unreachable|No route to host|Connection refused').hasMatch(e.toString());
}
