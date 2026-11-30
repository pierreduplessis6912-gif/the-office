import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:the_office/engine/engine_api.dart';
import 'package:the_office/engine/engine_fixtures.dart';
import 'package:the_office/engine/memory_room.dart';

Map<String, Object?> _mem(int id, String text, {String kind = 'note', String? about, int? aboutId, String status = 'active'}) => {
      'id': id, 'kind': kind, 'text': text, 'at': '2026-11-30 09:15:02', 'author': 'owner@example.com', 'status': status,
      'subject': about == null ? null : {'kind': about, 'id': aboutId},
    };

class _Api extends FixtureEngineApi {
  List<Map<String, Object?>> memories;
  final List<String> reads = <String>[];
  final List<Map<String, Object?>> remembered = <Map<String, Object?>>[];
  final List<int> withdrawn = <int>[];
  EngineResponse? refuse;
  _Api(super.fixtures, this.memories);

  @override
  Future<EngineResponse> read(String path) async {
    reads.add(path);
    if (refuse != null) return refuse!;
    return EngineResponse(200, <String, Object?>{'status': 'ok', 'result': <String, Object?>{'memories': [for (final m in memories) if (m['status'] == 'active') m]}});
  }

  @override
  Future<EngineResponse> rememberNote({required String text, String kind = 'note', String? aboutKind, int? aboutId}) async {
    remembered.add({'text': text, 'kind': kind, 'aboutKind': aboutKind, 'aboutId': aboutId});
    memories = [_mem(99, text, kind: kind, about: aboutKind, aboutId: aboutId), ...memories];
    return const EngineResponse(200, <String, Object?>{'status': 'ok', 'result': <String, Object?>{'memoryId': 99}});
  }

  @override
  Future<EngineResponse> withdrawMemory({required int memoryId, String? reason}) async {
    withdrawn.add(memoryId);
    memories = [for (final m in memories) if (m['id'] == memoryId) {...m, 'status': 'voided'} else m];
    return const EngineResponse(200, <String, Object?>{'status': 'ok', 'result': <String, Object?>{'eventId': 5}});
  }
}

Future<void> _show(WidgetTester tester, _Api api, {String? about, int? id}) async {
  await tester.pumpWidget(MaterialApp(home: MemoryRoom(key: UniqueKey(), api: api, aboutKind: about, aboutId: id, aboutTitle: about == null ? null : 'Mokoena')));
  await tester.pumpAndSettle();
}

void main() {
  final fixtures = engineResponsesFrom(engineFixtureJson);

  test('the engine\'s list is read; a damaged row is left out; its words are kept when it refuses', () {
    final ok = parseMemories(200, {'status': 'ok', 'result': {'memories': [_mem(1, 'grey grout', about: 'party', aboutId: 3), {'id': 'x'}]}});
    expect(ok.items, hasLength(1));
    expect(ok.items!.single.aboutKind, 'party');
    expect(aboutWords(ok.items!.single), 'About customer or supplier 3');
    expect(aboutWords(parseMemories(200, {'status': 'ok', 'result': {'memories': [_mem(2, 'x')]}}).items!.single), 'About nothing in particular');
    final no = parseMemories(404, {'error': 'not_found', 'message': 'There is no such record.'});
    expect(no.items, isNull);
    expect(no.message, 'There is no such record.');
    expect(kindWords('measurement'), 'Measurement');
  });

  testWidgets('the room asks first and reads nothing until a question is asked', (tester) async {
    final api = _Api(fixtures, [_mem(1, 'Mr Mokoena wants the grey grout')]);
    await _show(tester, api);
    expect(api.reads, isEmpty);
    expect(find.byKey(const Key('memory-empty')), findsOneWidget);
    await tester.enterText(find.byKey(const Key('memory-ask')), 'grout');
    await tester.tap(find.byKey(const Key('memory-search')));
    await tester.pumpAndSettle();
    expect(api.reads.single, '/engine/memory?q=grout');
    expect(find.byKey(const Key('memory-text-1')), findsOneWidget);
  });

  testWidgets('remembering sends the words, the kind and the record, and clears the box', (tester) async {
    final api = _Api(fixtures, []);
    await _show(tester, api, about: 'party', id: 3);
    expect(api.reads.single, '/engine/memory?about=party:3');
    await tester.tap(find.byKey(const Key('memory-pick-decision')));
    await tester.enterText(find.byKey(const Key('memory-say')), 'Go with the charcoal grout');
    await tester.ensureVisible(find.byKey(const Key('memory-remember')));
    await tester.tap(find.byKey(const Key('memory-remember')));
    await tester.pumpAndSettle();
    expect(api.remembered.single, {'text': 'Go with the charcoal grout', 'kind': 'decision', 'aboutKind': 'party', 'aboutId': 3});
    expect(find.byKey(const Key('memory-text-99')), findsOneWidget);
  });

  testWidgets('withdrawing removes it from the list', (tester) async {
    final api = _Api(fixtures, [_mem(1, 'wrong customer', about: 'party', aboutId: 3)]);
    await _show(tester, api, about: 'party', id: 3);
    await tester.ensureVisible(find.byKey(const Key('memory-withdraw-1')));
    await tester.tap(find.byKey(const Key('memory-withdraw-1')));
    await tester.pumpAndSettle();
    expect(api.withdrawn, [1]);
    expect(find.byKey(const Key('memory-text-1')), findsNothing);
    expect(find.byKey(const Key('memory-empty')), findsOneWidget);
  });

  testWidgets('a refusal shows the engine\'s words and a retry', (tester) async {
    final api = _Api(fixtures, [])..refuse = const EngineResponse(404, <String, Object?>{'error': 'not_found', 'message': 'There is no such record.'});
    await _show(tester, api, about: 'party', id: 3);
    expect(find.text('There is no such record.'), findsOneWidget);
    expect(find.byKey(const Key('memory-retry')), findsOneWidget);
  });
}
