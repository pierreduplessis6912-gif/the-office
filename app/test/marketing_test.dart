// The Marketing page (lib/features/marketing/marketing_page.dart). Pinned: every finished job is on it, whether anything was shown or not; it begins where there is something; the button opens the post only when it may be shown; what the posts brought in is said as the engine says it; what cannot be read is said.
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:the_office/core/office_theme.dart';
import 'package:the_office/data/marketing.dart';
import 'package:the_office/engine/engine_api.dart';
import 'package:the_office/engine/engine_fixtures.dart';
import 'package:the_office/features/marketing/marketing_page.dart';

Map<String, Object?> _job(int id, String who, String badge, String act, String words, {int looked = 0, int asked = 0, int quotes = 0, int? paid}) => <String, Object?>{'jobId': id, 'customer': who, 'what': 'Oak vinyl', 'on': '2027-01-01', 'badge': badge, 'care': false, 'act': act, 'words': words, 'photoId': null, 'brought': <String, Object?>{'looked': looked, 'asked': asked, 'quotes': quotes, 'paidMinor': paid}};

class _Api extends FixtureEngineApi {
  _Api({this.ok = true, this.ready = true, this.rated = true}) : super(engineResponsesFrom(engineFixtureJson));
  final bool ok, ready, rated;

  @override
  Future<EngineResponse> read(String path) async {
    if (path != '/engine/marketing') return super.read(path);
    if (!ok) return const EngineResponse(422, <String, Object?>{'message': 'This is not switched on for your business.'});
    return EngineResponse(200, <String, Object?>{'status': 'ok', 'result': <String, Object?>{
      'rated': rated,
      'counts': <String, Object?>{'ready': ready ? 1 : 0, 'waiting': 70, 'shown': 1},
      'total': <String, Object?>{'looked': 14, 'asked': 2, 'quotes': 1, 'paidMinor': 1840000},
      'ready': <Object?>[if (ready) _job(4, 'Koos', 'You may show it', 'post', 'Make a post')],
      'waiting': <Object?>[_job(5, 'Mrs Dube', 'Not signed off yet', 'open', 'Ask them')],
      'shown': <Object?>[_job(6, 'Mrs Naidoo', 'On Facebook', 'post', 'Post again', looked: 14, asked: 2, quotes: 1, paid: 1840000)],
    }});
  }
}

void main() {
  Future<List<int>> open(WidgetTester t, _Api api) async {
    final posts = <int>[];
    await t.pumpWidget(MaterialApp(theme: officeTheme(), home: Scaffold(body: MarketingList(api: api, post: (id) { posts.add(id); return Scaffold(body: Text('post $id')); }))));
    await t.pumpAndSettle();
    return posts;
  }

  String words(WidgetTester t, String key) => t.widget<Text>(find.byKey(Key(key))).data!;

  testWidgets('ready, not yet and shown; the button of a ready one opens its post', (t) async {
    final posts = await open(t, _Api());
    expect((words(t, 'marketing-title'), words(t, 'marketing-total')), ('One job ready to show', 'Your posts: 14 looked, 2 asked, 1 quote, R18,400.00 in.'));
    await t.tap(find.byKey(const Key('marketing-do-4')));
    await t.pumpAndSettle();
    expect(find.text('post 4'), findsOneWidget);
    expect(posts.toSet(), <int>{4});
    Navigator.of(t.element(find.text('post 4'))).pop();
    await t.pumpAndSettle();
    await t.tap(find.byKey(const Key('marketing-1')));
    await t.pumpAndSettle();
    expect(words(t, 'marketing-title'), '70 jobs not shown yet');
    expect(find.text('Mrs Dube'), findsOneWidget, reason: 'nothing was shown of it, and it is here all the same');
    expect(find.textContaining('And 69 older ones'), findsOneWidget, reason: 'a list that is cut says so');
    await t.tap(find.byKey(const Key('marketing-2')));
    await t.pumpAndSettle();
    expect(words(t, 'marketing-came-6'), '14 looked, 2 asked, 1 quote, R18,400.00 in');
  });

  testWidgets('it begins where there is something, and what cannot be read is said', (t) async {
    await open(t, _Api(ready: false));
    expect(words(t, 'marketing-title'), '70 jobs not shown yet');
    await t.pumpWidget(const SizedBox());
    await open(t, _Api(ok: false));
    expect(words(t, 'marketing-wait'), contains('not switched on for your business'), reason: 'the reason, not only that it failed');
  });

  testWidgets('no rating link saved: it says so, and where to add it', (t) async {
    await open(t, _Api());
    expect(find.byKey(const Key('rating-set-up')), findsNothing);
    await t.pumpWidget(const SizedBox());
    await open(t, _Api(rated: false));
    expect(find.byKey(const Key('rating-set-up')), findsOneWidget);
  });

  test('the address of a post is read, and a refusal is no address', () async {
    expect(await postLink(_Link(200), 4, 'facebook'), 'https://x/p/oak-4-facebook');
    expect(await postLink(_Link(409), 4, 'facebook'), isNull);
  });
}

class _Link extends FixtureEngineApi {
  _Link(this.status) : super(engineResponsesFrom(engineFixtureJson));
  final int status;
  @override
  Future<EngineResponse> read(String path) async {
    final q = Uri.parse(path).queryParameters;
    return EngineResponse(status, <String, Object?>{'result': <String, Object?>{'url': 'https://x/p/oak-${q['jobId']}-${q['where']}'}});
  }
}
