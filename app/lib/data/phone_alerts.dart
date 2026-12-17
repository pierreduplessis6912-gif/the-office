// Phone alerts for reminders that have a time (docs/decisions/reminders.md, "Alerts on the phone"). The phone's own alarm clock rings at the minute, even when the app is closed; nothing runs on a server. The app does not edit alerts one by one: after it reads the person's open reminders it hands them ALL to the phone to reconcile, so a reminder that was moved, ticked, dropped or added by voice is right with no extra wiring. Pure planning here; the Android part is in phone_alerts_android.dart (a quiet no-op on the web and in tests).
import 'reminders.dart';

/// One alert the phone should have: the reminder's number, the words, and the minute it rings on the business's clock (SAST wall time, no zone).
class PlannedAlert {
  const PlannedAlert({required this.reminderId, required this.title, required this.body, required this.year, required this.month, required this.day, required this.hour, required this.minute});
  final int reminderId;
  final String title;
  final String body;
  final int year, month, day, hour, minute;

  DateTime get wall => DateTime(year, month, day, hour, minute);
}

/// The most alerts the phone is asked to hold at once (the nearest ones); the rest are scheduled the next time the app opens.
const int maxPhoneAlerts = 50;

/// What the phone should ring for: each OPEN reminder with a day AND a time that is still ahead of [now] (the business's wall clock). Soonest first, at most [maxPhoneAlerts]. A reminder with no time is all-day and rings nothing.
List<PlannedAlert> planAlerts(List<Reminder> open, DateTime now) {
  final out = <PlannedAlert>[];
  for (final r in open) {
    if (!r.open || r.dueOn == null || r.dueTime == null) continue;
    final d = DateTime.tryParse(r.dueOn!);
    final t = RegExp(r'^([01]\d|2[0-3]):([0-5]\d)$').firstMatch(r.dueTime!);
    if (d == null || t == null) continue;
    final a = PlannedAlert(
      reminderId: r.id,
      title: r.text,
      body: [whereWords(r), r.dueTime!].join(' · '),
      year: d.year,
      month: d.month,
      day: d.day,
      hour: int.parse(t.group(1)!),
      minute: int.parse(t.group(2)!),
    );
    if (a.wall.isAfter(now)) out.add(a);
  }
  out.sort((x, y) => x.wall.compareTo(y.wall));
  return out.length > maxPhoneAlerts ? out.sublist(0, maxPhoneAlerts) : out;
}

/// The phone's alarm clock, as the app sees it.
abstract class PhoneAlerts {
  /// Make the phone's alerts exactly [planned]: add the missing, replace the changed, remove the rest. Never throws; a phone that cannot (no permission, no alarm service) simply gets none.
  Future<void> reconcile(List<PlannedAlert> planned);
}

/// Where there is no phone alarm (the web, tests, the recorded demo).
class NoPhoneAlerts implements PhoneAlerts {
  const NoPhoneAlerts();
  @override
  Future<void> reconcile(List<PlannedAlert> planned) async {}
}
