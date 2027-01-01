// Everybody from quote to paid on one line (lib/features/quoting/path_page.dart). Pinned: what is still to come and what a yes would add stand apart; the first stop where somebody waits is open; a stop with nobody does not open; a customer opens their own path; an answer that cannot be read is said, never a zero.
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:the_office/core/office_theme.dart';
import 'package:the_office/data/quote_path.dart';
import 'package:the_office/engine/engine_api.dart';
import 'package:the_office/engine/engine_fixtures.dart';
import 'package:the_office/features/quoting/after_yes_page.dart';
import 'package:the_office/features/quoting/path_page.dart';

Map<String, Object?> _who(int id, String name, int minor, String says, [String? act]) => <String, Object?>{'quotationId': id, 'number': id, 'customer': name, 'amountMinor': minor, 'says': says, 'act': act};
Map<String, Object?> _stop(String stop, List<Map<String, Object?>> who) => <String, Object?>{'stop': stop, 'count': who.length, 'amountMinor': who.fold<int>(0, (t, w) => t + (w['amountMinor']! as int)), 'waits': who.where((w) => w['act'] != null).length, 'who': who};

class _Api extends FixtureEngineApi implements QuotePathApi {
  _Api({this.ok = true, this.finished = true}) : super(engineResponsesFrom(engineFixtureJson));
  final bool ok, finished;

  @override
  Future<EngineResponse> quotePath() async => !ok
      ? const EngineResponse(500, <String, Object?>{'error': 'x'})
      : EngineResponse(200, <String, Object?>{'status': 'ok', 'result': <String, Object?>{
          'toComeMinor': 2820000, 'ifAllYesMinor': 8930000,
          'stops': <Object?>[_stop('yes', [_who(1, 'Bon Hotel', 8930000, '3 days')]), _stop('deposit', [_who(2, 'Mr Ward', 2256000, 'They say they paid', 'Is it in?')]), _stop('material', []), _stop('work', [_who(3, 'James', 564000, 'From 2027-01-05')]), _stop('last', []), _stop('paid', []), _stop('marketing', [if (finished) <String, Object?>{..._who(0, 'Koos', 0, 'You may show it', 'Make a post'), 'jobId': 9}])],
        }});
}

void main() {
  Future<void> open(WidgetTester t, _Api api) async {
    await t.pumpWidget(MaterialApp(theme: officeTheme(), home: Scaffold(body: QuotePathList(api: api, post: (id) => Text('post $id')))));
    await t.pumpAndSettle();
  }

  String words(WidgetTester t, String key) => t.widget<Text>(find.byKey(Key(key))).data!;

  testWidgets('money to come and money that may come stand apart, and the one who waits is open', (t) async {
    await open(t, _Api());
    expect(words(t, 'path-to-come'), 'R28,200.00 still to come');
    expect(words(t, 'path-if-yes'), 'And R89,300.00 more if they all say yes.');
    expect(find.text('Is it in?'), findsOneWidget);
    expect(words(t, 'path-under-yes'), 'Bon Hotel');
    await t.tap(find.byKey(const Key('path-stop-material')));
    await t.pumpAndSettle();
    expect(find.text('Is it in?'), findsOneWidget, reason: 'nobody is there, so nothing opens');
    await t.tap(find.byKey(const Key('path-stop-work')));
    await t.pumpAndSettle();
    expect(find.text('Is it in?'), findsNothing);
    expect(find.textContaining('From 5 Jan'), findsOneWidget);
    await t.tap(find.byKey(const Key('path-who-3')));
    await t.pumpAndSettle();
    expect(find.byType(AfterYesPage), findsOneWidget);
  });

  testWidgets('Marketing is always the last stop, with no money, and opens the post', (t) async {
    t.view.physicalSize = const Size(1100, 3200);
    addTearDown(t.view.reset);
    await open(t, _Api(finished: false));
    expect(words(t, 'path-under-marketing'), 'Finished jobs come here by themselves');
    await t.pumpWidget(const SizedBox());
    await open(t, _Api());
    expect(words(t, 'path-under-marketing'), 'Koos: you may show it');
    await t.tap(find.byKey(const Key('path-stop-marketing')));
    await t.pumpAndSettle();
    expect(find.descendant(of: find.byKey(const Key('path-job-9')), matching: find.textContaining('R0')), findsNothing);
    await t.tap(find.byKey(const Key('path-job-9')));
    await t.pumpAndSettle();
    expect(find.text('post 9'), findsOneWidget);
  });

  testWidgets('what cannot be read is said, never shown as nothing to come', (t) async {
    await open(t, _Api(ok: false));
    expect(words(t, 'path-wait'), contains('could not be read'));
    expect(find.textContaining('still to come'), findsNothing);
  });
}
