// What The Office brings up by itself (lib/features/insight/worth_knowing.dart, lib/data/findings.dart; docs/decisions/findings.md), against the engine's own answer (tools/insight-fixture.js). Pinned: one thing at a time at the top of How is business, only when the page was opened without a question; Show me asks the question behind it on this page; I know is sent once and the next one comes; nothing stands there when nothing stands out or it cannot be read; the orb says it and leads there.
import 'dart:convert';
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:the_office/core/office_theme.dart';
import 'package:the_office/data/findings.dart';
import 'package:the_office/data/insight.dart';
import 'package:the_office/engine/engine_api.dart';
import 'package:the_office/features/insight/insight_page.dart';

final Map<String, Object?> _told = jsonDecode(File('test/fixtures/insight.json').readAsStringSync()) as Map<String, Object?>;

class _Api extends FixtureEngineApi implements FindingsApi {
  _Api({this.status = 200}) : super(const <String, EngineResponse>{});
  final int status;
  final List<String> asked = <String>[], known = <String>[];
  bool refuse = false;

  @override
  Future<EngineResponse> read(String path) async {
    asked.add(path);
    if (!path.endsWith('worth-knowing')) return EngineResponse(200, <String, Object?>{'status': 'ok', 'result': _told['year']});
    final w = (_told['worth']! as Map).cast<String, Object?>();
    return EngineResponse(status, <String, Object?>{'status': 'ok', 'result': <String, Object?>{...w, 'findings': <Object?>[for (final f in w['findings']! as List<Object?>) if (!known.contains((f! as Map)['key'])) f]}});
  }

  @override
  Future<EngineResponse> findingKnown(String key) async {
    if (refuse) return const EngineResponse(500, null);
    known.add(key);
    return const EngineResponse(200, <String, Object?>{'status': 'ok'});
  }
}

Future<_Api> _open(WidgetTester t, {_Api? api, InsightAsk? start}) async {
  final a = api ?? _Api();
  t.view.physicalSize = const Size(412, 2600);
  t.view.devicePixelRatio = 1;
  addTearDown(t.view.reset);
  await t.pumpWidget(MaterialApp(theme: officeTheme(), home: InsightPage(api: a, start: start, door: (_) => const SizedBox())));
  await t.pumpAndSettle();
  return a;
}

String _text(WidgetTester t, String key) => t.widget<Text>(find.byKey(Key(key))).data ?? '';

void main() {
  final all = findingsOf(_told['worth']);

  testWidgets('one thing at a time, and Show me goes into it here', (t) async {
    final api = await _open(t);
    expect(all.length, 2);
    expect(_text(t, 'worth-says'), all[0].says);
    await t.tap(find.byKey(const Key('worth-next')));
    await t.pumpAndSettle();
    expect(_text(t, 'worth-says'), all[1].says);
    await t.tap(find.byKey(const Key('worth-show')));
    await t.pumpAndSettle();
    expect(api.asked.last, all[1].ask.path);
  });

  testWidgets('I know puts it away, and the next one comes; after the last there is nothing', (t) async {
    final api = await _open(t);
    await t.tap(find.byKey(const Key('worth-know')));
    await t.pumpAndSettle();
    expect(api.known, <String>[all[0].key]);
    expect(_text(t, 'worth-says'), all[1].says);
    expect(find.byKey(const Key('worth-next')), findsNothing);
    await t.tap(find.byKey(const Key('worth-know')));
    await t.pumpAndSettle();
    expect(find.byKey(const Key('worth-knowing')), findsNothing);
  });

  testWidgets('an answer that was not kept is said, and it stays', (t) async {
    await _open(t, api: _Api()..refuse = true);
    await t.tap(find.byKey(const Key('worth-know')));
    await t.pumpAndSettle();
    expect(find.byKey(const Key('worth-failed')), findsOneWidget);
    expect(_text(t, 'worth-says'), all[0].says);
  });

  testWidgets('not above an answer somebody asked for, and not when it cannot be read', (t) async {
    await _open(t, start: const InsightAsk(InsightDoor.ask, <String, String>{'look': 'sales', 'by': 'month', 'period': 'last_month'}));
    expect(find.byKey(const Key('worth-knowing')), findsNothing);
  });

  testWidgets('nothing stands there when it is refused', (t) async {
    await _open(t, api: _Api(status: 403));
    expect(find.byKey(const Key('worth-knowing')), findsNothing);
    expect(find.byKey(const Key('insight-says')), findsOneWidget);
  });

  test('the orb says it, and leads to what is behind it', () {
    final a = insightForOrb(_told['worth'])!;
    expect(a.title, worthKnowing);
    expect(a.words, contains(all[0].says));
    expect((a.see!.insight! as InsightAsk).path, all[0].ask.path);
    expect(insightForOrb(<String, Object?>{'measure': 'insight_worth_knowing', 'says': 'Nothing stands out right now.', 'findings': <Object?>[]})!.see, isNull);
  });
}
