// "Should I remember that?" (lib/core/ui/lesson_offer.dart): only under an approved card, only when the engine found an expression, kept only on a yes, and in the person's own words when they change them.
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:the_office/core/ui/lesson_offer.dart';
import 'package:the_office/data/glossary.dart';
import 'package:the_office/engine/engine_api.dart';

class _Api extends FixtureEngineApi implements GlossaryWriter {
  _Api(this.lesson) : super(<String, EngineResponse>{});
  final Object? lesson;
  final List<List<String>> saved = <List<String>>[];
  int status = 200;

  @override
  Future<EngineResponse> read(String path) async {
    if (path == '/engine/lesson?action=7') return EngineResponse(200, <String, Object?>{'status': 'ok', 'lesson': lesson});
    return super.read(path);
  }

  @override
  Future<EngineResponse> saveWord(String term, String meaning) async {
    saved.add(<String>[term, meaning]);
    return EngineResponse(status, <String, Object?>{if (status != 200) 'message': 'The glossary is full (100 words). Remove one first.'});
  }
}

Future<void> _open(WidgetTester t, _Api api) async {
  await t.pumpWidget(MaterialApp(key: UniqueKey(), home: Scaffold(body: LessonOffer(api: api, actionId: 7))));
  await t.pumpAndSettle();
}

const Map<String, Object?> _corner = <String, Object?>{'term': 'the corner place', 'meaning': 'Ward'};

void main() {
  setUp(LessonOffer.refused.clear);

  testWidgets('nothing to learn: nothing is shown', (t) async {
    await _open(t, _Api(null));
    expect(find.byType(TextField), findsNothing);
    expect(find.byKey(const Key('lesson-ask')), findsNothing);
  });

  testWidgets('kept on a yes, in their own words', (t) async {
    final api = _Api(_corner);
    await _open(t, api);
    expect(find.textContaining('the corner place'), findsOneWidget);
    expect(api.saved, isEmpty, reason: 'nothing is kept by showing it');
    await t.enterText(find.byKey(const Key('lesson-meaning')), 'Ward, on Palm Road');
    await t.tap(find.byKey(const Key('lesson-keep')));
    await t.pumpAndSettle();
    expect(api.saved, <List<String>>[<String>['the corner place', 'Ward, on Palm Road']]);
    expect(find.byKey(const Key('lesson-done')), findsOneWidget);
  });

  testWidgets('no is no, and it is not asked again', (t) async {
    final api = _Api(_corner);
    await _open(t, api);
    await t.tap(find.byKey(const Key('lesson-no')));
    await t.pumpAndSettle();
    expect(find.byKey(const Key('lesson-ask')), findsNothing);
    await _open(t, api);
    expect(find.byKey(const Key('lesson-ask')), findsNothing);
    expect(api.saved, isEmpty);
  });

  testWidgets('an empty meaning is not sent, and the reason it was not kept is said', (t) async {
    final api = _Api(_corner)..status = 409;
    await _open(t, api);
    await t.enterText(find.byKey(const Key('lesson-meaning')), ' ');
    await t.tap(find.byKey(const Key('lesson-keep')));
    await t.pumpAndSettle();
    expect(api.saved, isEmpty);
    await t.enterText(find.byKey(const Key('lesson-meaning')), 'Ward');
    await t.tap(find.byKey(const Key('lesson-keep')));
    await t.pumpAndSettle();
    expect(find.textContaining('The glossary is full'), findsOneWidget);
    expect(find.byKey(const Key('lesson-keep')), findsOneWidget);
  });
}
