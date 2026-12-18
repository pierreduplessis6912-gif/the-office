// A reminder the engine offers about an item that needs attention (R5, docs/decisions/reminders.md): tomorrow at 09:00, about the invoice, bill or job. It is only an OFFER; the tap is the ordinary add-a-reminder act.
Map<String, Object?>? _map(Object? v) => v is Map<String, Object?> ? v : (v is Map ? v.cast<String, Object?>() : null);
String? _text(Object? v) => v is String && v.trim().isNotEmpty ? v.trim() : null;
int? _int(Object? v) => v is int ? v : (v is num ? v.toInt() : null);

class ReminderOffer {
  const ReminderOffer({required this.text, required this.aboutKind, required this.aboutId, required this.dueOn, required this.dueTime});
  final String text;
  final String aboutKind;
  final int aboutId;
  final String dueOn;
  final String dueTime;

  /// The item the reminder is added with (POST /engine/reminders).
  Map<String, Object?> get item => <String, Object?>{'text': text, 'dueOn': dueOn, 'dueTime': dueTime, 'about': <String, Object?>{'kind': aboutKind, 'id': aboutId}};
}

ReminderOffer? parseReminderOffer(Object? v) {
  final m = _map(v);
  final about = m == null ? null : _map(m['about']);
  final text = m == null ? null : _text(m['text']);
  final id = about == null ? null : _int(about['id']);
  final kind = about == null ? null : _text(about['kind']);
  final day = m == null ? null : _text(m['dueOn']);
  final time = m == null ? null : _text(m['dueTime']);
  if (text == null || id == null || kind == null || day == null || time == null) return null;
  return ReminderOffer(text: text, aboutKind: kind, aboutId: id, dueOn: day, dueTime: time);
}

