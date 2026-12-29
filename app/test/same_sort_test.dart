// The same sort of thing (lib/core/ui/same_sort_page.dart, lib/data/same_sort.dart; docs/decisions/same-sort.md), against the engine's own answers (tools/same-sort-fixture.js). Pinned: one question at a time with both suppliers and what they charge; a yes sends exactly the products that are still ticked, under the name that was typed; a no is sent once and the next question comes; what was said before can be seen and ended; a comparison leads here for just those two.
import 'dart:convert';
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:the_office/core/office_theme.dart';
import 'package:the_office/core/ui/same_sort_page.dart';
import 'package:the_office/data/insight.dart';
import 'package:the_office/data/same_sort.dart';
import 'package:the_office/engine/engine_api.dart';
import 'package:the_office/features/insight/insight_page.dart';

final Map<String, Object?> _told = jsonDecode(File('test/fixtures/same_sort.json').readAsStringSync()) as Map<String, Object?>;

class _Api extends FixtureEngineApi implements SameSortApi {
  _Api(this.answer) : super(const <String, EngineResponse>{});
  final String answer;
  final List<String> asked = <String>[];
  final List<Map<String, Object?>> sent = <Map<String, Object?>>[];
  final List<(List<int>, List<int>)> no = <(List<int>, List<int>)>[];

  @override
  Future<EngineResponse> read(String path) async {
    asked.add(path);
    return EngineResponse(200, <String, Object?>{'status': 'ok', 'result': _told[path.startsWith('/engine/sorts') && answer == 'compared' ? 'ask' : answer]});
  }

  @override
  Future<EngineResponse> propose(String capability, Map<String, Object?> payload, String transcript) async {
    sent.add(<String, Object?>{'capability': capability, ...payload});
    return const EngineResponse(422, <String, Object?>{'error': 'invalid_state', 'message': 'Not now.'});
  }

  @override
  Future<EngineResponse> notTheSame(List<int> a, List<int> b) async {
    no.add((a, b));
    return const EngineResponse(200, <String, Object?>{'status': 'ok'});
  }
}

Future<_Api> _open(WidgetTester t, String answer) async {
  final api = _Api(answer);
  t.view.physicalSize = const Size(412, 2600);
  t.view.devicePixelRatio = 1;
  addTearDown(t.view.reset);
  await t.pumpWidget(MaterialApp(theme: officeTheme(), home: SameSortPage(api: api)));
  await t.pumpAndSettle();
  return api;
}

String _text(WidgetTester t, String key) => t.widget<Text>(find.byKey(Key(key))).data ?? '';

void main() {
  testWidgets('one question, both suppliers, and what they charge', (t) async {
    await _open(t, 'ask');
    expect(find.text('Are these the same sort?'), findsOneWidget);
    expect(find.text('Umvoti Flooring Supplies'), findsOneWidget);
    expect(find.text('Berg River Floors'), findsOneWidget);
    expect(_text(t, 'sort-a-label'), 'Midlands vinyl click 0.3mm');
    expect(find.textContaining('6 products, R259 to R266 a m²'), findsOneWidget);
    expect(find.byKey(const Key('sort-size')), findsOneWidget);
    expect(find.textContaining('Later, 2 more to go'), findsOneWidget);
  });

  testWidgets('a yes sends what is still ticked, under the name that was typed', (t) async {
    final api = await _open(t, 'ask');
    await t.tap(find.byKey(const Key('sort-a-products')));
    await t.pumpAndSettle();
    final first = parseSameSorts(200, <String, Object?>{'result': _told['ask']})!.asks.first, out = first.a.items.last.id;
    await t.tap(find.byKey(Key('sort-pick-$out')));
    await t.pumpAndSettle();
    await t.enterText(find.byKey(const Key('sort-name')), 'Click vinyl');
    await t.tap(find.byKey(const Key('sort-yes')));
    await t.pumpAndSettle();
    expect(api.sent.single['capability'], 'item.sort.set');
    expect(api.sent.single['name'], 'Click vinyl');
    expect(api.sent.single['itemIds'], first.itemIds.where((i) => i != out).toList());
    expect(_text(t, 'sort-problem'), 'Not now.');
  });

  testWidgets('nothing is sent when one of the two is left empty', (t) async {
    final api = await _open(t, 'ask');
    await t.tap(find.byKey(const Key('sort-later')));
    await t.pumpAndSettle();
    await t.tap(find.byKey(const Key('sort-later')));
    await t.pumpAndSettle();
    await t.tap(find.byKey(const Key('sort-a-products')));
    await t.pumpAndSettle();
    await t.tap(find.byType(CheckboxListTile).first);
    await t.pumpAndSettle();
    await t.tap(find.byKey(const Key('sort-yes')));
    await t.pumpAndSettle();
    expect(api.sent, isEmpty);
    expect(_text(t, 'sort-problem'), 'Leave at least one product of each in it.');
  });

  testWidgets('a no is kept once, and the next question comes', (t) async {
    final api = await _open(t, 'ask');
    final was = _text(t, 'sort-a-label');
    await t.tap(find.byKey(const Key('sort-no')));
    await t.pumpAndSettle();
    expect(api.no.single.$1.length, 6);
    expect(_text(t, 'sort-a-label'), isNot(was));
    for (var i = 0; i < 2; i++) {
      await t.tap(find.byKey(const Key('sort-later')));
      await t.pumpAndSettle();
    }
    expect(_text(t, 'sort-done'), 'That is all of them');
  });

  testWidgets('what was said before is there, and can be ended', (t) async {
    final api = await _open(t, 'told');
    expect(_text(t, 'sort-done'), 'Nothing to ask');
    expect(find.text('Laminate 8 mm'), findsOneWidget);
    expect(find.textContaining('Umvoti Flooring Supplies: 4 products'), findsOneWidget);
    final id = parseSameSorts(200, <String, Object?>{'result': _told['told']})!.sorts.firstWhere((s) => s.name == 'Laminate 8 mm').id;
    await t.tap(find.byKey(Key('sort-end-$id')));
    await t.pumpAndSettle();
    expect(api.sent.single, <String, Object?>{'capability': 'item.sort.set', 'sortId': id, 'off': true});
  });

  testWidgets('a comparison leads here for those two, and is asked again on the way back', (t) async {
    final api = _Api('compared');
    t.view.physicalSize = const Size(412, 2600);
    t.view.devicePixelRatio = 1;
    addTearDown(t.view.reset);
    await t.pumpWidget(MaterialApp(theme: officeTheme(), home: InsightPage(api: api, start: const InsightAsk(InsightDoor.suppliers, <String, String>{'supplierId': '1', 'otherId': '2'}), door: (_) => const SizedBox())));
    await t.pumpAndSettle();
    await t.tap(find.byKey(const Key('insight-alike')));
    await t.pumpAndSettle();
    expect(api.asked.last, '/engine/sorts?supplierId=1&otherId=2');
    final before = api.asked.length;
    await t.pageBack();
    await t.pumpAndSettle();
    expect(api.asked.length, before + 1);
  });

  test('an answer that is not one is no page', () => expect(parseSameSorts(404, null), isNull));
}
