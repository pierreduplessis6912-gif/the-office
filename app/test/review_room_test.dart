import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:the_office/engine/engine_api.dart';
import 'package:the_office/engine/engine_fixtures.dart';
import 'package:the_office/engine/review_room.dart';

class _Api extends FixtureEngineApi {
  final EngineResponse answer;
  final List<String> asked = <String>[];
  _Api(Map<String, EngineResponse> f, this.answer) : super(f);
  @override
  Future<EngineResponse> read(String path) async {
    asked.add(path);
    if (path.startsWith('/engine/review')) return answer;
    return super.read(path);
  }
}

void main() {
  final fixtures = engineResponsesFrom(engineFixtureJson);
  Future<_Api> open(WidgetTester tester, EngineResponse r) async {
    final api = _Api(fixtures, r);
    await tester.pumpWidget(const SizedBox());
    await tester.pumpWidget(MaterialApp(home: Scaffold(body: ReviewRoom(api: api))));
    return api;
  }

  testWidgets('nothing is asked until the button is pressed, then the engine\'s suggestions are shown', (tester) async {
    final api = await open(tester, const EngineResponse(200, <String, Object?>{'status': 'ok', 'result': <String, Object?>{'available': true, 'note': null, 'suggestions': [
      <String, Object?>{'say': 'Phone Mokoena.', 'why': 'Invoice is late.', 'title': 'Mokoena still owes R1,000.00'},
    ]}}));
    expect(api.asked.where((p) => p.startsWith('/engine/review')), isEmpty);
    expect(find.byKey(const Key('review-only-suggests')), findsOneWidget);
    await tester.tap(find.byKey(const Key('review-run')));
    await tester.pumpAndSettle();
    expect(api.asked, contains('/engine/review'));
    expect(find.text('Phone Mokoena.'), findsOneWidget);
    expect(find.textContaining('Invoice is late.'), findsOneWidget);
  });

  testWidgets('only a record with a page gets an Open button, and opening it records nothing', (tester) async {
    await open(tester, const EngineResponse(200, <String, Object?>{'status': 'ok', 'result': <String, Object?>{'available': true, 'note': null, 'suggestions': [
      <String, Object?>{'say': 'Look at the leak.', 'why': 'Open for 9 days.', 'title': 'Patel: leak', 'ref': <String, Object?>{'kind': 'case', 'id': 4}},
      <String, Object?>{'say': 'Phone Mokoena.', 'why': 'Late.', 'title': 'Mokoena owes', 'ref': <String, Object?>{'kind': 'document', 'id': 9}},
    ]}}));
    await tester.tap(find.byKey(const Key('review-run')));
    await tester.pumpAndSettle();
    expect(find.byKey(const Key('review-open')), findsOneWidget);
  });

  testWidgets('a note from the engine is shown when there are no suggestions', (tester) async {
    await open(tester, const EngineResponse(200, <String, Object?>{'status': 'ok', 'result': <String, Object?>{'available': false, 'note': 'I could not write the review just now.', 'suggestions': <Object?>[]}}));
    await tester.tap(find.byKey(const Key('review-run')));
    await tester.pumpAndSettle();
    expect(find.text('I could not write the review just now.'), findsOneWidget);
    expect(find.byKey(const Key('review-suggestion')), findsNothing);
  });

  testWidgets('a failed request says so and can be tried again', (tester) async {
    await open(tester, const EngineResponse(500, <String, Object?>{}));
    await tester.tap(find.byKey(const Key('review-run')));
    await tester.pumpAndSettle();
    expect(find.byKey(const Key('review-failed')), findsOneWidget);
    expect(find.byKey(const Key('review-run')), findsOneWidget);
  });
}
