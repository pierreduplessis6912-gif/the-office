// The business's own details on the phone (docs/decisions/business-card.md, section 7): read, changed, and the exact spot set by standing there or from a map link. Run in CI.
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:the_office/core/office_theme.dart';
import 'package:the_office/data/business_details.dart';
import 'package:the_office/data/where_choice.dart';
import 'package:the_office/data/whereabouts.dart';
import 'package:the_office/engine/engine_api.dart';
import 'package:the_office/features/business/details_page.dart';

class _Api extends FixtureEngineApi {
  _Api(this.profile) : super(const <String, EngineResponse>{});
  final Map<String, Object?> profile;
  Map<String, Object?>? sent;
  @override
  Future<EngineResponse> read(String path) async {
    if (path == '/engine/business') return EngineResponse(200, <String, Object?>{'status': 'ok', 'result': <String, Object?>{'profile': profile}});
    if (path.startsWith('/engine/business/place')) return path.contains('goo.gl') ? const EngineResponse(200, <String, Object?>{'status': 'ok', 'result': <String, Object?>{'pin': '-28.783112,32.037654'}}) : const EngineResponse(422, <String, Object?>{'message': 'No exact spot in that.'});
    return super.read(path);
  }

  @override
  Future<EngineResponse> propose(String capability, Map<String, Object?> payload, String transcript) async {
    sent = payload;
    return const EngineResponse(409, <String, Object?>{'error': 'invalid_state', 'message': 'Not now.'});
  }
}

void main() {
  test('only what changed is sent; a spot that stays is said beside a new address', () {
    const on = BusinessDetails(name: 'Zulu', address: '1 Old Road', pin: '-28.700000,32.000000', vat: '4123456789', vatRegistered: true);
    expect(const BusinessDetails(name: 'Zulu ', address: '1  Old Road', pin: '-28.700000,32.000000', vat: '4123 456 789', vatRegistered: true).changesFrom(on), isEmpty);
    expect(const BusinessDetails(name: 'Zulu', address: '2 New Road', pin: '-28.700000,32.000000', vat: '4123456789', vatRegistered: true).changesFrom(on), <String, Object?>{'address': '2 New Road', 'mapPin': '-28.700000,32.000000'});
    expect(const BusinessDetails(name: 'Zulu', address: '1 Old Road').changesFrom(on), <String, Object?>{'vatRegistered': false, 'vatNumber': null, 'mapPin': null});
    expect(mapOf('-28.7,32.0').toString(), 'https://www.google.com/maps/search/?api=1&query=-28.7%2C32.0');
  });

  Future<void> show(WidgetTester t, _Api api, {Locate? locate}) async {
    t.view.physicalSize = const Size(1080, 5100);
    t.view.devicePixelRatio = 3;
    addTearDown(t.view.reset);
    await t.pumpWidget(MaterialApp(theme: officeTheme(), home: Scaffold(body: BusinessDetailsPage(api: api, locate: locate ?? () async => const Whereabouts(problem: 'Off.')))));
    await t.pumpAndSettle();
  }

  testWidgets('the address is typed as everywhere else, the spot is set by standing there, looked at and saved', (t) async {
    final api = _Api(<String, Object?>{'legalName': 'Zulu Interiors'}), opened = <Uri>[], before = openLink;
    openLink = (u) async {
      opened.add(u);
      return true;
    };
    addTearDown(() => openLink = before);
    await show(t, api, locate: () async => const Whereabouts(pin: '-28.783112,32.037654', metres: 6));
    expect(find.textContaining('No exact spot yet'), findsOneWidget);
    await t.enterText(find.byKey(const Key('details-address')), '12 Main Road, Empangeni');
    await t.tap(find.byKey(const Key('where-here')));
    await t.pumpAndSettle();
    expect(find.textContaining('within 6 metres'), findsOneWidget);
    await t.tap(find.byKey(const Key('where-look')));
    expect(opened.single.queryParameters['query'], '-28.783112,32.037654');
    await t.tap(find.byKey(const Key('details-save')));
    await t.pumpAndSettle();
    expect(api.sent, <String, Object?>{'address': '12 Main Road, Empangeni', 'mapPin': '-28.783112,32.037654'});
    expect(find.text('Not now.'), findsOneWidget);
    expect(t.takeException(), isNull);
  });

  testWidgets('or from a map link; one without a spot says so, and so does a phone that may not look', (t) async {
    final api = _Api(<String, Object?>{'legalName': 'Zulu Interiors', 'address': '1 Old Road'});
    await show(t, api);
    await t.tap(find.byKey(const Key('where-here')));
    await t.pumpAndSettle();
    expect(find.text('Off.'), findsOneWidget);
    await t.enterText(find.byKey(const Key('details-address')), '1 Old Road https://example.com/x');
    await t.pumpAndSettle();
    expect(find.text('No exact spot in that.'), findsOneWidget);
    await t.tap(find.byKey(const Key('details-save')));
    await t.pumpAndSettle();
    expect(api.sent, isNull, reason: 'a link that was not read is not an address');
    await t.enterText(find.byKey(const Key('details-address')), '1 Old Road https://maps.app.goo.gl/abc');
    await t.pumpAndSettle();
    expect(find.textContaining('go exactly there'), findsOneWidget);
    await t.tap(find.byKey(const Key('details-save')));
    await t.pumpAndSettle();
    expect(api.sent, <String, Object?>{'mapPin': '-28.783112,32.037654'});
  });
}
