// One thing said to the orb: when it is over, and which words count (docs/decisions/orb-hearing.md). Knows nothing about the plugin, so it is tested on its own; the phone's recogniser is speech_input_device.dart.
import 'dart:async';

/// How long the orb waits. The plugin's own two timers are not used: in the version the app is built with, each keeps shrinking while a person talks and ends a longer message early.
class HearingTimes {
  const HearingTimes({this.start = const Duration(seconds: 6), this.pause = const Duration(seconds: 2), this.longest = const Duration(minutes: 2), this.settle = const Duration(milliseconds: 700)});

  /// Nothing said at all yet.
  final Duration start;

  /// Quiet after the last new word.
  final Duration pause;
  final Duration longest;

  /// After the microphone closes, for the recogniser's last and best version of the words.
  final Duration settle;
}

class OneUtterance {
  OneUtterance({required this.onEnough, this.times = const HearingTimes()}) {
    _quiet = Timer(times.start, _enough);
    _cap = Timer(times.longest, _enough);
  }

  /// Close the microphone: the person has stopped, or has talked for as long as is allowed.
  final void Function() onEnough;
  final HearingTimes times;
  final Completer<String?> _done = Completer<String?>();
  Timer? _quiet, _cap, _settling;
  String _words = '';

  Future<String?> get words => _done.future;
  bool get over => _done.isCompleted;

  /// What the recogniser makes of it so far. An empty version never wipes out words already heard.
  void heard(String words, {bool last = false}) {
    if (over) return;
    final now = words.trim();
    if (now.isNotEmpty && now != _words) {
      _words = now;
      if (_settling == null) {
        _quiet?.cancel();
        _quiet = Timer(times.pause, _enough);
      }
    }
    if (last) finish();
  }

  /// The microphone is closed: wait a moment for the last version, then go on with what there is.
  void closing() {
    if (over || _settling != null) return;
    _quiet?.cancel();
    _settling = Timer(times.settle, finish);
  }

  void _enough() {
    if (over || _settling != null) return;
    closing();
    onEnough();
  }

  void finish() {
    if (over) return;
    _quiet?.cancel();
    _cap?.cancel();
    _settling?.cancel();
    _done.complete(_words.isEmpty ? null : _words);
  }
}

/// The language to listen for: [wanted] (such as en_ZA) when the phone speaks the same language and its recogniser has it; otherwise null, the phone's own choice. A phone set to Afrikaans is never made to listen in English.
String? languageFor(String wanted, {required String phoneLanguage, required Iterable<String> available}) {
  String plain(String id) => id.replaceAll('-', '_').toLowerCase();
  final want = plain(wanted);
  if (want.split('_').first != phoneLanguage.toLowerCase()) return null;
  for (final id in available) {
    if (plain(id) == want) return id;
  }
  return null;
}
