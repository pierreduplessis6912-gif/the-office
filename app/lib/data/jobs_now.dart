// The jobs that need somebody now (docs/decisions/jobs-now.md), as the engine sorts them: to answer, late, today. A job is in one of the three. Nothing is worked out here.
import '../engine/engine_api.dart';

abstract class JobsNowApi {
  /// GET /engine/jobs/now.
  Future<EngineResponse> jobsNow();
}

class JobNow {
  const JobNow({required this.jobId, required this.customer, required this.what, required this.who, required this.badge, required this.act, required this.care});
  final int jobId;
  final String customer, what, badge;
  final String? who;

  /// finished, came, day, snag or open.
  final String act;
  final bool care;
}

class JobsNow {
  const JobsNow({required this.ask, required this.late, required this.today, required this.asks, required this.lates, required this.todays, required this.open});
  final List<JobNow> ask, late, today;

  /// How many there are, also when the list is cut.
  final int asks, lates, todays, open;
}

JobsNow? parseJobsNow(int status, Object? body) {
  final r = status == 200 && body is Map ? body['result'] : null, c = r is Map ? r['counts'] : null;
  if (r is! Map || c is! Map || r['ask'] is! List || r['late'] is! List || r['today'] is! List) return null;
  List<JobNow> list(Object? of) => <JobNow>[
        for (final j in of! as List<Object?>)
          if (j is Map && j['jobId'] is int) JobNow(jobId: j['jobId'] as int, customer: '${j['customer'] ?? ''}', what: '${j['what'] ?? ''}', who: j['who'] is String ? j['who'] as String : null, badge: '${j['badge'] ?? ''}', act: '${j['act'] ?? 'open'}', care: j['care'] == true),
      ];
  int n(String k) => c[k] is int ? c[k] as int : 0;
  return JobsNow(ask: list(r['ask']), late: list(r['late']), today: list(r['today']), asks: n('ask'), lates: n('late'), todays: n('today'), open: n('open'));
}
