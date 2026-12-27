import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:the_office/engine/engine_api.dart';
import 'package:the_office/engine/engine_fixtures.dart';
import 'package:the_office/engine/print_button.dart';
import 'package:the_office/engine/shared_links_page.dart';

Map<String, Object?> _share(String id, String status, {int opens = 0, String? first, String? last, String? by, String? why}) => {
      'shareId': id, 'documentId': 7, 'status': status, 'createdAt': '2026-11-30 09:15:02', 'createdBy': 'owner@example.com', 'expiresAt': '2027-01-29T09:15:02.000Z',
      'opens': opens, 'firstOpenedAt': first, 'lastOpenedAt': last, 'revokedAt': status == 'revoked' ? '2026-11-30 10:00:00' : null, 'revokedBy': by, 'reason': why,
    };

class _Api extends FixtureEngineApi {
  List<Map<String, Object?>> shares;
  final List<String> reads = <String>[];
  final List<Map<String, Object?>> revoked = <Map<String, Object?>>[];
  EngineResponse? listAnswer;
  _Api(super.fixtures, this.shares);

  @override
  Future<EngineResponse> read(String path) async {
    reads.add(path);
    return listAnswer ?? EngineResponse(200, <String, Object?>{'status': 'ok', 'result': <String, Object?>{'documentId': 7, 'shares': shares}});
  }

  @override
  Future<EngineResponse> revokeShares({required int documentId, String? shareId}) async {
    revoked.add({'documentId': documentId, 'shareId': shareId});
    shares = [for (final s in shares) if (shareId == null || s['shareId'] == shareId) {...s, 'status': 'revoked'} else s];
    return const EngineResponse(200, <String, Object?>{'status': 'ok', 'result': <String, Object?>{'revoked': 1}});
  }
}

Future<void> _show(WidgetTester tester, _Api api) async {
  await tester.pumpWidget(MaterialApp(home: SharedLinksPage(key: UniqueKey(), api: api, documentId: 7)));
  await tester.pumpAndSettle();
}

void main() {
  final fixtures = engineResponsesFrom(engineFixtureJson);

  test('the engine\'s list is read; a damaged row is left out; the engine\'s words are kept when it refuses', () {
    final ok = parseSharedLinks(200, {'status': 'ok', 'result': {'shares': [_share('a', 'active', opens: 2, first: '2026-11-30 09:20:00', last: '2026-11-30 11:04:12'), {'status': 'active'}]}});
    expect(ok.links, hasLength(1));
    expect(opensWords(ok.links!.single), 'Opened 2 times, last ${shortTime('2026-11-30 11:04:12')}');
    expect(opensWords(parseSharedLinks(200, {'status': 'ok', 'result': {'shares': [_share('b', 'active')]}}).links!.single), 'Not opened yet');
    expect(opensWords(parseSharedLinks(200, {'status': 'ok', 'result': {'shares': [_share('c', 'active', opens: 1, first: '2026-11-30 09:20:00', last: '2026-11-30 09:20:00')]}}).links!.single), 'Opened ${shortTime('2026-11-30 09:20:00')}');
    final no = parseSharedLinks(404, {'error': 'not_found', 'message': 'There is no such record.'});
    expect(no.links, isNull);
    expect(no.message, 'There is no such record.');
    expect(statusWords('revoked'), 'Stopped');
  });

  testWidgets('each link shows whether it works and whether it was opened', (tester) async {
    final api = _Api(fixtures, [_share('a', 'active', opens: 2, first: '2026-11-30 09:20:00', last: '2026-11-30 11:04:12'), _share('b', 'revoked', by: 'owner@example.com', why: 'wrong person'), _share('c', 'expired')]);
    await _show(tester, api);
    expect(api.reads.single, '/engine/shares?document=7');
    expect(find.byKey(const Key('link-opens-a')).evaluate().isNotEmpty, isTrue);
    expect(find.text('Opened 2 times, last ${shortTime('2026-11-30 11:04:12')}'), findsOneWidget);
    expect(find.text('Working'), findsOneWidget);
    expect(find.textContaining('Stopped '), findsOneWidget);
    expect(find.text('Expired'), findsOneWidget);
    expect(find.textContaining('wrong person'), findsOneWidget);
    expect(find.byKey(const Key('link-stop-a')), findsOneWidget);
    expect(find.byKey(const Key('link-stop-b')), findsNothing);
    expect(find.byKey(const Key('links-stop-all')), findsNothing);
  });

  testWidgets('stopping one link asks the engine for that link only, then shows it stopped', (tester) async {
    final api = _Api(fixtures, [_share('a', 'active'), _share('b', 'active')]);
    await _show(tester, api);
    await tester.tap(find.byKey(const Key('link-stop-a')));
    await tester.pumpAndSettle();
    expect(api.revoked, isEmpty, reason: 'it cannot be undone, so it is asked');
    await tester.tap(find.byKey(const Key('link-sure')));
    await tester.pumpAndSettle();
    expect(api.revoked.single, {'documentId': 7, 'shareId': 'a'});
    expect(find.textContaining('Stopped '), findsOneWidget);
    expect(find.byKey(const Key('link-stop-b')), findsOneWidget);
  });

  testWidgets('with several working links one tap stops them all', (tester) async {
    final api = _Api(fixtures, [_share('a', 'active'), _share('b', 'active')]);
    await _show(tester, api);
    expect(find.text('Stop all 2 working links'), findsOneWidget);
    await tester.tap(find.byKey(const Key('links-stop-all')));
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('link-sure')));
    await tester.pumpAndSettle();
    expect(api.revoked.single, {'documentId': 7, 'shareId': null});
    expect(find.textContaining('Stopped '), findsNWidgets(2));
  });

  testWidgets('all links in one list: each says what it opens and for whom, the working ones first, and stopping one names its own document', (tester) async {
    final api = _Api(fixtures, [{..._share('a', 'active'), 'documentId': 9, 'title': 'Quotation #9', 'to': 'Mrs Naidoo'}, {..._share('b', 'active'), 'documentId': 8, 'title': 'Quotation #8', 'to': 'Mrs Naidoo', 'replaced': true}, {..._share('c', 'revoked'), 'documentId': 7, 'title': 'Invoice #7', 'to': 'Dube'}]);
    await tester.pumpWidget(MaterialApp(home: Scaffold(body: SharedLinks(api: api))));
    await tester.pumpAndSettle();
    expect(api.reads.single, '/engine/shares');
    expect(find.text('Quotation #9'), findsOneWidget);
    expect(find.text('Mrs Naidoo'), findsNWidgets(2));
    expect(find.textContaining('older version'), findsOneWidget);
    expect(find.text('No longer working'), findsOneWidget);
    expect(find.byKey(const Key('links-stop-all')), findsNothing, reason: 'nobody means every customer at once');
    await tester.tap(find.byKey(const Key('link-stop-b')));
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('link-keep')));
    await tester.pumpAndSettle();
    expect(api.revoked, isEmpty);
    await tester.tap(find.byKey(const Key('link-stop-b')));
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('link-sure')));
    await tester.pumpAndSettle();
    expect(api.revoked.single, {'documentId': 8, 'shareId': 'b'});
  });

  testWidgets('no links yet, and a refusal in the engine\'s words', (tester) async {
    await _show(tester, _Api(fixtures, []));
    expect(find.byKey(const Key('links-empty')), findsOneWidget);
    final api = _Api(fixtures, [])..listAnswer = const EngineResponse(404, <String, Object?>{'error': 'not_found', 'message': 'There is no such record.'});
    await _show(tester, api);
    expect(find.text('There is no such record.'), findsOneWidget);
  });

  testWidgets('the send sheet leads to the list of links for that document', (tester) async {
    final api = _Api(fixtures, [_share('a', 'active')]);
    api.listAnswer = null;
    final share = EngineResponse(200, <String, Object?>{'status': 'ok', 'result': <String, Object?>{'url': 'https://x.example/engine/share/abc/pdf?sig=s', 'expiresInSeconds': 5184000, 'title': 'Invoice #7', 'businessName': 'Zululand'}});
    final routed = _RoutedApi(fixtures, share, api);
    await tester.pumpWidget(MaterialApp(home: Scaffold(body: ShareButton(key: const Key('s'), api: routed, record: 'document/7', documentId: 7))));
    await tester.tap(find.byKey(const Key('s')));
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('share-links')));
    await tester.pumpAndSettle();
    expect(find.text('Links sent'), findsOneWidget);
    expect(find.byKey(const Key('link-a')), findsOneWidget);
  });
}

/// Answers the share request with the link and every other read from the list.
class _RoutedApi extends FixtureEngineApi {
  final EngineResponse shareAnswer;
  final _Api inner;
  _RoutedApi(super.fixtures, this.shareAnswer, this.inner);

  @override
  Future<EngineResponse> read(String path) => path.startsWith('/engine/export/share') ? Future.value(shareAnswer) : inner.read(path);
}
