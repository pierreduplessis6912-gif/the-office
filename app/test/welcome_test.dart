// The welcome (lib/features/setup/welcome_page.dart): one question, the name is proposed and only recorded when the owner says "Yes, that is my business"; "Not now" records nothing; a refusal or an offline engine says so and records nothing. Recorded client, no network.
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:the_office/data/setup_next.dart';
import 'package:the_office/engine/engine_api.dart';
import 'package:the_office/features/setup/welcome_page.dart';

class _WApi extends FixtureEngineApi {
  _WApi({this.hold = true, this.confirmStatus = 200, this.throws = false}) : super(<String, EngineResponse>{});
  final bool hold;
  final int confirmStatus;
  final bool throws;
  final List<(String, Map<String, Object?>)> sent = <(String, Map<String, Object?>)>[];
  final List<int> confirmed = <int>[];

  @override
  Future<EngineResponse> propose(String capability, Map<String, Object?> payload, String transcript) async {
    if (throws) throw Exception('offline');
    sent.add((capability, payload));
    return hold ? const EngineResponse(200, <String, Object?>{'status': 'held', 'actionId': 11, 'message': 'x'}) : const EngineResponse(422, <String, Object?>{'error': 'invalid_input', 'message': 'That name cannot be used.'});
  }

  @override
  Future<EngineResponse> confirm(int actionId) async {
    confirmed.add(actionId);
    return EngineResponse(confirmStatus, <String, Object?>{'status': 'confirmed'});
  }
}

Future<int> _show(WidgetTester tester, _WApi api) async {
  var done = 0;
  WelcomePage.seen = false;
  await tester.pumpWidget(MaterialApp(home: Scaffold(body: WelcomePage(api: api, onDone: () => done++))));
  await tester.pumpAndSettle();
  return done;
}

void main() {
  test('only an engine that says first run shows the welcome', () {
    expect(parseFirstRun(200, <String, Object?>{'result': <String, Object?>{'firstRun': true}}), isTrue);
    expect(parseFirstRun(200, <String, Object?>{'result': <String, Object?>{'firstRun': false}}), isFalse);
    expect(parseFirstRun(403, <String, Object?>{'result': <String, Object?>{'firstRun': true}}), isFalse, reason: 'a member who may not manage the business is not welcomed');
    expect(parseFirstRun(200, null), isFalse);
  });

  testWidgets('says hello, asks one question, and records nothing until the owner says yes', (tester) async {
    final api = _WApi();
    var done = 0;
    WelcomePage.seen = false;
    await tester.pumpWidget(MaterialApp(home: Scaffold(body: WelcomePage(api: api, onDone: () => done++))));
    expect(find.byKey(const Key('welcome-hello')), findsOneWidget);
    await tester.enterText(find.byKey(const Key('welcome-name')), 'Zulu Interiors');
    await tester.tap(find.byKey(const Key('welcome-continue')));
    await tester.pumpAndSettle();
    expect(api.sent.single.$1, 'business.profile.set');
    expect(api.sent.single.$2, <String, Object?>{'legalName': 'Zulu Interiors'});
    expect(api.confirmed, isEmpty, reason: 'proposing is not approving');
    expect(done, 0);
    expect(find.text('Your business is called "Zulu Interiors". Is that right?'), findsOneWidget);
    await tester.tap(find.byKey(const Key('welcome-yes')));
    await tester.pumpAndSettle();
    expect(api.confirmed, [11]);
    expect(done, 1);
    expect(WelcomePage.seen, isTrue);
  });

  testWidgets('"Change it" goes back to the question and nothing is approved', (tester) async {
    final api = _WApi();
    await _show(tester, api);
    await tester.enterText(find.byKey(const Key('welcome-name')), 'Zulu Interiors');
    await tester.tap(find.byKey(const Key('welcome-continue')));
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('welcome-change')));
    await tester.pumpAndSettle();
    expect(find.byKey(const Key('welcome-name')), findsOneWidget);
    expect(api.confirmed, isEmpty);
  });

  testWidgets('"Not now" leaves and records nothing', (tester) async {
    final api = _WApi();
    var done = 0;
    WelcomePage.seen = false;
    await tester.pumpWidget(MaterialApp(home: Scaffold(body: WelcomePage(api: api, onDone: () => done++))));
    await tester.tap(find.byKey(const Key('welcome-not-now')));
    await tester.pumpAndSettle();
    expect(done, 1);
    expect(api.sent, isEmpty);
    expect(api.confirmed, isEmpty);
    expect(WelcomePage.seen, isTrue);
  });

  testWidgets('a name that is too short or empty sends nothing', (tester) async {
    final api = _WApi();
    await _show(tester, api);
    await tester.tap(find.byKey(const Key('welcome-continue')));
    await tester.enterText(find.byKey(const Key('welcome-name')), 'A');
    await tester.tap(find.byKey(const Key('welcome-continue')));
    await tester.pumpAndSettle();
    expect(api.sent, isEmpty);
  });

  testWidgets('a refusal is shown in the engine\'s words and nothing is approved', (tester) async {
    final api = _WApi(hold: false);
    await _show(tester, api);
    await tester.enterText(find.byKey(const Key('welcome-name')), 'Zulu Interiors');
    await tester.tap(find.byKey(const Key('welcome-continue')));
    await tester.pumpAndSettle();
    expect(find.text('That name cannot be used.'), findsOneWidget);
    expect(api.confirmed, isEmpty);
  });

  testWidgets('an offline engine says so, and an approval that fails does not leave the welcome', (tester) async {
    await _show(tester, _WApi(throws: true));
    await tester.enterText(find.byKey(const Key('welcome-name')), 'Zulu Interiors');
    await tester.tap(find.byKey(const Key('welcome-continue')));
    await tester.pumpAndSettle();
    expect(find.byKey(const Key('welcome-failed')), findsOneWidget);

    final api = _WApi(confirmStatus: 409);
    var done = 0;
    WelcomePage.seen = false;
    await tester.pumpWidget(MaterialApp(home: Scaffold(body: WelcomePage(api: api, onDone: () => done++))));
    await tester.enterText(find.byKey(const Key('welcome-name')), 'Zulu Interiors');
    await tester.tap(find.byKey(const Key('welcome-continue')));
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('welcome-yes')));
    await tester.pumpAndSettle();
    expect(done, 0);
    expect(find.text('That could not be recorded. You can try again.'), findsOneWidget);
  });

  testWidgets('once the name is on record the business card is offered, and can be left', (tester) async {
    var done = 0;
    WelcomePage.seen = false;
    await tester.pumpWidget(MaterialApp(home: Scaffold(body: WelcomePage(api: _WApi(), onDone: () => done++, card: (_) => const Scaffold(body: Text('the card screen'))))));
    await tester.enterText(find.byKey(const Key('welcome-name')), 'Zulu Interiors');
    await tester.tap(find.byKey(const Key('welcome-continue')));
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('welcome-yes')));
    await tester.pumpAndSettle();
    expect(find.text('Zulu Interiors is on record.'), findsOneWidget);
    expect(done, 0);
    await tester.tap(find.byKey(const Key('welcome-card')));
    await tester.pumpAndSettle();
    expect(find.text('the card screen'), findsOneWidget);
    tester.state<NavigatorState>(find.byType(Navigator)).pop();
    await tester.pumpAndSettle();
    expect(done, 1);
  });
}
