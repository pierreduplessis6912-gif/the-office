// An address on the map (lib/core/ui/where.dart, docs/decisions/on-the-map.md). Pinned: a tap on an address opens the map at the exact spot when there is one, else at the words; a location pasted into "Where" becomes the exact spot and leaves the words that stood there; one that cannot be read says so and is not sent; the customer's spot goes when another address is typed; a job with nothing of its own is at its customer's; the page, the list, a customer and the orb all open the map. Recorded client, no network.
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:the_office/core/ui/record_facts.dart';
import 'package:the_office/core/ui/where.dart';
import 'package:the_office/data/orb_reply.dart';
import 'package:the_office/data/where_choice.dart';
import 'package:the_office/data/whereabouts.dart';
import 'package:the_office/engine/assistant_model.dart';
import 'package:the_office/engine/engine_api.dart';
import 'package:the_office/engine/engine_fixtures.dart';
import 'package:the_office/engine/job_page.dart';
import 'package:the_office/engine/party_edit_form.dart';
import 'package:the_office/slice_model.dart';

const _pin = '-28.783112,32.037654';

class _Api extends FixtureEngineApi {
  _Api() : super(const <String, EngineResponse>{});
  final List<(String, Map<String, Object?>)> sent = <(String, Map<String, Object?>)>[];
  @override
  Future<EngineResponse> read(String path) async => path.startsWith('/engine/business/place')
      ? Uri.parse(path).queryParameters['text']!.contains('good') || path.contains('28.78')
          ? const EngineResponse(200, <String, Object?>{'status': 'ok', 'result': <String, Object?>{'pin': _pin}})
          : const EngineResponse(422, <String, Object?>{'error': 'invalid_input', 'message': 'There is no spot in that link.'})
      : const EngineResponse(404, null);
  @override
  Future<EngineResponse> propose(String capability, Map<String, Object?> payload, String transcript) async {
    sent.add((capability, payload));
    return const EngineResponse(200, <String, Object?>{'status': 'held', 'actionId': 9, 'message': 'Waiting for approval.'});
  }
}

class _Streets extends FixtureEngineApi {
  _Streets() : super(const <String, EngineResponse>{});
  final List<String> typed = <String>[];
  bool down = false, none = false;
  @override
  Future<EngineResponse> read(String path) async {
    if (down) throw Exception('down');
    typed.add(Uri.parse(path).queryParameters['typing']!);
    if (none) return const EngineResponse(200, <String, Object?>{'status': 'ok', 'result': <String, Object?>{'found': <Object?>[]}});
    return const EngineResponse(200, <String, Object?>{'status': 'ok', 'result': <String, Object?>{'found': <Object?>[<String, Object?>{'address': '15 Sea View Road, Sezela', 'pin': null}, <String, Object?>{'address': '15 Sea View Drive, Umkomaas', 'pin': _pin}]}});
  }
}

Map<String, Object?> _job({String? site, Object? place}) => <String, Object?>{'id': 4, 'partyId': 3, 'partyName': 'Mrs Ward', 'description': 'Lounge floor', 'siteAddress': site, 'place': place, 'status': 'open'};
JobEntry _read(Map<String, Object?> j) => parseJobList(200, <String, Object?>{'status': 'ok', 'result': <String, Object?>{'jobs': <Object?>[j]}})!.single;

void main() {
  late List<Uri> opened;
  late OpenLink before;
  setUp(() {
    opened = <Uri>[];
    before = openLink;
    openLink = (u) async {
      opened.add(u);
      return true;
    };
  });
  tearDown(() => openLink = before);
  Future<void> show(WidgetTester t, Widget w) => t.pumpWidget(MaterialApp(home: Scaffold(body: SingleChildScrollView(child: w))));
  String asked() => opened.last.queryParameters['query']!;

  testWidgets('an address opens the map: the exact spot when there is one, else the words', (t) async {
    await show(t, const Column(children: [MapAddress(Place(address: '12 Palm Road, Ballito'), key: Key('a')), MapAddress(Place(address: '3 Hill Street', pin: _pin), key: Key('b')), MapAddress(Place(pin: _pin, theirs: true), key: Key('c'), note: true)]));
    await t.tap(find.byKey(const Key('a')));
    expect(asked(), '12 Palm Road, Ballito');
    await t.tap(find.byKey(const Key('b')));
    expect(asked(), _pin);
    expect(find.text('The exact spot, on the map (the customer\'s address)'), findsOneWidget);
  });

  testWidgets('a location pasted into "Where" is the exact spot, and the words beside it stay', (t) async {
    final c = WhereChoice(address: '3 Hill Street', pin: '-29.100001,31.100001');
    await show(t, WhereField(choice: c, api: _Api(), fieldKey: const Key('w')));
    expect(c.pin, '-29.100001,31.100001');
    await t.enterText(find.byKey(const Key('w')), '12 Palm Road');
    await t.pump();
    expect(c.pin, isNull, reason: 'the customer\'s spot is not at another address');
    await t.enterText(find.byKey(const Key('w')), '12 Palm Road https://maps.google.com/?q=good');
    await t.pumpAndSettle();
    expect((c.address, c.pin, c.problem), ('12 Palm Road', _pin, null));
    expect(find.byKey(const Key('where-pin')), findsOneWidget);
    await t.tap(find.byKey(const Key('where-look')));
    expect(asked(), _pin);
    await t.tap(find.byKey(const Key('where-unpin')));
    await t.pump();
    expect(c.pin, isNull);
    await t.enterText(find.byKey(const Key('w')), 'https://maps.app.goo.gl/bad');
    await t.pumpAndSettle();
    expect(find.text('There is no spot in that link.'), findsOneWidget);
    expect(c.problem, isNotNull);
    c.dispose();
  });

  testWidgets('streets while somebody types: asked when the finger rests, and a tap takes one', (t) async {
    final api = _Streets(), c = WhereChoice();
    await show(t, WhereField(choice: c, api: api, fieldKey: const Key('w')));
    for (final s in const <String>['15', '15 Se', '15 Sea Vi']) {
      await t.enterText(find.byKey(const Key('w')), s);
      await t.pump(const Duration(milliseconds: 100));
    }
    await t.pump(const Duration(milliseconds: 400));
    await t.pump();
    expect(api.typed, <String>['15 Sea Vi'], reason: 'never for each letter');
    expect(find.text('15 Sea View Road, Sezela'), findsOneWidget);
    await t.tap(find.byKey(const Key('where-found-1')));
    await t.pump();
    expect((c.address, c.pin), ('15 Sea View Drive, Umkomaas', _pin));
    expect(find.byKey(const Key('where-found')), findsNothing);
    await t.enterText(find.byKey(const Key('w')), '15 Sea View Drive, Umkomaas, the back gate');
    await t.pump(const Duration(milliseconds: 400));
    await t.pump();
    expect(c.pin, isNull, reason: 'other words, so not that spot any more');
    await t.tap(find.byKey(const Key('where-keep')));
    await t.pump();
    expect((c.address, find.byKey(const Key('where-found')).evaluate().length), ('15 Sea View Drive, Umkomaas, the back gate', 0));
    api.down = true;
    await t.enterText(find.byKey(const Key('w')), '9 Shell Road');
    await t.pump(const Duration(milliseconds: 400));
    await t.pump();
    expect((c.address, c.problem), ('9 Shell Road', null), reason: 'without the search, typing works as it did');
    expect(find.textContaining('does not answer just now'), findsOneWidget, reason: 'a search that is down is never silent');
    api
      ..down = false
      ..none = true;
    await t.enterText(find.byKey(const Key('w')), '9 Shell Roads');
    await t.pump();
    expect(find.text('Looking for streets…'), findsOneWidget);
    await t.pump(const Duration(milliseconds: 400));
    await t.pump();
    expect(find.textContaining('No street found'), findsOneWidget);
    c.dispose();
  });

  testWidgets('"I\'m there now", and what is empty is at the customer\'s', (t) async {
    final c = WhereChoice(theirs: const Place(address: '3 Hill Street', theirs: true), locate: () async => const Whereabouts(pin: _pin, metres: 8));
    await show(t, WhereField(choice: c, api: _Api(), fieldKey: const Key('w')));
    expect(find.textContaining('Left empty, it is at 3 Hill Street.'), findsOneWidget);
    await t.tap(find.byKey(const Key('where-look')));
    expect(asked(), '3 Hill Street');
    await t.tap(find.byKey(const Key('where-here')));
    await t.pumpAndSettle();
    expect((c.pin, c.said), (_pin, 'Got the exact spot, to within 8 metres.'));
    c.dispose();
  });

  testWidgets('the page of a job opens the map, and says where it is when nobody has', (t) async {
    final api = _Api();
    await t.pumpWidget(MaterialApp(home: JobPage(api: api, job: _read(_job(place: <String, Object?>{'address': '3 Hill Street', 'pin': null, 'theirs': true})))));
    await t.tap(find.byKey(const Key('job-address')));
    expect(asked(), '3 Hill Street');
    expect(find.byKey(const Key('job-where-add')), findsNothing);
    await t.pumpWidget(MaterialApp(home: JobPage(key: UniqueKey(), api: api, job: _read(_job()))));
    await t.tap(find.byKey(const Key('job-where-add')));
    await t.pumpAndSettle();
    await t.enterText(find.byKey(const Key('job-where')), '12 Palm Road');
    await t.pump();
    await t.tap(find.byKey(const Key('job-action-ok')));
    await t.pumpAndSettle();
    expect(api.sent.single.$1, 'job.place');
    expect(api.sent.single.$2, <String, Object?>{'jobId': 4, 'siteAddress': '12 Palm Road', 'mapPin': null});
  });

  testWidgets('streets come up on the card "Where the job is" too, with the keyboard open', (t) async {
    t.view.physicalSize = const Size(1080, 2340);
    t.view.devicePixelRatio = 3;
    t.view.viewInsets = const FakeViewPadding(bottom: 1000);
    addTearDown(t.view.reset);
    await t.pumpWidget(MaterialApp(home: JobPage(api: _Streets(), job: _read(_job()))));
    await t.tap(find.byKey(const Key('job-where-add')));
    await t.pumpAndSettle();
    await t.enterText(find.byKey(const Key('job-where')), '15 Sea Vi');
    await t.pump(const Duration(milliseconds: 400));
    await t.pump();
    expect(find.byKey(const Key('where-found-0')).hitTestable(), findsOneWidget, reason: 'seen without scrolling');
    await t.tap(find.byKey(const Key('where-found-0')));
    await t.pump();
    expect(find.text('15 Sea View Road, Sezela'), findsOneWidget);
    expect(t.takeException(), isNull);
  });

  testWidgets('an address read off a paper: streets, but no spot, because none can be kept', (t) async {
    final c = WhereChoice(spot: false);
    await show(t, WhereField(choice: c, api: _Streets(), fieldKey: const Key('w')));
    expect(find.byKey(const Key('where-here')), findsNothing);
    await t.enterText(find.byKey(const Key('w')), '15 Sea Vi');
    await t.pump(const Duration(milliseconds: 400));
    await t.pump();
    await t.tap(find.byKey(const Key('where-found-1')));
    await t.pump();
    expect((c.address, c.pin), ('15 Sea View Drive, Umkomaas', null));
    await t.enterText(find.byKey(const Key('w')), 'https://maps.google.com/?q=good');
    await t.pump();
    expect(c.problem, isNotNull);
    c.dispose();
  });

  testWidgets('a customer: the address opens the spot, and a new address says a spot again only when it was set again', (t) async {
    const f = <SliceField>[SliceField(key: 'address', label: 'Address', display: '3 Hill Street', derivedBy: null), SliceField(key: 'mapPin', label: 'Exact spot', display: _pin, derivedBy: null)];
    await show(t, const RecordFacts(fields: f, person: true));
    expect(find.text('Exact spot'), findsNothing);
    await t.tap(find.byType(MapAddress));
    expect(asked(), _pin);
    final api = _Api();
    await t.pumpWidget(MaterialApp(home: Scaffold(body: PartyEditForm(api: api, party: const PartyEntry(id: 3, name: 'Ward', roles: <String>['customer'], email: '', phone: '', address: '3 Hill Street', mapPin: _pin), onClose: () {}))));
    await t.enterText(find.byKey(const Key('party-edit-address')), '9 New Street');
    await t.pump();
    await t.ensureVisible(find.byKey(const Key('party-edit-send')));
    await t.tap(find.byKey(const Key('party-edit-send')));
    await t.pumpAndSettle();
    expect(api.sent.single.$2['contact'], <String, Object?>{'address': '9 New Street', 'mapPin': null});
  });

  test('the orb: one place is a sentence and the map, several are each named, and only a map is ever opened', () {
    Map<String, Object?> place(String? what, String address, {String url = 'https://www.google.com/maps/search/?api=1&query=x'}) => <String, Object?>{'of': 'Mrs Ward', 'what': what, 'address': address, 'pin': null, 'theirs': false, 'url': url};
    Object? body(List<Object?> places) => <String, Object?>{'status': 'conversed', 'reply': null, 'reads': <Object?>[<String, Object?>{'capability': 'place.find', 'result': <String, Object?>{'measure': 'place', 'places': places, 'says': 'It is there.'}}]};
    var a = parseConverseReply(200, body(<Object?>[place('Lounge', '12 Palm Road')]))!;
    expect(a.maps.single.label, 'Open the map');
    expect(a.notes, <String>['It is there.']);
    a = parseConverseReply(200, body(<Object?>[place('Lounge', '12 Palm Road'), place('Kitchen', '4 Dune Road')]))!;
    expect(<String>[for (final m in a.maps) m.label], <String>['Map: Lounge', 'Map: Kitchen']);
    expect(parseConverseReply(200, body(<Object?>[place('Lounge', 'x', url: 'https://example.com/')]))!.maps, isEmpty);
  });
}
