// Your words (lib/features/glossary/glossary_page.dart, lib/data/glossary.dart): the words are listed, a word can be added, changed (tap it, save again) or removed, and a refusal is said in the server's words.
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:the_office/data/glossary.dart';
import 'package:the_office/engine/engine_api.dart';
import 'package:the_office/features/glossary/glossary_page.dart';

EngineResponse _list(List<Map<String, Object?>> terms) => EngineResponse(200, <String, Object?>{'status': 'ok', 'result': <String, Object?>{'measure': 'glossary', 'terms': terms, 'max': 100}});

class _GApi extends FixtureEngineApi implements GlossaryWriter {
  final List<List<String>> saved = <List<String>>[];
  final List<int> removed = <int>[];
  List<Map<String, Object?>> terms;
  EngineResponse? saveAnswer;
  _GApi(this.terms, {this.saveAnswer}) : super(<String, EngineResponse>{});

  @override
  Future<EngineResponse> read(String path) async {
    if (path == '/engine/glossary') return _list(terms);
    return super.read(path);
  }

  @override
  Future<EngineResponse> saveWord(String term, String meaning) async {
    saved.add(<String>[term, meaning]);
    return saveAnswer ?? EngineResponse(200, <String, Object?>{'status': 'ok', 'result': <String, Object?>{'memoryId': 7, 'term': term, 'meaning': meaning, 'replaced': terms.any((t) => t['term'] == term)}});
  }

  @override
  Future<EngineResponse> withdrawMemory({required int memoryId, String? reason}) async {
    removed.add(memoryId);
    terms = <Map<String, Object?>>[for (final t in terms) if (t['id'] != memoryId) t];
    return const EngineResponse(200, <String, Object?>{'status': 'ok'});
  }
}

Future<void> _show(WidgetTester tester, EngineApi api) async {
  tester.view.physicalSize = const Size(800, 2400);
  tester.view.devicePixelRatio = 1;
  addTearDown(tester.view.reset);
  await tester.pumpWidget(MaterialApp(home: Scaffold(body: GlossaryPage(key: UniqueKey(), api: api))));
  await tester.pumpAndSettle();
}

const _slate = <String, Object?>{'id': 4, 'term': 'the slate', 'meaning': 'he pays at the end of the month'};

void main() {
  test('only a readable glossary is kept', () {
    expect(parseGlossary(500, <String, Object?>{}), isNull);
    expect(parseGlossary(200, <String, Object?>{'result': <String, Object?>{'terms': 'x'}}), isNull);
    final g = parseGlossary(200, _list(<Map<String, Object?>>[_slate, <String, Object?>{'id': 'x', 'term': 'bad'}]).body)!;
    expect(g.words.length, 1);
    expect(g.words.single.term, 'the slate');
    expect(g.max, 100);
  });

  test('a word is checked before anything is sent', () {
    expect(wordProblem('', 'x'), isNotNull);
    expect(wordProblem('a=b', 'x'), isNotNull);
    expect(wordProblem('word', ''), isNotNull);
    expect(wordProblem('word', 'a {thing}'), isNotNull);
    expect(wordProblem('x' * 61, 'x'), isNotNull);
    expect(wordProblem('the slate', 'pays monthly'), isNull);
  });

  testWidgets('the words are listed; an empty glossary says so', (tester) async {
    await _show(tester, _GApi(<Map<String, Object?>>[_slate]));
    expect(find.text('the slate'), findsOneWidget);
    expect(find.text('he pays at the end of the month'), findsOneWidget);
    await _show(tester, _GApi(<Map<String, Object?>>[]));
    expect(find.byKey(const Key('glossary-empty')), findsOneWidget);
  });

  testWidgets('a word is added; an incomplete one sends nothing', (tester) async {
    final api = _GApi(<Map<String, Object?>>[]);
    await _show(tester, api);
    await tester.tap(find.byKey(const Key('glossary-save')));
    await tester.pumpAndSettle();
    expect(api.saved, isEmpty);
    expect(find.byKey(const Key('glossary-message')), findsOneWidget);
    await tester.enterText(find.byKey(const Key('glossary-term')), 'grippers');
    await tester.enterText(find.byKey(const Key('glossary-meaning')), 'the smooth-edge strips at the wall');
    await tester.tap(find.byKey(const Key('glossary-save')));
    await tester.pumpAndSettle();
    expect(api.saved, <List<String>>[<String>['grippers', 'the smooth-edge strips at the wall']]);
    expect(find.text('Added.'), findsOneWidget);
  });

  testWidgets('tapping a word puts it in the form, and saving changes it', (tester) async {
    final api = _GApi(<Map<String, Object?>>[_slate]);
    await _show(tester, api);
    await tester.tap(find.byKey(const ValueKey<String>('glossary-word-4')));
    await tester.pumpAndSettle();
    expect(find.widgetWithText(TextField, 'the slate'), findsOneWidget);
    await tester.enterText(find.byKey(const Key('glossary-meaning')), 'pays on the last Friday');
    await tester.tap(find.byKey(const Key('glossary-save')));
    await tester.pumpAndSettle();
    expect(api.saved.single, <String>['the slate', 'pays on the last Friday']);
    expect(find.textContaining('Changed'), findsOneWidget);
  });

  testWidgets('a word can be removed', (tester) async {
    final api = _GApi(<Map<String, Object?>>[_slate]);
    await _show(tester, api);
    await tester.tap(find.byKey(const ValueKey<String>('glossary-remove-4')));
    await tester.pumpAndSettle();
    expect(api.removed, <int>[4]);
    expect(find.byKey(const Key('glossary-empty')), findsOneWidget);
  });

  testWidgets('a refusal is shown in the server\'s words', (tester) async {
    final api = _GApi(<Map<String, Object?>>[], saveAnswer: const EngineResponse(422, <String, Object?>{'error': 'invalid_input', 'message': 'That looks private, so it was not added.'}));
    await _show(tester, api);
    await tester.enterText(find.byKey(const Key('glossary-term')), 'pin');
    await tester.enterText(find.byKey(const Key('glossary-meaning')), 'the code is 1234');
    await tester.tap(find.byKey(const Key('glossary-save')));
    await tester.pumpAndSettle();
    expect(find.textContaining('looks private'), findsOneWidget);
  });

  testWidgets('an unreadable answer is said plainly, and an app that cannot save offers no form', (tester) async {
    await _show(tester, FixtureEngineApi(<String, EngineResponse>{'read:/engine/glossary': const EngineResponse(500, <String, Object?>{})}));
    expect(find.textContaining('could not load'), findsOneWidget);
    await _show(tester, FixtureEngineApi(<String, EngineResponse>{'read:/engine/glossary': _list(<Map<String, Object?>>[_slate])}));
    expect(find.byKey(const Key('glossary-save')), findsNothing);
    expect(find.textContaining('not available'), findsOneWidget);
  });
}
