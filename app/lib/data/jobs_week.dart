// The week, who is where (docs/decisions/jobs-week.md), as the engine says it; and where a job would come to lie when it is slid there. The engine decides what is recorded.
import '../engine/engine_api.dart';

class WeekDay {
  const WeekDay({required this.on, this.maxC, this.workMm, this.sky});
  final String on;
  final int? maxC;

  /// The rain while people work outside; null when it is not known.
  final double? workMm;
  final String? sky;
}

class WeekJob {
  const WeekJob({required this.id, required this.customer, required this.what, required this.assigneeId, required this.days, required this.weekends, required this.outside});
  final int id;
  final String customer, what;
  final int? assigneeId;
  final List<String> days;
  final bool weekends, outside;
  int get takes => days.isEmpty ? 1 : days.length;
}

class WeekPerson {
  const WeekPerson(this.id, this.name, this.off);

  /// Null: nobody yet.
  final int? id;
  final String name;
  final Set<String> off;
}

class JobsWeek {
  const JobsWeek({required this.from, required this.today, required this.days, required this.people, required this.jobs, required this.noDay, required this.more});
  final String from, today;
  final List<WeekDay> days;
  final List<WeekPerson> people;
  final List<WeekJob> jobs, noDay;
  final int more;
}

final RegExp _day = RegExp(r'^\d{4}-\d{2}-\d{2}$');
JobsWeek? parseJobsWeek(int status, Object? body) {
  final r = status == 200 && body is Map ? body['result'] : null;
  if (r is! Map || r['from'] is! String || r['today'] is! String || r['days'] is! List || r['people'] is! List || r['jobs'] is! List) return null;
  List<String> days(Object? v) => <String>[if (v is List) for (final d in v) if (d is String && _day.hasMatch(d)) d];
  List<WeekJob> jobs(Object? v) => <WeekJob>[
        if (v is List)
          for (final j in v)
            if (j is Map && j['id'] is int) WeekJob(id: j['id'] as int, customer: '${j['customer'] ?? ''}', what: '${j['what'] ?? ''}', assigneeId: j['assigneeId'] is int ? j['assigneeId'] as int : null, days: days(j['days']), weekends: j['weekends'] == true, outside: j['outside'] == true),
      ];
  final list = <WeekDay>[for (final d in r['days'] as List<Object?>) if (d is Map && d['on'] is String) WeekDay(on: d['on'] as String, maxC: d['maxC'] is int ? d['maxC'] as int : null, workMm: d['workMm'] is num ? (d['workMm'] as num).toDouble() : null, sky: d['sky'] is String ? d['sky'] as String : null)];
  if (list.length != 7) return null;
  return JobsWeek(
    from: r['from'] as String,
    today: r['today'] as String,
    days: list,
    people: <WeekPerson>[for (final p in r['people'] as List<Object?>) if (p is Map && p['id'] is int) WeekPerson(p['id'] as int, '${p['name'] ?? ''}', days(p['off']).toSet()), const WeekPerson(null, 'Nobody yet', <String>{})],
    jobs: jobs(r['jobs']),
    noDay: jobs(r['noDay']),
    more: r['more'] is int ? r['more'] as int : 0,
  );
}

String addDays(String iso, int n) {
  final d = DateTime.parse('${iso}T00:00:00Z').add(Duration(days: n));
  return '${d.year.toString().padLeft(4, '0')}-${'${d.month}'.padLeft(2, '0')}-${'${d.day}'.padLeft(2, '0')}';
}

bool isWeekend(String iso) => DateTime.parse(iso).weekday > 5;

/// The days a job of [takes] days lies on when it begins on [from]. Its first day may be any day; between it and the last, weekends only count for a job that works on them.
List<String> daysFrom(String from, int takes, bool weekends) {
  final out = <String>[from];
  for (var d = addDays(from, 1); out.length < takes; d = addDays(d, 1)) {
    if (weekends || !isWeekend(d)) out.add(d);
  }
  return out;
}

/// What stands in the way of putting [job] with [who] from [from]; null when nothing does. The words are for the person to read; they may do it all the same, except in the past.
({String says, bool past})? inTheWay(JobsWeek w, WeekJob job, WeekPerson who, String from) {
  if (from.compareTo(w.today) < 0) return (says: 'That day is past.', past: true);
  final days = daysFrom(from, job.takes, job.weekends);
  if (days.any(who.off.contains)) return (says: '${who.name} is off then.', past: false);
  if (who.id != null) {
    final other = w.jobs.where((j) => j.id != job.id && j.assigneeId == who.id && j.days.any(days.contains)).firstOrNull;
    if (other != null) return (says: '${who.name} is at ${other.customer} then.', past: false);
  }
  if (job.outside) {
    final wet = w.days.where((d) => days.contains(d.on) && (d.workMm ?? 0) >= 2).firstOrNull;
    if (wet != null) return (says: 'Rain is expected: ${wet.workMm!.round()} mm, and this is outside.', past: false);
  }
  return null;
}

Future<JobsWeek?> readJobsWeek(EngineApi api, String? from) async {
  try {
    final r = await api.read(from == null ? '/engine/jobs/week' : '/engine/jobs/week?from=$from');
    return parseJobsWeek(r.status, r.body);
  } on Object {
    return null;
  }
}
