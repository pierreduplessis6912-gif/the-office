// The calendar (docs/decisions/reminders.md, "The calendar"): LOOK ONLY. The engine works out what falls on each day for what this person may see; this file reads that and says it in words. Nothing is changed from here.
import '../engine/engine_api.dart';

Map<String, Object?>? _map(Object? v) => v is Map<String, Object?> ? v : (v is Map ? v.cast<String, Object?>() : null);

/// An engine that can say what falls on each day (the real one over HTTP; the recorded demo does not).
abstract class CalendarApi {
  /// GET /engine/calendar. [from] and [to] are YYYY-MM-DD, at most 62 days apart. [asOf] is the person's own date.
  Future<EngineResponse> calendar({required String from, required String to, String? asOf});
}

/// What kind of thing it is; the page shows each in its own quiet way.
enum CalendarKind { reminder, job, invoiceDue, billDue }

class CalendarEntry {
  const CalendarEntry({required this.kind, required this.day, required this.title, this.time, this.label, this.isLate = false, this.amountMinor, this.refKind, this.refId});
  final CalendarKind kind;
  final String day;

  /// HH:MM, or null for all day.
  final String? time;
  final String title;
  final String? label;
  final bool isLate;
  final int? amountMinor;

  /// The record it is about (a document, a job, a reminder), as the engine names it.
  final String? refKind;
  final int? refId;
}

CalendarKind? _kind(Object? v) => switch (v) {
      'reminder' => CalendarKind.reminder,
      'job' => CalendarKind.job,
      'invoice_due' => CalendarKind.invoiceDue,
      'bill_due' => CalendarKind.billDue,
      _ => null,
    };

/// GET /engine/calendar. Anything unreadable gives null, so the page says it could not load rather than showing days that are not true.
List<CalendarEntry>? parseCalendar(int status, Object? body) {
  final b = _map(body);
  if (status != 200 || b == null || b['status'] != 'ok') return null;
  final r = _map(b['result']);
  if (r == null || r['entries'] is! List) return null;
  final out = <CalendarEntry>[];
  for (final x in r['entries'] as List) {
    final m = _map(x);
    final k = m == null ? null : _kind(m['kind']);
    if (m == null || k == null || m['day'] is! String || m['title'] is! String) continue;
    out.add(CalendarEntry(
      kind: k,
      day: m['day'] as String,
      title: m['title'] as String,
      time: m['time'] is String ? m['time'] as String : null,
      label: m['label'] is String ? m['label'] as String : null,
      isLate: m['late'] == true,
      amountMinor: m['amountMinor'] is int ? m['amountMinor'] as int : null,
      refKind: _map(m['ref'])?['kind'] is String ? _map(m['ref'])!['kind'] as String : null,
      refId: _map(m['ref'])?['id'] is int ? _map(m['ref'])!['id'] as int : null,
    ));
  }
  return out;
}

/// "R 1 200,00" from cents, the way the rest of the app writes money.
String randWords(int minor) {
  final neg = minor < 0;
  final abs = minor.abs();
  final whole = (abs ~/ 100).toString();
  final grouped = whole.replaceAllMapped(RegExp(r'\B(?=(\d{3})+(?!\d))'), (_) => ' ');
  return '${neg ? '-' : ''}R $grouped,${(abs % 100).toString().padLeft(2, '0')}';
}
