// The days of a job, counted the way the engine counts them (worker/src/engine/job-days.ts; the same examples pin both): a first day and so many days of work, with Saturdays and Sundays left out unless they are worked. The engine checks what is sent; this only shows the last day while somebody chooses.
import 'package:flutter/foundation.dart' show ChangeNotifier;
import 'package:flutter/widgets.dart' show TextEditingController;

import '../core/plain_words.dart';

String _iso(DateTime d) => '${d.year}-${'${d.month}'.padLeft(2, '0')}-${'${d.day}'.padLeft(2, '0')}';
DateTime _utc(String iso) => DateTime.parse('${iso}T00:00:00Z');   // no clock change can make a day of 23 hours
bool _weekend(DateTime d) => d.weekday > 5;

/// The last day of [count] days of work that begin on [from].
String jobEnd(String from, int count, bool weekends) {
  var d = _utc(from);
  for (var n = 1; n < count;) {
    d = d.add(const Duration(days: 1));
    if (weekends || !_weekend(d)) n++;
  }
  return _iso(d);
}

/// How many days somebody works on it. The first and the last are always worked.
int jobDayCount(String from, String? to, bool weekends) {
  if (to == null || to.compareTo(from) <= 0) return 1;
  final last = _utc(to);
  var n = 1;
  for (var d = _utc(from).add(const Duration(days: 1)); d.isBefore(last); d = d.add(const Duration(days: 1))) {
    if (weekends || !_weekend(d)) n++;
  }
  return n + 1;
}

/// "5 Jan 2027", "5 to 7 Jan 2027", "30 Dec to 4 Jan 2027"; without the year where there is little room.
String jobDaysWords(String from, String? to, {bool year = true}) {
  String short(String iso, int parts) => dayWords(iso).split(' ').take(parts).join(' ');
  final end = year ? 3 : 2;
  if (to == null || to.isEmpty || to == from) return short(from, end);
  final same = from.length == 10 && to.length == 10 && from.substring(0, 7) == to.substring(0, 7);
  return '${short(from, same ? 1 : 2)} to ${short(to, end)}';
}

/// Today as the engine writes a day, on the phone's own calendar.
String todayIso([DateTime? now]) => _iso(now ?? DateTime.now());

/// The days somebody is choosing.
class JobDaysChoice extends ChangeNotifier {
  JobDaysChoice({String? from, String? to, bool weekends = false})
      : first = TextEditingController(text: from ?? ''),
        _weekends = weekends,
        _count = from == null || from.isEmpty ? 1 : jobDayCount(from, to, weekends),
        _kept = to {
    _from = first.text;
    first.addListener(_moved);
  }

  static const int most = 60;
  final TextEditingController first;
  int _count;
  bool _weekends;
  String _from = '';

  /// The last day it was opened with, until something is changed: it may be a Saturday somebody chose.
  String? _kept;

  int get count => _count;
  bool get weekends => _weekends;
  bool get chosen => DateTime.tryParse(first.text) != null;

  /// Null when it takes a day, or no day was chosen.
  String? get last => !chosen || _count < 2 ? null : _kept ?? jobEnd(first.text, _count, _weekends);

  /// A Saturday or a Sunday lies in it: then it matters whether they are worked.
  bool get touchesWeekend => chosen && _count > 1 && jobEnd(first.text, _count, true) != jobEnd(first.text, _count, false);

  void _moved() {
    if (first.text == _from) return;
    _from = first.text;
    _changed();
  }

  void _changed() {
    _kept = null;
    notifyListeners();
  }

  void step(int by) {
    final to = (_count + by).clamp(1, most);
    if (to == _count) return;
    _count = to;
    _changed();
  }

  set weekends(bool v) {
    _weekends = v;
    _changed();
  }

  /// For a job that is being made: what was not chosen is left out.
  Map<String, Object?> get made => <String, Object?>{if (chosen) 'scheduledOn': first.text, if (last != null) 'endsOn': last, if (last != null && _weekends && touchesWeekend) 'weekends': true};

  /// For a job that is moved: one day, or none, is said as such.
  Map<String, Object?> get moved => <String, Object?>{'scheduledOn': chosen ? first.text : null, if (chosen) 'endsOn': last, if (last != null && _weekends && touchesWeekend) 'weekends': true};

  @override
  void dispose() {
    first.dispose();
    super.dispose();
  }
}
