// The daily count (docs/decisions/inventory.md, Increment 6): which items at which places the engine says to count today. This file only reads what the engine sent. The engine leaves out the quantity the books expect on purpose, so a count is honest; the difference is worked out by the engine when the count is sent, and the approver sees it.
import '../engine/engine_api.dart';

Map<String, Object?>? _map(Object? v) => v is Map<String, Object?> ? v : (v is Map ? v.cast<String, Object?>() : null);

/// An engine that makes a count plan (the real one over HTTP; the recorded demo does not).
abstract class CountApi {
  /// GET /engine/stock/count-plan.
  Future<EngineResponse> countPlan({int? limit});
}

class CountItem {
  const CountItem({required this.itemId, required this.name, required this.unit, required this.locationId, required this.locationName, required this.reason, this.lastCountedOn, this.daysSinceCount});
  final int itemId;
  final String name, unit, locationName, reason;
  final int locationId;
  final String? lastCountedOn;
  final int? daysSinceCount;

  /// Why it is on today's list, in words.
  String get why => switch (reason) {
        'never_counted' => 'Not counted before',
        'recount' => 'The last count found a difference',
        _ => daysSinceCount == null ? 'Due for a count' : 'Last counted ${daysSinceCount == 1 ? 'a day' : '$daysSinceCount days'} ago',
      };
}

class CountPlanView {
  const CountPlanView({required this.items, required this.dueTotal, required this.countedToday});
  final List<CountItem> items;

  /// How many are due in all (the list is only a day's work), and how many were already counted today.
  final int dueTotal, countedToday;
}

CountPlanView? parseCountPlan(int status, Object? body) {
  final b = _map(body), r = _map(b?['result']);
  if (status != 200 || b?['status'] != 'ok' || r == null || r['items'] is! List) return null;
  final items = <CountItem>[];
  for (final raw in r['items'] as List) {
    final m = _map(raw);
    if (m == null || m['itemId'] is! int || m['locationId'] is! int || m['name'] is! String) continue;
    items.add(CountItem(itemId: m['itemId'] as int, name: m['name'] as String, unit: m['unit'] is String ? m['unit'] as String : '', locationId: m['locationId'] as int, locationName: m['locationName'] is String ? m['locationName'] as String : 'Stock', reason: m['reason'] is String ? m['reason'] as String : 'due', lastCountedOn: m['lastCountedOn'] is String ? m['lastCountedOn'] as String : null, daysSinceCount: m['daysSinceCount'] is int ? m['daysSinceCount'] as int : null));
  }
  return CountPlanView(items: items, dueTotal: r['dueTotal'] is int ? r['dueTotal'] as int : items.length, countedToday: r['countedToday'] is int ? r['countedToday'] as int : 0);
}

/// What a person typed as the counted quantity, in thousandths ("12", "12,5", "0.25"). Zero is a real count (nothing there); anything else that is not a plain number is null.
int? countedToMilli(String text) {
  final m = RegExp(r'^(\d+)(?:\.(\d{1,3}))?$').firstMatch(text.replaceAll(RegExp(r'\s+'), '').replaceFirst(',', '.'));
  final whole = m == null ? null : int.tryParse(m.group(1)!);
  return whole == null || whole > 1000000 ? null : whole * 1000 + int.parse((m!.group(2) ?? '').padRight(3, '0'));
}

/// The one line the count page shows over the list.
String countStory(CountPlanView v) {
  if (v.items.isEmpty) return v.countedToday > 0 ? 'Nothing more to count today. ${v.countedToday} already counted.' : 'Nothing needs counting today.';
  final more = v.dueTotal > v.items.length ? ' (${v.dueTotal} are due in all)' : '';
  return "Today's count: ${v.items.length} to do$more${v.countedToday > 0 ? ', ${v.countedToday} already counted' : ''}.";
}
