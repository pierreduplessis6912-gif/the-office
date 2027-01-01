// Every finished job and what was shown of it (docs/decisions/marketing-page.md), as the engine says it. Nothing is worked out here.
import '../engine/engine_api.dart';

/// What the posts brought in: how often they were opened, who asked for a quote, the quotations that came of it, and the money. Null money: this person may not see it.
class Brought {
  const Brought({this.looked = 0, this.asked = 0, this.quotes = 0, this.paidMinor});
  final int looked, asked, quotes;
  final int? paidMinor;
  bool get nothing => looked == 0 && asked == 0 && quotes == 0;
}

class FinishedJob {
  const FinishedJob({required this.jobId, required this.customer, required this.what, required this.on, required this.badge, required this.care, required this.post, required this.words, required this.photoId, required this.brought});
  final int jobId;
  final String customer, what, badge, words;

  /// The day it was done; null when nobody said.
  final String? on;

  /// Amber: it waits for a tap of ours. [post]: the button opens the post, otherwise the job.
  final bool care, post;
  final int? photoId;
  final Brought brought;
}

class Marketing {
  const Marketing({required this.ready, required this.waiting, required this.shown, required this.readies, required this.waitings, required this.showns, required this.total, this.rated = true});
  final List<FinishedJob> ready, waiting, shown;

  /// How many there are, also when the list is cut.
  final int readies, waitings, showns;
  final Brought total;

  /// Whether the business saved where customers can rate it on Google.
  final bool rated;
}

Marketing? parseMarketing(int status, Object? body) {
  final r = status == 200 && body is Map ? body['result'] : null, c = r is Map ? r['counts'] : null;
  if (r is! Map || c is! Map || r['ready'] is! List || r['waiting'] is! List || r['shown'] is! List) return null;
  int n(Object? v) => v is int ? v : 0;
  Brought came(Object? b) => b is Map ? Brought(looked: n(b['looked']), asked: n(b['asked']), quotes: n(b['quotes']), paidMinor: b['paidMinor'] is int ? b['paidMinor'] as int : null) : const Brought();
  List<FinishedJob> list(Object? of) => <FinishedJob>[
        for (final j in of! as List<Object?>)
          if (j is Map && j['jobId'] is int)
            FinishedJob(jobId: j['jobId'] as int, customer: '${j['customer'] ?? ''}', what: '${j['what'] ?? ''}', on: '${j['on'] ?? ''}'.isEmpty ? null : '${j['on']}', badge: '${j['badge'] ?? ''}', care: j['care'] == true, post: j['act'] == 'post', words: '${j['words'] ?? 'Open'}', photoId: j['photoId'] is int ? j['photoId'] as int : null, brought: came(j['brought'])),
      ];
  return Marketing(ready: list(r['ready']), waiting: list(r['waiting']), shown: list(r['shown']), readies: n(c['ready']), waitings: n(c['waiting']), showns: n(c['shown']), total: came(r['total']), rated: r['rated'] != false);
}

/// What was read, or why not: in the engine's own words when it refuses.
Future<({Marketing? all, String? why})> readMarketing(EngineApi api) async {
  try {
    final r = await api.read('/engine/marketing'), m = parseMarketing(r.status, r.body), b = r.body;
    return (all: m, why: m != null ? null : b is Map && b['message'] is String ? b['message'] as String : 'The Office answered with a fault (${r.status}).');
  } catch (_) {
    return (all: null, why: 'There was no answer. Check your signal.');
  }
}

/// The address that goes with a post of this job in this place, so that whoever asks for a quote is known to come from it. Null: the post goes without one.
Future<String?> postLink(EngineApi api, int jobId, String where) async {
  try {
    final r = await api.read('/engine/marketing/link?jobId=$jobId&where=$where'), b = r.body, x = r.status == 200 && b is Map ? b['result'] : null;
    return x is Map && x['url'] is String ? x['url'] as String : null;
  } catch (_) {
    return null;
  }
}
