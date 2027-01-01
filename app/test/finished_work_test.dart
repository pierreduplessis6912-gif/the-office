// The finished work on the job's page and the post made of it (lib/features/finished). Pinned: it is sent with its paper; without a yes there is no post; a member who asked says so; one place at a time through the share screen, noted only when an app took it; the words are the person's own to change.
import 'dart:typed_data';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:the_office/core/office_theme.dart';
import 'package:the_office/data/approvable.dart';
import 'package:the_office/data/share_picture.dart';
import 'package:the_office/data/sign_off.dart';
import 'package:the_office/engine/engine_api.dart';
import 'package:the_office/engine/engine_fixtures.dart';
import 'package:the_office/features/finished/finished_card.dart';
import 'package:the_office/features/finished/post_page.dart';
import 'package:the_office/features/finished/post_picture.dart';

// one white dot, as a picture
final Uint8List _dot = Uint8List.fromList(<int>[137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82, 0, 0, 0, 1, 0, 0, 0, 1, 8, 6, 0, 0, 0, 31, 21, 196, 137, 0, 0, 0, 13, 73, 68, 65, 84, 120, 156, 99, 248, 255, 255, 255, 127, 0, 9, 251, 3, 253, 42, 134, 227, 138, 0, 0, 0, 0, 73, 69, 78, 68, 174, 66, 96, 130]);

Map<String, Object?> _state({bool? show, String? by, String? signed, List<String> problems = const <String>[], bool done = true}) => <String, Object?>{
      'jobId': 4, 'done': done, 'customer': 'Mrs Ward', 'sendWith': 60, 'signedBy': signed, 'signedOn': signed == null ? null : '2027-01-04', 'problems': <Object?>[for (final p in problems) <String, Object?>{'note': p, 'on': '2027-01-04', 'photoId': 9}],
      'show': show, 'showBy': by, 'showOn': show == null ? null : '2027-01-04', 'shown': <Object?>[], 'reviewLink': null, 'business': 'Sample Floors', 'before': <int>[1], 'after': <int>[3, 4], 'words': <String>['Oak vinyl, finished in two days. Ask us.', 'Before and after. Oak vinyl.'], 'shorts': <String>['Two days. All done.', 'Before and after'],
    };

class _Api extends FixtureEngineApi implements SignOffApi, HeldEdits {
  _Api(this.now) : super(engineResponsesFrom(engineFixtureJson));
  Map<String, Object?> now;
  final List<Map<String, Object?>> said = <Map<String, Object?>>[];
  @override
  Future<EngineResponse> jobSignOff(int jobId) async => EngineResponse(200, <String, Object?>{'status': 'ok', 'result': now});
  @override
  Future<EngineResponse> jobShow(Map<String, Object?> body) async {
    said.add(body);
    if (body['allowed'] is bool) now = <String, Object?>{...now, 'show': body['allowed'], 'showBy': 'member'};
    return const EngineResponse(200, <String, Object?>{'status': 'ok'});
  }

  @override
  Future<List<int>?> evidencePhoto(int photoId) async => _dot;
  @override
  Future<EngineResponse> editHeld(int actionId, String seen, Map<String, String> changes) async => const EngineResponse(404, null);
  @override
  Future<EngineResponse> confirmSeen(int actionId, String seen) async => const EngineResponse(404, null);
}

void main() {
  Future<void> card(WidgetTester t, _Api api) async {
    t.view.physicalSize = const Size(400, 1400);
    t.view.devicePixelRatio = 1;
    addTearDown(t.view.reset);
    await t.pumpWidget(MaterialApp(theme: officeTheme(), home: Scaffold(body: SingleChildScrollView(child: FinishedCard(api: api, jobId: 4)))));
    await t.pumpAndSettle();
  }

  testWidgets('finished: it is sent with its invoice, and there is no post before somebody said yes', (t) async {
    final api = _Api(_state());
    await card(t, api);
    expect(find.text('Send it to them'), findsOneWidget);
    expect(find.textContaining('does not wait for it'), findsOneWidget, reason: 'the money does not wait');
    expect(find.byKey(const Key('finished-post')), findsNothing);
    await t.tap(find.byKey(const Key('finished-allow')));
    await t.pumpAndSettle();
    expect(api.said, isEmpty, reason: 'first it is asked whether they really did');
    await t.tap(find.byKey(const Key('finished-asked')));
    await t.pumpAndSettle();
    expect(api.said.single, <String, Object?>{'jobId': 4, 'allowed': true});
    expect(find.byKey(const Key('finished-post')), findsOneWidget);
  });

  testWidgets('what they said stands there, and their own no cannot be passed by', (t) async {
    await card(t, _Api(_state(show: false, by: 'customer', signed: 'Thandi Ward', problems: <String>['The strip is loose'])));
    expect(find.textContaining('Signed off by Thandi Ward, 4 Jan 2027'), findsOneWidget);
    expect(find.text('They said: The strip is loose'), findsOneWidget);
    expect(find.byKey(const Key('finished-problem-photo-9')), findsOneWidget, reason: 'the photo they added');
    expect(find.byKey(const Key('finished-allow')), findsNothing);
    expect(find.byKey(const Key('finished-post')), findsNothing);
  });

  testWidgets('nothing of it while the work is not done', (t) async {
    await card(t, _Api(_state(done: false)));
    expect(find.byKey(const Key('finished-card')), findsNothing);
  });

  testWidgets('a post: one place after the other, and only what an app took is noted', (t) async {
    final api = _Api(_state(show: true, by: 'customer')), drawn = <String>[], shared = <String>[];
    var answer = Shared.closed;
    String? copied;
    t.binding.defaultBinaryMessenger.setMockMethodCallHandler(SystemChannels.platform, (c) async {
      if (c.method == 'Clipboard.setData') copied = (c.arguments as Map)['text'] as String;
      return null;
    });
    addTearDown(() => t.binding.defaultBinaryMessenger.setMockMethodCallHandler(SystemChannels.platform, null));
    t.view.physicalSize = const Size(400, 1500);
    t.view.devicePixelRatio = 1;
    addTearDown(t.view.reset);
    await t.pumpWidget(MaterialApp(theme: officeTheme(), home: PostPage(
      api: api,
      work: parseSignOff(200, <String, Object?>{'result': _state(show: true, by: 'customer')})!,
      draw: ({required before, required after, required place, required business, required line}) async { drawn.add('${place.name}${before == null ? '' : ' both'} $business: $line'); return <Uint8List>[_dot, if (place == PostPlace.instagram && before != null) _dot]; },
      share: (p, words, name) async { shared.add(words); return answer; },
    )));
    await t.pumpAndSettle();
    expect(drawn.last, 'facebook both Sample Floors: Two days. All done.');
    expect(find.textContaining('said yes on their page, 4 Jan 2027'), findsOneWidget);
    await t.enterText(find.byKey(const Key('post-words')), 'My own words.');
    await t.pump();
    expect(t.widget<Text>(find.byKey(const Key('post-reads'))).data, 'My own words.', reason: 'it is seen as it will be read');
    await t.tap(find.byKey(const Key('post-go')));
    await t.pumpAndSettle();
    expect((shared.single, copied), ('My own words.', 'My own words.'));
    expect(find.text('Nothing was shared.'), findsOneWidget);
    expect(api.said, isEmpty, reason: 'closed without choosing an app: nothing is noted');
    answer = Shared.sent;
    await t.tap(find.byKey(const Key('post-go')));
    await t.pumpAndSettle();
    expect(api.said.single, <String, Object?>{'jobId': 4, 'where': 'facebook', 'photoIds': <int>[1, 4]});
    expect(t.widget<Text>(find.byKey(const Key('post-title'))).data, 'Now Instagram');
    await t.tap(find.byKey(const Key('post-only-after')));
    await t.pumpAndSettle();
    expect(drawn.last, startsWith('instagram Sample'));
    await t.tap(find.byKey(const Key('post-go')));
    await t.pumpAndSettle();
    await t.tap(find.byKey(const Key('post-go')));
    await t.pumpAndSettle();
    expect(api.said.map((s) => s['where']), <String>['facebook', 'instagram', 'whatsapp']);
    expect(t.widget<Text>(find.byKey(const Key('post-title'))).data, 'It is out there');
  });

  testWidgets('the picture itself is drawn in the size of its place', (t) async {
    await t.runAsync(() async {
      for (final p in PostPlace.values) {
        final all = await drawPost(before: _dot, after: _dot, place: p, business: 'Sample Floors', line: 'Two days. New floor.'), b = all.first, d = ByteData.sublistView(b);
        expect(all.length, p == PostPlace.instagram ? 2 : 1, reason: 'on Instagram the one from before comes behind it');
        expect(Size(d.getUint32(16).toDouble(), d.getUint32(20).toDouble()), placeSizes[p]);
      }
    });
  });
}
