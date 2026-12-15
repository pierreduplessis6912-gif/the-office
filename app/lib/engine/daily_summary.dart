// THE DAILY SUMMARY: a notification, posted by the phone itself at about 06:00 South African time, saying what needs attention (the engine's own list, GET /engine/attention). No server push and no Firebase: Android's
// WorkManager wakes the app once a day, the app asks the engine, and posts ONE ordinary notification only when something needs attention. This file holds everything that can be proven without a phone (when to run, what
// to say, asking the engine); the part that talks to Android is in daily_summary_android.dart and is a no-op on the web and in tests (daily_summary_platform.dart picks the right one).
import 'assistant_model.dart';
import 'engine_api.dart';
import 'review_room.dart';

/// 06:00 in South Africa (UTC+2, no daylight saving) is 04:00 UTC.
const int dailySummaryHourUtc = 4;

/// How long from `nowUtc` until the next 04:00 UTC (06:00 in South Africa). Exactly at 04:00 means tomorrow, so a run never repeats itself.
Duration delayUntilNextSummary(DateTime nowUtc) {
  final now = nowUtc.toUtc();
  var next = DateTime.utc(now.year, now.month, now.day, dailySummaryHourUtc);
  if (!next.isAfter(now)) next = next.add(const Duration(days: 1));
  return next.difference(now);
}

class SummaryMessage {
  final String title;
  final String body;
  const SummaryMessage(this.title, this.body);
}

/// What the notification says, or null when there is nothing to say (nothing needs attention, or the answer could not be read: no notification is better than a wrong one).
SummaryMessage? summaryMessage(({List<AttentionEntry> items, bool truncated, int count})? parsed) {
  if (parsed == null || parsed.count <= 0) return null;
  final n = parsed.count;
  final title = n == 1 ? '1 thing needs your attention' : '$n things need your attention';
  final shown = parsed.items.take(3).map((i) => i.title).toList();
  final more = n - shown.length;
  return SummaryMessage(title, [...shown, if (more > 0) '+ $more more'].join('\n'));
}

/// What the TEST notification says: the real list when something needs attention, otherwise a plain line saying which case it is, so the person sees a notification arrive either way.
SummaryMessage testSummaryMessage(({List<AttentionEntry> items, bool truncated, int count})? parsed) {
  if (parsed == null) return const SummaryMessage('Test: the list could not be read', 'Notifications work, but the engine did not answer. Nothing is wrong with the notification.');
  return summaryMessage(parsed) ?? const SummaryMessage('Test: nothing needs your attention', 'Notifications work. This is what a quiet morning looks like (no notification is sent then).');
}

/// The morning review's own words in place of the plain list: the model-written suggestions (GET /engine/review), when there are some. The title and the count stay the engine's; the review only words what to do first.
/// Anything missing (the model was down, no suggestions) is the plain list unchanged.
SummaryMessage withReview(SummaryMessage plain, int count, ReviewResult? review) {
  if (review == null || review.suggestions.isEmpty) return plain;
  final shown = review.suggestions.take(3).map((s) => s.say).toList();
  final more = count - shown.length;
  return SummaryMessage(plain.title, [...shown, if (more > 0) '+ $more more'].join('\n'));
}

/// The morning note (GET /engine/reports/morning-note, the margin rules run unprompted): the words of each item, or nothing when it is quiet or could not be read. At most [max] lines.
List<String> parseMorningNote(int status, Object? body, {int max = 3}) {
  if (status != 200 || body is! Map) return <String>[];
  final result = body['result'];
  final items = result is Map ? result['items'] : null;
  if (items is! List) return <String>[];
  return [
    for (final i in items)
      if (i is Map && i['text'] is String && (i['text'] as String).trim().isNotEmpty) (i['text'] as String).trim(),
  ].take(max).toList();
}

/// The attention list with the morning note under it; when nothing needs attention but the note has something, the note alone. Neither: null.
SummaryMessage? withMorningNote(SummaryMessage? plain, List<String> note) {
  if (note.isEmpty) return plain;
  if (plain == null) return SummaryMessage('Worth a look this morning', note.join('\n'));
  return SummaryMessage(plain.title, '${plain.body}\n${note.join('\n')}');
}

/// How long the morning waits for the note before it is left out.
const Duration morningNoteWait = Duration(seconds: 20);

/// How long the morning waits for the model before the plain list is posted instead.
const Duration reviewWait = Duration(seconds: 40);

/// Asks the engine and words the answer. Any failure (no network, a refused session, a business that is not on the engine) is null: nothing is posted. When something needs attention the model-written review is asked for
/// too and, if it answers in time, it words the notification; otherwise the plain list is posted. The review only suggests; nothing is recorded or approved by it.
Future<SummaryMessage?> dailySummaryMessage(EngineApi api) async {
  try {
    final response = await api.attention();
    final parsed = parseAttention(response.status, response.body);
    var plain = summaryMessage(parsed);
    if (plain != null && parsed != null) {
      ReviewResult? review;
      try {
        final r = await api.read('/engine/review').timeout(reviewWait);
        review = parseReview(r.status, r.body);
      } catch (_) {
        review = null;
      }
      plain = withReview(plain, parsed.count, review);
    }
    var note = <String>[];
    try {
      final r = await api.read('/engine/reports/morning-note').timeout(morningNoteWait);
      note = parseMorningNote(r.status, r.body);
    } catch (_) {
      note = <String>[];
    }
    return withMorningNote(plain, note);
  } catch (_) {
    return null;
  }
}

/// Turning the daily summary on and off. The real one lives in daily_summary_android.dart.
abstract class DailySummary {
  /// False where it cannot work (the web, tests, other phones): the switch is not shown.
  bool get supported;
  Future<bool> isOn();

  /// Asks Android's permission to post notifications, then schedules the daily run. False when the person said no (nothing is scheduled).
  Future<bool> turnOn(String baseUrl);
  Future<void> turnOff();

  /// Posts a notification right now (for the test button). False when Android does not allow notifications.
  Future<bool> showNow(SummaryMessage message);
}

class NoDailySummary implements DailySummary {
  const NoDailySummary();
  @override
  bool get supported => false;
  @override
  Future<bool> isOn() async => false;
  @override
  Future<bool> turnOn(String baseUrl) async => false;
  @override
  Future<void> turnOff() async {}
  @override
  Future<bool> showNow(SummaryMessage message) async => false;
}
