// Reminders (docs/decisions/reminders.md): what a person says they need to do. The engine keeps them, works out which are late and where each belongs; this file only reads what the engine sent and says it in words. Nothing is worked out here except how a day is put into words ("Tomorrow", "3 days late").
import '../core/orb_answer.dart';
import '../engine/engine_api.dart';

Map<String, Object?>? _map(Object? v) => v is Map<String, Object?> ? v : (v is Map ? v.cast<String, Object?>() : null);

/// An engine that keeps reminders (the real one over HTTP; the recorded demo does not).
abstract class RemindersApi {
  /// GET /engine/reminders. [status] is open, done, dropped or any; [about] is "kind:id" (or "page:key") to list one record's own.
  Future<EngineResponse> listReminders({String status = 'open', String? about});

  /// POST /engine/reminders: one or several, all or none. Each item is {text, dueOn?, dueTime? (HH:MM, with a day), about?: {kind, id | key}}. Recorded at once; never held.
  Future<EngineResponse> addReminders(List<Map<String, Object?>> items, {String? said});

  /// POST /engine/reminders/{done,drop,reopen,move}: [action] is done, drop, reopen or move.
  Future<EngineResponse> reminderAction(int id, String action, {String? dueOn, String? dueTime, String? reason});
}

class Reminder {
  const Reminder({required this.id, required this.text, this.dueOn, this.dueTime, this.overdue = false, this.aboutKind, this.aboutId, this.aboutKey, this.aboutLabel, this.status = 'open', this.said});
  final int id;
  final String text;
  final String? dueOn;

  /// The clock time (HH:MM, 24-hour) when one was set; null means all-day.
  final String? dueTime;
  final bool overdue;
  final String? aboutKind;
  final int? aboutId;
  final String? aboutKey;
  final String? aboutLabel;
  final String status;
  final String? said;

  bool get open => status == 'open';
}

class RemindersData {
  const RemindersData({required this.reminders, this.open = 0, this.dueNow = 0, this.undated = 0});
  final List<Reminder> reminders;

  /// The counts the engine worked out for everything this person may see, whatever was asked for.
  final int open;
  final int dueNow;
  final int undated;
}

Reminder? _reminder(Object? v) {
  final m = _map(v);
  if (m == null || m['id'] is! int || m['text'] is! String) return null;
  final about = _map(m['about']);
  return Reminder(
    id: m['id'] as int,
    text: m['text'] as String,
    dueOn: m['dueOn'] is String ? m['dueOn'] as String : null,
    dueTime: m['dueTime'] is String ? m['dueTime'] as String : null,
    overdue: m['overdue'] == true,
    aboutKind: about == null ? null : about['kind'] as String?,
    aboutId: about == null ? null : (about['id'] is int ? about['id'] as int : null),
    aboutKey: about == null ? null : (about['key'] is String ? about['key'] as String : null),
    aboutLabel: m['aboutLabel'] is String ? m['aboutLabel'] as String : null,
    status: m['status'] is String ? m['status'] as String : 'open',
    said: m['said'] is String ? m['said'] as String : null,
  );
}

List<Reminder> _list(Object? v) => <Reminder>[
      if (v is List)
        for (final x in v)
          if (_reminder(x) != null) _reminder(x)!,
    ];

/// GET /engine/reminders, or an answer that carries the same result. Anything unreadable gives null, so a page says it could not load rather than showing a list that is not true.
RemindersData? parseReminders(int status, Object? body) {
  final b = _map(body);
  if (status != 200 || b == null || b['status'] != 'ok') return null;
  final r = _map(b['result']);
  if (r == null || r['reminders'] is! List) return null;
  final c = _map(r['counts']);
  int n(String k) => c != null && c[k] is int ? c[k] as int : 0;
  final list = _list(r['reminders']);
  return RemindersData(reminders: list, open: c == null ? list.where((x) => x.open).length : n('open'), dueNow: n('dueNow'), undated: n('undated'));
}

const List<String> _weekdays = <String>['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const List<String> _months = <String>['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/// A day in words, from today: "Today", "Tomorrow", "Fri", "19 Dec", "1 day late", "3 days late". Null when there is no day.
String? dueWords(String? dueOn, DateTime today) {
  if (dueOn == null) return null;
  final d = DateTime.tryParse(dueOn);
  if (d == null) return null;
  final days = DateTime.utc(d.year, d.month, d.day).difference(DateTime.utc(today.year, today.month, today.day)).inDays;
  if (days < 0) return days == -1 ? '1 day late' : '${-days} days late';
  if (days == 0) return 'Today';
  if (days == 1) return 'Tomorrow';
  if (days < 7) return _weekdays[d.weekday - 1];
  return '${d.day} ${_months[d.month - 1]}';
}

/// The day and, when there is one, the time: "Tomorrow, 08:30", "Fri", "3 days late". Null when there is no day.
String? whenWords(String? dueOn, String? dueTime, DateTime today) {
  final d = dueWords(dueOn, today);
  if (d == null) return null;
  return dueTime == null || d.endsWith('late') ? d : '$d, $dueTime';
}

/// Where a reminder lives, in a few words: the record or page it is about, or "General".
String whereWords(Reminder r) => r.aboutLabel ?? (r.aboutKind == null ? 'General' : 'Kept with a record');

/// What the orb says for a reminder answer: "reminders_added" (one sentence made one or several) or "reminders" (what is to be done). Null for anything else.
OrbAnswer? parseReminderAnswer(Map<String, Object?> r, DateTime today) {
  final measure = r['measure'];
  if (measure != 'reminders_added' && measure != 'reminders') return null;
  final list = _list(r['reminders']);
  final rows = <AnswerRow>[
    for (final x in list)
      AnswerRow(x.text, [whereWords(x), if (whenWords(x.dueOn, x.dueTime, today) != null) whenWords(x.dueOn, x.dueTime, today)!].join(' · ')),
  ];
  if (measure == 'reminders_added') {
    final n = list.length;
    return OrbAnswer('Added to your list', <AnswerView>[AnswerView(n == 1 ? 'Reminder' : 'Reminders', n == 1 ? 'One reminder' : '$n reminders', rows)], const <String>[],
        footer: 'Kept as you said it. Tick it off, drop it or move its day any time from your To do list.');
  }
  if (list.isEmpty) return const OrbAnswer('Your list', <AnswerView>[], <String>['Nothing is on your list.']);
  return OrbAnswer('What you need to do', <AnswerView>[AnswerView('To do', list.length == 1 ? 'One thing' : '${list.length} things', rows)], const <String>[], footer: 'From your reminders. Nothing was recorded.');
}
