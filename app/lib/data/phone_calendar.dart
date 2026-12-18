// Reminders with a time, written into the PHONE'S OWN calendar as events (docs/decisions/reminders.md, "Alerts on the phone"), so they show in the calendar app the person already uses and can be shared from there. The alerts themselves are the phone's scheduled notifications (phone_alerts.dart); these events carry no alert of their own, so nothing rings twice.
// The same shape as the alerts: the app hands over what SHOULD exist, and the phone's calendar is made to match it. Only events this app wrote are ever changed or removed (their ids are remembered); the person's own events are never touched.
import 'phone_alerts.dart';

/// An event this app wrote: the phone's id for it, and what it was written as (so a moved or renamed reminder is noticed).
class MirroredEvent {
  const MirroredEvent({required this.reminderId, required this.eventId, required this.key});
  final int reminderId;
  final String eventId;
  final String key;

  Map<String, Object?> toJson() => <String, Object?>{'r': reminderId, 'e': eventId, 'k': key};

  static MirroredEvent? fromJson(Object? v) {
    if (v is! Map) return null;
    final r = v['r'], e = v['e'], k = v['k'];
    return r is int && e is String && k is String ? MirroredEvent(reminderId: r, eventId: e, key: k) : null;
  }
}

/// What an alert is written as: its minute and its words. A change in either means the event is replaced.
String mirrorKey(PlannedAlert a) => '${a.wall.toIso8601String()}|${a.title}';

/// What has to change so the phone's calendar matches [planned]: the events written before that are no longer wanted or are out of date ([remove]) and the alerts that have no up-to-date event ([add]). Pure; the phone does the doing.
({List<MirroredEvent> remove, List<PlannedAlert> add}) diffMirror(List<MirroredEvent> written, List<PlannedAlert> planned) {
  final byId = <int, MirroredEvent>{for (final w in written) w.reminderId: w};
  final wanted = <int>{for (final p in planned) p.reminderId};
  final remove = <MirroredEvent>[for (final w in written) if (!wanted.contains(w.reminderId) || mirrorKey(planned.firstWhere((p) => p.reminderId == w.reminderId)) != w.key) w];
  final removed = <int>{for (final w in remove) w.reminderId};
  final add = <PlannedAlert>[for (final p in planned) if (!byId.containsKey(p.reminderId) || removed.contains(p.reminderId)) p];
  return (remove: remove, add: add);
}

/// The phone's calendar, as the app sees it.
abstract class PhoneCalendar {
  /// Make the events this app wrote match [planned]. Never throws; a phone that cannot (no permission, no calendar) simply gets none, and the reminder is still on the list and in the app's own calendar.
  Future<void> reconcile(List<PlannedAlert> planned);

  /// What the last reconcile did, in plain words (shown at the foot of the To do page so a calendar that stays empty can say why); null where there is no phone calendar.
  String? get note;
}

/// Where there is no phone calendar (the web, tests, the recorded demo).
class NoPhoneCalendar implements PhoneCalendar {
  const NoPhoneCalendar();
  @override
  String? get note => null;
  @override
  Future<void> reconcile(List<PlannedAlert> planned) async {}
}
