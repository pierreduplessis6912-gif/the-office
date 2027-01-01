// Everybody from quote to paid on one line (docs/decisions/quote-to-paid.md), as the engine says it: seven stops, who stands where, what is still to come of their money, and what waits for the person. Nothing is worked out here.
import '../engine/engine_api.dart';

abstract class QuotePathApi {
  /// GET /engine/quotes/path. Only for whoever may see what is owed.
  Future<EngineResponse> quotePath();
}

class OnPath {
  const OnPath({required this.quotationId, required this.number, required this.customer, required this.amountMinor, required this.says, required this.act, this.jobId});
  final int quotationId, number, amountMinor;
  final String customer, says;

  /// At Marketing it is about a finished job, and no money.
  final int? jobId;

  /// The words of the button when it waits for the person; null when it waits for somebody else, or for its day.
  final String? act;
}

class PathStop {
  const PathStop({required this.stop, required this.count, required this.amountMinor, required this.waits, required this.who});

  /// yes, deposit, material, work, last, paid, or marketing, which stands beside the money and holds nothing up.
  final String stop;
  final int count, amountMinor, waits;
  final List<OnPath> who;

  String get name => switch (stop) { 'yes' => 'Waiting for a yes', 'deposit' => 'Deposit', 'material' => 'Material', 'work' => 'The work', 'last' => 'Last payment', 'marketing' => 'Marketing', _ => 'Paid this month' };
}

class QuotePath {
  const QuotePath({required this.toComeMinor, required this.ifAllYesMinor, required this.stops});
  final int toComeMinor, ifAllYesMinor;
  final List<PathStop> stops;
  bool get empty => stops.every((s) => s.count == 0);
}

QuotePath? parseQuotePath(int status, Object? body) {
  final r = status == 200 && body is Map ? body['result'] : null, list = r is Map ? r['stops'] : null;
  if (r is! Map || list is! List || r['toComeMinor'] is! int || r['ifAllYesMinor'] is! int) return null;
  final stops = <PathStop>[];
  for (final s in list) {
    if (s is! Map || s['stop'] is! String || s['count'] is! int || s['amountMinor'] is! int || s['who'] is! List) return null;
    stops.add(PathStop(stop: s['stop'] as String, count: s['count'] as int, amountMinor: s['amountMinor'] as int, waits: s['waits'] is int ? s['waits'] as int : 0, who: <OnPath>[
      for (final w in s['who'] as List<Object?>)
        if (w is Map && w['quotationId'] is int && w['amountMinor'] is int)
          OnPath(quotationId: w['quotationId'] as int, number: w['number'] is int ? w['number'] as int : w['quotationId'] as int, customer: '${w['customer'] ?? ''}', amountMinor: w['amountMinor'] as int, says: '${w['says'] ?? ''}', act: w['act'] is String ? w['act'] as String : null, jobId: w['jobId'] is int ? w['jobId'] as int : null),
    ]));
  }
  return QuotePath(toComeMinor: r['toComeMinor'] as int, ifAllYesMinor: r['ifAllYesMinor'] as int, stops: stops);
}
