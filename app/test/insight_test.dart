// How is business (lib/features/insight, lib/data/insight.dart; docs/decisions/insight.md). Against the engine's own answers about a made-up business (tools/insight-fixture.js). Pinned: it opens with the answer in words; touching a month, a name or a reason asks the engine again and never works out a figure here; a question that no longer goes together is put right before it is
// asked; a what if is asked when the slider is let go; undo goes back; before anything is finished it opens on sales; an answer said to the orb leads here, and on the page itself changes the page.
import 'dart:convert';
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:the_office/core/office_theme.dart';
import 'package:the_office/data/insight.dart';
import 'package:the_office/data/orb_reply.dart';
import 'package:the_office/engine/engine_api.dart';
import 'package:the_office/features/insight/insight_page.dart';
import 'package:the_office/features/insight/month_graph.dart';

final Map<String, Object?> told = jsonDecode(File('test/fixtures/insight.json').readAsStringSync()) as Map<String, Object?>;

class InsightFake extends FixtureEngineApi {
  InsightFake({this.empty = false}) : super(const <String, EngineResponse>{});
  final bool empty;
  final List<String> asked = <String>[];

  String _which(Uri u) {
    final q = u.queryParameters;
    if (u.path.endsWith('/parties')) return 'parties';
    if (u.path.endsWith('/suppliers')) return 'suppliers';
    if (u.path.endsWith('/what-if')) return q['goalMinor'] != null ? 'goal' : q['monthlyMinor'] != null ? 'hire' : q['pricePercent'] != null ? 'price' : 'dream';
    if (q['partyId'] != null) return 'dube';
    if (q['look'] == 'sales') return 'sales';
    if (q['look'] == 'quotes_won') return 'quotes';
    if (q['by'] == 'customer') return 'customers';
    if (q['by'] == 'installer') return 'installers';
    return (q['from'] ?? '').startsWith('2026-11') || q['period'] == 'last_month' ? 'november' : 'year';
  }

  @override
  Future<EngineResponse> read(String path) async {
    asked.add(path);
    final k = _which(Uri.parse(path)), r = (told[k]! as Map).cast<String, Object?>();
    return EngineResponse(200, <String, Object?>{'status': 'ok', 'result': empty && k == 'year' ? <String, Object?>{...r, 'says': 'There is nothing to count.', 'total': <String, Object?>{'amountMinor': 0, 'count': 0}, 'rows': <Object?>[], 'because': <Object?>[]} : r});
  }
}

Future<InsightFake> open(WidgetTester t, {bool empty = false, InsightAsk? start}) async {
  final api = InsightFake(empty: empty);
  t.view.physicalSize = const Size(412, 2600);
  t.view.devicePixelRatio = 1;
  addTearDown(t.view.reset);
  await t.pumpWidget(MaterialApp(theme: officeTheme(), home: InsightPage(api: api, start: start, door: (r) => Scaffold(body: Text('${r.kind} ${r.id}')))));
  await t.pumpAndSettle();
  return api;
}

String says(WidgetTester t) => (t.widget(find.byKey(const Key('insight-says'))) as Text).data ?? '';

/// The finger goes along the line to that month.
Future<void> slideTo(WidgetTester t, String month) async {
  final rows = t.widget<MonthGraph>(find.byType(MonthGraph)).rows, i = rows.indexWhere((r) => r.name == month), box = t.getRect(find.byKey(const Key('insight-graph')));
  await t.tapAt(Offset(box.left + 12 + i * (box.width - 24) / (rows.length - 1), box.center.dy));
  await t.pumpAndSettle();
}

void main() {
  testWidgets('it opens with the answer, and a month is touched to go into it', (t) async {
    final api = await open(t);
    expect(says(t), startsWith('You kept R'));
    await slideTo(t, '2026-03');
    expect(find.byKey(const Key('insight-month-2026-03')), findsOneWidget, reason: 'the finger reads another month');
    expect((t.widget(find.byKey(const Key('insight-at'))) as Text).data, contains('March 2026'));
    await slideTo(t, '2026-11');
    expect(find.byKey(const Key('insight-month-2026-11')), findsOneWidget);
    expect(find.textContaining('Why it is R'), findsOneWidget);
    await t.tap(find.byKey(const Key('insight-month-2026-11')));
    await t.pumpAndSettle();
    expect(says(t), contains('November 2026'));
    expect(api.asked.any((p) => p.contains('from=2026-11-01') && p.contains('to=2026-11-30')), isTrue);
    await slideTo(t, '2026-03');
    expect(find.byKey(const Key('insight-month-2026-03')), findsOneWidget, reason: 'the months around it stay in sight');
    expect(find.textContaining('No work from Dube'), findsOneWidget);
    await t.tap(find.byKey(const Key('insight-back')));
    await t.pumpAndSettle();
    expect(says(t), isNot(contains('November 2026')));
  });

  testWidgets('split by customer, then into one of them, and off again', (t) async {
    final api = await open(t);
    await t.tap(find.byKey(const Key('insight-by')));
    await t.pumpAndSettle();
    await t.tap(find.text('by customer'));
    await t.pumpAndSettle();
    await t.tap(find.byKey(const Key('insight-row-0')));
    await t.pumpAndSettle();
    expect(api.asked.last, contains('partyId='));
    expect(find.byKey(const Key('insight-off-partyId')), findsOneWidget);
    await t.tap(find.byKey(const Key('insight-record-0')));
    await t.pumpAndSettle();
    expect(find.textContaining('job '), findsOneWidget);
  });

  testWidgets('what if: asked when the slider is let go, and what is added can be taken off', (t) async {
    final api = await open(t);
    await t.tap(find.byKey(const Key('insight-next-dream')));
    await t.pumpAndSettle();
    expect(find.text('It would have left you'), findsNothing);
    await t.drag(find.byKey(const Key('what-if-slide-pricePercent')), const Offset(40, 0));
    await t.pumpAndSettle();
    expect(api.asked.last, contains('pricePercent='));
    expect(find.text('It would have left you'), findsOneWidget);
    expect(says(t), startsWith('You would have kept'));
    expect(find.textContaining('5% more for the same work'), findsOneWidget);
    await t.tap(find.byKey(const Key('what-if-monthly')));
    await t.pumpAndSettle();
    await t.enterText(find.byKey(const Key('choose-rand')), '18 000');
    await t.tap(find.byKey(const Key('choose-rand-done')));
    await t.pumpAndSettle();
    expect(api.asked.last, contains('monthlyMinor=1800000'));
    expect(find.byKey(const Key('what-if-off-monthlyMinor')), findsOneWidget);
  });

  testWidgets('two suppliers are chosen, and the answer says it has turned', (t) async {
    await open(t);
    await t.tap(find.byKey(const Key('insight-next-two')));
    await t.pumpAndSettle();
    await t.tap(find.text('Mill Floors'));
    await t.pumpAndSettle();
    await t.tap(find.text('Coast Flooring'));
    await t.pumpAndSettle();
    expect(says(t), contains('Mill Floors leaves you'));
    expect(find.textContaining('But not any more'), findsOneWidget);
    expect(find.text('Foam underlay, 3 mm'), findsOneWidget);
  });

  testWidgets('before a job is finished it opens on sales', (t) async {
    await open(t, empty: true);
    expect(says(t), startsWith('You sold'));
  });

  test('a question is put right before it is asked', () {
    final a = const InsightAsk.kept().but(const <String, String?>{'installerId': '4', 'by': 'installer'}), b = a.but(const <String, String?>{'look': 'quotes_won'});
    expect(b['installerId'], isNull);
    expect(b.by, 'quote_size');
    expect(a.but(const <String, String?>{'words': 'vinyl'}).by, 'month');
    final c = a.but(const <String, String?>{'from': '2026-11-01', 'to': '2026-11-30'});
    expect(c['period'], isNull);
    expect(c.but(const <String, String?>{'period': 'this_year'})['from'], isNull);
    expect(const InsightAsk(InsightDoor.ask, <String, String>{'words': 'oak & ash'}).path, '/engine/insight/ask?words=oak+%26+ash');
  });

  test('what the orb is told leads to the page', () {
    final a = parseOrbReply(200, <String, Object?>{'status': 'ok', 'understood': const <String, Object?>{'capability': 'insight.ask'}, 'result': told['november']});
    expect(a?.words, startsWith('You kept'));
    expect(a?.see?.insight, isA<InsightAsk>());
    expect((a!.see!.insight! as InsightAsk)['from'], '2026-11-01');
    expect(a.views.single.rows.first.label, contains('Dube'));
    final b = parseConverseReply(200, <String, Object?>{'status': 'conversed', 'reply': const <String, Object?>{'text': 'Coast is better now.'}, 'reads': <Object?>[<String, Object?>{'capability': 'insight.suppliers', 'result': told['suppliers']}]});
    expect(b?.words, 'Coast is better now.');
    expect((b!.see!.insight! as InsightAsk).door, InsightDoor.suppliers);
  });
}
