// The daily summary (lib/engine/daily_summary.dart): when it runs (06:00 South African time = 04:00 UTC), what it says, that it says nothing when nothing needs attention or the answer cannot be read, and the More switch
// (shown only where it can work, asks permission, stays off when the person says no, signing out turns it off). The Android side (WorkManager, the notification itself) is proven by the Android build check in CI,
// not here. Recorded client, no network.
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:the_office/engine/assistant_model.dart';
import 'package:the_office/engine/daily_summary.dart';
import 'package:the_office/engine/engine_api.dart';
import 'package:the_office/engine/engine_fixtures.dart';
import 'package:the_office/engine/engine_live_home.dart';

class _AttApi extends FixtureEngineApi {
  final EngineResponse answer;
  final bool throws;
  _AttApi(Map<String, EngineResponse> fixtures, this.answer, {this.throws = false}) : super(fixtures);
  @override
  Future<EngineResponse> attention() async {
    if (throws) throw Exception('offline');
    return answer;
  }
}

class _RevApi extends _AttApi {
  final EngineResponse? review;
  final bool reviewThrows;
  _RevApi(Map<String, EngineResponse> fixtures, EngineResponse answer, this.review, {this.reviewThrows = false}) : super(fixtures, answer);
  @override
  Future<EngineResponse> read(String path) async {
    if (path == '/engine/review') {
      if (reviewThrows) throw Exception('offline');
      return review!;
    }
    return super.read(path);
  }
}

class _NoteApi extends _AttApi {
  final EngineResponse? note;
  _NoteApi(Map<String, EngineResponse> fixtures, EngineResponse answer, this.note) : super(fixtures, answer);
  @override
  Future<EngineResponse> read(String path) async {
    if (path == '/engine/reports/morning-note') {
      if (note == null) throw Exception('offline');
      return note!;
    }
    return super.read(path);
  }
}

EngineResponse _rev(List<String> says, {bool available = true}) => EngineResponse(200, <String, Object?>{'status': 'ok', 'result': <String, Object?>{'available': available, 'note': null, 'suggestions': [for (final t in says) <String, Object?>{'say': t, 'why': 'because', 'title': 'x'}]}});

EngineResponse _ok(List<Object?> items, int count) => EngineResponse(200, <String, Object?>{'status': 'ok', 'result': <String, Object?>{'items': items, 'count': count, 'truncated': count > items.length}});
Map<String, Object?> _item(String title) => <String, Object?>{'kind': 'job_snag', 'title': title, 'detail': 'x'};

class _FakeSummary implements DailySummary {
  final bool allow;
  final bool canDo;
  bool on = false;
  int turnedOn = 0;
  int turnedOff = 0;
  String? base;
  final List<SummaryMessage> shown = <SummaryMessage>[];
  _FakeSummary({this.allow = true, this.canDo = true});
  @override
  bool get supported => canDo;
  @override
  Future<bool> isOn() async => on;
  @override
  Future<bool> turnOn(String baseUrl) async {
    turnedOn++;
    base = baseUrl;
    on = allow;
    return allow;
  }

  @override
  Future<bool> showNow(SummaryMessage message) async {
    shown.add(message);
    return allow;
  }

  @override
  Future<void> turnOff() async {
    turnedOff++;
    on = false;
  }
}

void main() {
  final fixtures = engineResponsesFrom(engineFixtureJson);

  test('it runs at the next 04:00 UTC, which is 06:00 in South Africa, and never twice on the same day', () {
    expect(delayUntilNextSummary(DateTime.utc(2026, 11, 18, 3, 0)), const Duration(hours: 1));
    expect(delayUntilNextSummary(DateTime.utc(2026, 11, 18, 4, 0)), const Duration(hours: 24), reason: 'exactly at the time means tomorrow');
    expect(delayUntilNextSummary(DateTime.utc(2026, 11, 18, 4, 1)), const Duration(hours: 23, minutes: 59));
    expect(delayUntilNextSummary(DateTime.utc(2026, 11, 18, 23, 30)), const Duration(hours: 4, minutes: 30));
    expect(delayUntilNextSummary(DateTime.utc(2026, 12, 31, 20, 0)), const Duration(hours: 8), reason: 'across the end of the year');
    expect(delayUntilNextSummary(DateTime(2026, 11, 18, 9, 0).toUtc()).inMinutes, inInclusiveRange(1, 24 * 60));
  });

  test('it says how many things need attention and the first three, and how many more', () {
    final one = summaryMessage(parseAttention(200, _ok([_item('Tile Co bill is overdue')], 1).body));
    expect(one!.title, '1 thing needs your attention');
    expect(one.body, 'Tile Co bill is overdue');
    final many = summaryMessage(parseAttention(200, _ok([_item('A'), _item('B'), _item('C'), _item('D')], 7).body));
    expect(many!.title, '7 things need your attention');
    expect(many.body, 'A\nB\nC\n+ 4 more');
    final three = summaryMessage(parseAttention(200, _ok([_item('A'), _item('B'), _item('C')], 3).body));
    expect(three!.body, 'A\nB\nC');
  });

  test('it says nothing when nothing needs attention or the answer cannot be read', () async {
    expect(summaryMessage(null), isNull);
    expect(await dailySummaryMessage(_AttApi(fixtures, _ok(<Object?>[], 0))), isNull);
    expect(await dailySummaryMessage(_AttApi(fixtures, const EngineResponse(401, <String, Object?>{'error': 'no'}))), isNull);
    expect(await dailySummaryMessage(_AttApi(fixtures, const EngineResponse(500, null))), isNull);
    expect(await dailySummaryMessage(_AttApi(fixtures, _ok(<Object?>[], 0), throws: true)), isNull, reason: 'no network posts nothing');
    final said = await dailySummaryMessage(_AttApi(fixtures, _ok([_item('A')], 1)));
    expect(said!.title, '1 thing needs your attention');
  });

  test('the test notification always says something, and says which case it is', () {
    expect(testSummaryMessage(null).title, 'Test: the list could not be read');
    expect(testSummaryMessage(parseAttention(200, _ok(<Object?>[], 0).body)).title, 'Test: nothing needs your attention');
    final real = testSummaryMessage(parseAttention(200, _ok([_item('A'), _item('B')], 2).body));
    expect(real.title, '2 things need your attention');
    expect(real.body, 'A\nB');
  });

  test('the do-nothing summary is not supported and never turns on', () async {
    const none = NoDailySummary();
    expect(none.supported, isFalse);
    expect(await none.turnOn('https://x'), isFalse);
    expect(await none.isOn(), isFalse);
  });

  Widget app(DailySummary summary, {VoidCallback? onSignOut}) => MaterialApp(
        home: EngineLiveHome(baseUrl: 'https://example.test', sessionToken: 'tok', onSignOut: onSignOut ?? () {}, apiFactory: (String b, String t) => FixtureEngineApi(fixtures), dailySummary: summary),
      );

  Future<void> openMore(WidgetTester tester) async {
    await tester.pump(const Duration(milliseconds: 100));
    await tester.tap(find.descendant(of: find.byKey(const Key('live-tabs')), matching: find.text('More')));
    await tester.pump();
    await tester.scrollUntilVisible(find.byKey(const Key('more-daily-summary')), 100, scrollable: find.byType(Scrollable).first);
    await tester.pumpAndSettle();
  }

  testWidgets('the switch turns the summary on with the address, and off again', (tester) async {
    final summary = _FakeSummary();
    await tester.pumpWidget(app(summary));
    await openMore(tester);
    expect(tester.widget<SwitchListTile>(find.byKey(const Key('more-daily-summary'))).value, isFalse);
    await tester.tap(find.byKey(const Key('more-daily-summary')));
    await tester.pumpAndSettle();
    expect(summary.turnedOn, 1);
    expect(summary.base, 'https://example.test');
    expect(tester.widget<SwitchListTile>(find.byKey(const Key('more-daily-summary'))).value, isTrue);
    await tester.tap(find.byKey(const Key('more-daily-summary')));
    await tester.pumpAndSettle();
    expect(summary.turnedOff, 1);
    expect(tester.widget<SwitchListTile>(find.byKey(const Key('more-daily-summary'))).value, isFalse);
  });

  testWidgets('when the person does not allow notifications the switch stays off and says why', (tester) async {
    final summary = _FakeSummary(allow: false);
    await tester.pumpWidget(app(summary));
    await openMore(tester);
    await tester.tap(find.byKey(const Key('more-daily-summary')));
    await tester.pumpAndSettle();
    expect(tester.widget<SwitchListTile>(find.byKey(const Key('more-daily-summary'))).value, isFalse);
    expect(find.textContaining('Notifications are not allowed'), findsOneWidget);
  });

  testWidgets('the test button posts a notification now, whatever the list says, and reports when it is not allowed', (tester) async {
    final summary = _FakeSummary();
    await tester.pumpWidget(MaterialApp(
      home: EngineLiveHome(baseUrl: 'https://example.test', sessionToken: 'tok', onSignOut: () {}, apiFactory: (String b, String t) => _AttApi(fixtures, _ok([_item('Tile Co bill is overdue')], 1)), dailySummary: summary),
    ));
    await tester.pump(const Duration(milliseconds: 100));
    await tester.tap(find.descendant(of: find.byKey(const Key('live-tabs')), matching: find.text('More')));
    await tester.pump();
    await tester.scrollUntilVisible(find.byKey(const Key('more-daily-summary-test')), 100, scrollable: find.byType(Scrollable).first);
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('more-daily-summary-test')));
    await tester.pumpAndSettle();
    expect(summary.shown.length, 1);
    expect(summary.shown.first.title, '1 thing needs your attention');
    expect(summary.turnedOn, 0, reason: 'a test does not schedule anything');
    expect(find.text('Test notification sent.'), findsOneWidget);
    final refused = _FakeSummary(allow: false);
    await tester.pumpWidget(const SizedBox());
    await tester.pumpWidget(app(refused));
    await tester.pump(const Duration(milliseconds: 100));
    await tester.tap(find.descendant(of: find.byKey(const Key('live-tabs')), matching: find.text('More')));
    await tester.pump();
    await tester.scrollUntilVisible(find.byKey(const Key('more-daily-summary-test')), 100, scrollable: find.byType(Scrollable).first);
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('more-daily-summary-test')));
    await tester.pumpAndSettle();
    expect(refused.shown.first.title, 'Test: the list could not be read', reason: 'the fixture has no attention answer, so the test says so');
    expect(find.textContaining('Notifications are not allowed'), findsOneWidget);
  });

  testWidgets('it starts on when it was already on, and the switch is not shown where it cannot work', (tester) async {
    final on = _FakeSummary()..on = true;
    await tester.pumpWidget(app(on));
    await openMore(tester);
    expect(tester.widget<SwitchListTile>(find.byKey(const Key('more-daily-summary'))).value, isTrue);
    await tester.pumpWidget(const SizedBox());
    await tester.pumpWidget(app(_FakeSummary(canDo: false)));
    await tester.pump(const Duration(milliseconds: 100));
    await tester.tap(find.descendant(of: find.byKey(const Key('live-tabs')), matching: find.text('More')));
    await tester.pump();
    expect(find.byKey(const Key('more-daily-summary')), findsNothing);
  });

  testWidgets('signing out turns the summary off', (tester) async {
    final summary = _FakeSummary()..on = true;
    var out = 0;
    await tester.pumpWidget(app(summary, onSignOut: () => out++));
    await tester.pump(const Duration(milliseconds: 100));
    await tester.tap(find.byKey(const Key('live-sign-out')));
    await tester.pump();
    expect(out, 1);
    expect(summary.turnedOff, 1);
  });

  test('the morning notification is worded by the review when it answers, keeping the engine\'s title and count', () async {
    final m = await dailySummaryMessage(_RevApi(fixtures, _ok([_item('A'), _item('B')], 5), _rev(['Phone Mokoena.', 'Check the Shopfront job.'])));
    expect(m!.title, '5 things need your attention');
    expect(m.body, 'Phone Mokoena.\nCheck the Shopfront job.\n+ 3 more');
  });

  test('when the review is down, empty, or unreadable the plain list is posted, and nothing needing attention still posts nothing', () async {
    final plain = (await dailySummaryMessage(_AttApi(fixtures, _ok([_item('A')], 1))))!;
    for (final api in [
      _RevApi(fixtures, _ok([_item('A')], 1), _rev(<String>[], available: false)),
      _RevApi(fixtures, _ok([_item('A')], 1), const EngineResponse(500, null)),
      _RevApi(fixtures, _ok([_item('A')], 1), null, reviewThrows: true),
    ]) {
      final m = (await dailySummaryMessage(api))!;
      expect(m.title, plain.title);
      expect(m.body, plain.body);
    }
    expect(await dailySummaryMessage(_RevApi(fixtures, _ok(<Object?>[], 0), _rev(['Never shown.']))), isNull);
  });

  test('the morning note: its items are read, capped, and a quiet or unreadable note is nothing', () {
    EngineResponse note(List<Object?> items) => EngineResponse(200, <String, Object?>{'status': 'ok', 'result': <String, Object?>{'items': items, 'count': items.length, 'quiet': items.isEmpty}});
    Map<String, Object?> it(String t) => <String, Object?>{'rule': 'supplier_price_rose', 'text': t};
    expect(parseMorningNote(200, note([it('A'), it('B'), it('C'), it('D')]).body), ['A', 'B', 'C']);
    expect(parseMorningNote(200, note([it('A'), it('B'), it('C'), it('D')]).body, max: 4), ['A', 'B', 'C', 'D']);
    expect(parseMorningNote(200, note(<Object?>[]).body), isEmpty);
    expect(parseMorningNote(500, null), isEmpty);
    expect(parseMorningNote(200, <String, Object?>{'result': <String, Object?>{'items': 'x'}}), isEmpty);
  });

  test('the notification: the note sits under what needs attention, stands alone when nothing does, and is nothing when quiet', () {
    final att = summaryMessage(parseAttention(200, _ok([_item('Tile Co bill is overdue')], 1).body));
    expect(withMorningNote(att, <String>['Pine price up 9%.'])!.body, 'Tile Co bill is overdue\nPine price up 9%.');
    expect(withMorningNote(att, <String>['Pine price up 9%.'])!.title, '1 thing needs your attention');
    final alone = withMorningNote(null, <String>['Pine price up 9%.']);
    expect(alone!.title, 'Worth a look this morning');
    expect(alone.body, 'Pine price up 9%.');
    expect(withMorningNote(null, <String>[]), isNull);
    expect(withMorningNote(att, <String>[]), same(att));
  });

  test('a morning with a note but nothing needing attention still posts the note', () async {
    final api = _NoteApi(fixtures, _ok(<Object?>[], 0), EngineResponse(200, <String, Object?>{'status': 'ok', 'result': <String, Object?>{'items': [<String, Object?>{'text': 'Pine board is up 9.1%.'}]}}));
    final m = await dailySummaryMessage(api);
    expect(m!.title, 'Worth a look this morning');
    expect(m.body, 'Pine board is up 9.1%.');
  });

  test('a note that cannot be read leaves the morning as it was', () async {
    final api = _NoteApi(fixtures, _ok([_item('A')], 1), null);
    final m = await dailySummaryMessage(api);
    expect(m!.title, '1 thing needs your attention');
    expect(m.body, 'A');
  });
}
