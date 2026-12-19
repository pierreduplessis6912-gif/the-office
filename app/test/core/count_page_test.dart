// The daily count (lib/core/ui/count_page.dart, lib/data/count_plan.dart). Pinned: the plan is read as the engine sent it; counted quantities are plain numbers (zero is a real count); the page shows why each item is on the list and never what the books expect; a place's count is sent as its typed lines only, one place at a time; bad entries and failures are said plainly and nothing is sent; a sent place is locked and says it was sent for approval.
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:the_office/core/office_theme.dart';
import 'package:the_office/core/ui/count_page.dart';
import 'package:the_office/data/count_plan.dart';
import 'package:the_office/engine/engine_api.dart';
import 'package:the_office/features/gallery/gallery_count.dart';

class _Api implements CountApi {
  _Api(this.answer);
  final EngineResponse answer;
  @override
  Future<EngineResponse> countPlan({int? limit}) async => answer;
}

Future<void> _show(WidgetTester t, CountApi api, SendCount send) async {
  t.view.physicalSize = const Size(1080, 2600);
  t.view.devicePixelRatio = 3;
  addTearDown(t.view.reset);
  await t.pumpWidget(MaterialApp(theme: officeTheme(), home: CountPage(api: api, onSend: send)));
  await t.pump();
  await t.pump(const Duration(milliseconds: 900));
}

void main() {
  test('the plan is read as the engine sent it, and bad rows are skipped', () {
    final v = parseCountPlan(200, <String, Object?>{
      'status': 'ok',
      'result': <String, Object?>{
        'items': <Object?>[
          <String, Object?>{'itemId': 1, 'name': 'Plywood', 'unit': 'sheet', 'locationId': 1, 'locationName': 'Main store', 'reason': 'recount', 'daysSinceCount': 15},
          <String, Object?>{'itemId': 'x', 'name': 'Broken'},
        ],
        'dueTotal': 5,
        'countedToday': 2,
      },
    });
    expect(v!.items.length, 1);
    expect(v.items.first.why, 'The last count found a difference');
    expect(v.dueTotal, 5);
    expect(v.countedToday, 2);
    expect(parseCountPlan(500, <String, Object?>{'status': 'error'}), isNull);
    expect(parseCountPlan(200, 'nope'), isNull);
  });

  test('why an item is on the list, in words', () {
    const base = CountItem(itemId: 1, name: 'x', unit: '', locationId: 1, locationName: 'a', reason: 'never_counted');
    expect(base.why, 'Not counted before');
    expect(const CountItem(itemId: 1, name: 'x', unit: '', locationId: 1, locationName: 'a', reason: 'due', daysSinceCount: 94).why, 'Last counted 94 days ago');
    expect(const CountItem(itemId: 1, name: 'x', unit: '', locationId: 1, locationName: 'a', reason: 'due', daysSinceCount: 1).why, 'Last counted a day ago');
  });

  test('a counted quantity is a plain number; zero is a real count', () {
    expect(countedToMilli('12'), 12000);
    expect(countedToMilli('12,5'), 12500);
    expect(countedToMilli(' 0.25 '), 250);
    expect(countedToMilli('0'), 0);
    expect(countedToMilli(''), isNull);
    expect(countedToMilli('-1'), isNull);
    expect(countedToMilli('1.2345'), isNull);
    expect(countedToMilli('twelve'), isNull);
    expect(countedToMilli('2000000'), isNull);
  });

  test('the line over the list says what is left', () {
    const none = CountPlanView(items: <CountItem>[], dueTotal: 0, countedToday: 0);
    expect(countStory(none), 'Nothing needs counting today.');
    expect(countStory(const CountPlanView(items: <CountItem>[], dueTotal: 0, countedToday: 3)), 'Nothing more to count today. 3 already counted.');
    const one = CountItem(itemId: 1, name: 'x', unit: '', locationId: 1, locationName: 'a', reason: 'due');
    expect(countStory(const CountPlanView(items: <CountItem>[one], dueTotal: 1, countedToday: 0)), "Today's count: 1 to do.");
    expect(countStory(const CountPlanView(items: <CountItem>[one], dueTotal: 7, countedToday: 2)), "Today's count: 1 to do (7 are due in all), 2 already counted.");
  });

  testWidgets('the list is grouped by place, says why, and shows no books', (t) async {
    await _show(t, SampleCount(), (p, l) async => true);
    expect(find.text('MAIN STORE'), findsNothing);
    expect(find.text('Main store'), findsOneWidget);
    expect(find.text('Bakkie 1'), findsOneWidget);
    expect(find.text('Plywood 18mm sheet'), findsOneWidget);
    expect(find.text('The last count found a difference'), findsOneWidget);
    expect(find.text('Not counted before'), findsOneWidget);
    expect(find.textContaining("Today's count: 4 to do (7 are due in all), 2 already counted."), findsOneWidget);
    expect(find.textContaining('books are not shown'), findsOneWidget);
  });

  testWidgets('only the typed lines of one place are sent, then the place is locked', (t) async {
    final sent = <List<Object?>>[];
    await _show(t, SampleCount(), (place, lines) async {
      sent.add(<Object?>[place, lines]);
      return true;
    });
    await t.enterText(find.byKey(const Key('count-1-1')), '9');
    await t.enterText(find.byKey(const Key('count-3-1')), '0');
    await t.tap(find.text('Send this count  →').first);
    await t.pump();
    await t.pump(const Duration(milliseconds: 900));
    expect(sent.length, 1);
    expect(sent.single[0], 1);
    expect(sent.single[1], <Map<String, Object?>>[
      <String, Object?>{'itemId': 1, 'countedMilli': 9000},
      <String, Object?>{'itemId': 3, 'countedMilli': 0},
    ]);
    expect(find.byKey(const Key('count-sent-1')), findsOneWidget);
    expect(find.byKey(const Key('count-sent-2')), findsNothing);
    expect(find.textContaining('Sent for approval'), findsOneWidget);
  });

  testWidgets('a bad entry or an empty place sends nothing and says why', (t) async {
    var calls = 0;
    await _show(t, SampleCount(), (p, l) async {
      calls += 1;
      return true;
    });
    await t.tap(find.text('Send this count  →').first);
    await t.pump();
    expect(find.text('Type at least one count first.'), findsOneWidget);
    await t.enterText(find.byKey(const Key('count-2-1')), 'lots');
    await t.tap(find.text('Send this count  →').first);
    await t.pump();
    expect(find.textContaining('Type Screws 50mm box as a plain number'), findsOneWidget);
    expect(calls, 0);
  });

  testWidgets('a count that could not be sent says so and can be tried again', (t) async {
    var ok = false;
    await _show(t, SampleCount(), (p, l) async => ok);
    await t.enterText(find.byKey(const Key('count-1-1')), '9');
    await t.tap(find.text('Send this count  →').first);
    await t.pump();
    await t.pump(const Duration(milliseconds: 900));
    expect(find.text('I could not send that count. Nothing has changed.'), findsOneWidget);
    ok = true;
    await t.tap(find.text('Send this count  →').first);
    await t.pump();
    await t.pump(const Duration(milliseconds: 900));
    expect(find.byKey(const Key('count-sent-1')), findsOneWidget);
  });

  testWidgets('a plan that cannot be read says so', (t) async {
    await _show(t, _Api(const EngineResponse(500, <String, Object?>{'status': 'error'})), (p, l) async => true);
    expect(find.textContaining('I could not load today'), findsOneWidget);
  });

  testWidgets('an empty plan says nothing needs counting', (t) async {
    await _show(t, _Api(const EngineResponse(200, <String, Object?>{'status': 'ok', 'result': <String, Object?>{'items': <Object?>[], 'dueTotal': 0, 'countedToday': 0}})), (p, l) async => true);
    expect(find.text('Nothing needs counting today.'), findsOneWidget);
  });
}
