// What you can say (lib/features/setup/try_it_page.dart, lib/data/try_it.dart): the engine's examples are listed, day-one first with the later ones marked New; a question and a proposal are told apart; an unreadable answer is said plainly. Recorded client, no network.
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:the_office/data/try_it.dart';
import 'package:the_office/engine/engine_api.dart';
import 'package:the_office/features/setup/try_it_page.dart';

Future<void> _show(WidgetTester tester, Map<String, EngineResponse> fx) async {
  await tester.pumpWidget(MaterialApp(home: Scaffold(body: TryItPage(api: FixtureEngineApi(fx)))));
  await tester.pumpAndSettle();
}

void main() {
  test('only readable examples are kept', () {
    expect(parseTryIt(500, <String, Object?>{}), isEmpty);
    expect(parseTryIt(200, <String, Object?>{'result': <String, Object?>{'items': <Object?>[<String, Object?>{'id': 'a', 'say': '  ', 'kind': 'ask'}, 5, <String, Object?>{'id': 'b', 'say': 'Who owes me?', 'kind': 'ask', 'milestone': 'invoice'}]}}).single.milestone, 'invoice');
  });

  testWidgets('day-one examples first, later ones marked New, proposals say they wait', (tester) async {
    await _show(tester, <String, EngineResponse>{'read:/engine/try-it': const EngineResponse(200, <String, Object?>{'result': <String, Object?>{'items': <Object?>[
      <String, Object?>{'id': 'payment.record', 'say': 'Naidoo paid R2,000 by EFT', 'kind': 'propose', 'milestone': 'invoice'},
      <String, Object?>{'id': 'party.create', 'say': 'Add Naidoo as a customer', 'kind': 'propose', 'milestone': null},
    ]}})});
    expect(find.text('“Add Naidoo as a customer”'), findsOneWidget);
    expect(find.text('New'), findsOneWidget);
    expect(find.text('Waits for your approval'), findsNWidgets(2));
    expect(tester.getTopLeft(find.byKey(const ValueKey<String>('tryit-party.create'))).dy, lessThan(tester.getTopLeft(find.byKey(const ValueKey<String>('tryit-payment.record'))).dy));
  });

  testWidgets('an unreadable answer is said plainly', (tester) async {
    await _show(tester, <String, EngineResponse>{'read:/engine/try-it': const EngineResponse(500, <String, Object?>{})});
    expect(find.textContaining('could not load'), findsOneWidget);
  });
}
