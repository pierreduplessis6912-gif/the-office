import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:the_office/engine/engine_api.dart';
import 'package:the_office/engine/engine_fixtures.dart';
import 'package:the_office/engine/print_button.dart' show LinkOpener;
import 'package:the_office/engine/stationery_room.dart';

const _brand = <String, Object?>{
  'status': 'ok',
  'result': <String, Object?>{
    'brand': <String, Object?>{'template': 'classic', 'accentColour': '#1F3A5F', 'phone': '+27 35 555 0101', 'bankDetails': 'FNB Cheque\n62012345678', 'logo': <String, Object?>{'quality': 'ok', 'key': 'logos/x/1.png'}},
    'templates': <String>['classic', 'modern', 'minimal'],
    'fonts': <String>['sans', 'serif'],
    'spacings': <String>['compact', 'standard', 'roomy'],
    'defaultAccent': '#1F3A5F',
    'gaps': <String>['bank details, so customers know where to pay'],
  },
};

class _Api extends FixtureEngineApi {
  final List<String> reads = <String>[];
  final List<String> calls = <String>[];
  final List<Map<String, Object?>> sent = <Map<String, Object?>>[];
  EngineResponse brand = const EngineResponse(200, _brand);
  EngineResponse upload = const EngineResponse(200, <String, Object?>{
    'status': 'held', 'actionId': 31, 'message': 'held',
    'logo': <String, Object?>{'quality': 'soft', 'width': 400, 'height': 300, 'notes': <String>['The logo itself is only 250 pixels across, so it will print soft.']},
  });
  _Api(super.fixtures);

  @override
  Future<EngineResponse> read(String path) async {
    reads.add(path);
    if (path == '/engine/brand') return brand;
    return const EngineResponse(200, <String, Object?>{'status': 'ok', 'result': <String, Object?>{'url': 'https://x.example/engine/print/abc/pdf?sig=s'}});
  }

  @override
  Future<EngineResponse> invoices() async => const EngineResponse(200, <String, Object?>{'status': 'ok', 'result': <String, Object?>{'invoices': <Object?>[<String, Object?>{'id': 12, 'number': 7, 'partyName': 'Nkosi', 'grossMinor': 100, 'outstandingMinor': 0}], 'owingMinor': 0}});

  @override
  Future<List<int>?> brandLogo() async => null;

  @override
  Future<EngineResponse> propose(String capability, Map<String, Object?> payload, String transcript) async {
    calls.add('propose $capability');
    sent.add(Map<String, Object?>.from(payload));
    return const EngineResponse(200, <String, Object?>{'status': 'held', 'actionId': 30, 'message': 'held'});
  }

  @override
  Future<EngineResponse> uploadLogo(List<int> bytes, {String filename = 'logo.png', String contentType = 'image/png'}) async {
    calls.add('upload $filename $contentType ${bytes.length}');
    return upload;
  }

  @override
  Future<EngineResponse> confirm(int actionId) async {
    calls.add('confirm $actionId');
    return const EngineResponse(200, <String, Object?>{'status': 'confirmed'});
  }

  @override
  Future<EngineResponse> reject(int actionId) async {
    calls.add('reject $actionId');
    return const EngineResponse(200, <String, Object?>{'status': 'rejected'});
  }
}

Future<void> _show(WidgetTester tester, _Api api, {LogoChooser? chooser, LinkOpener? opener}) async {
  tester.view.physicalSize = const Size(800, 2600);
  tester.view.devicePixelRatio = 1;
  addTearDown(tester.view.reset);
  await tester.pumpWidget(MaterialApp(home: Scaffold(body: StationeryRoom(api: api, chooseLogo: chooser, opener: opener))));
  await tester.pumpAndSettle();
}

void main() {
  final fixtures = engineResponsesFrom(engineFixtureJson);

  test('the engine\'s answer is read, with its own words when it refuses', () {
    final ok = parseStationery(200, _brand);
    expect(ok.state!.template, 'classic');
    expect(ok.state!.accent, '#1F3A5F');
    expect(ok.state!.phone, '+27 35 555 0101');
    expect(ok.state!.hasLogo, isTrue);
    expect(ok.state!.logoQuality, 'ok');
    expect(ok.state!.gaps, hasLength(1));
    final no = parseStationery(403, <String, Object?>{'error': 'not_permitted', 'message': 'Only the owner sets the stationery.'});
    expect(no.state, isNull);
    expect(no.message, 'Only the owner sets the stationery.');
    expect(qualityWords('soft'), 'Soft');
  });

  testWidgets('what is on file is shown, and Save waits for a change', (tester) async {
    final api = _Api(fixtures);
    await _show(tester, api);
    expect(find.text('How your documents look'), findsOneWidget);
    expect(find.byKey(const Key('stationery-gaps')), findsOneWidget);
    expect(tester.widget<FilledButton>(find.byKey(const Key('stationery-save'))).onPressed, isNull);
    expect(tester.widget<ChoiceChip>(find.byKey(const Key('template-classic'))).selected, isTrue);
    expect(find.byKey(const Key('logo-on-file')), findsOneWidget);
  });

  testWidgets('a change is sent as one proposal with only what changed, then approved', (tester) async {
    final api = _Api(fixtures);
    await _show(tester, api);
    await tester.tap(find.byKey(const Key('template-modern')));
    await tester.tap(find.byKey(const Key('accent-#B3261E')));
    await tester.enterText(find.byKey(const Key('brand-phone')), '');
    await tester.pump();
    await tester.tap(find.byKey(const Key('stationery-save')));
    await tester.pumpAndSettle();
    expect(api.calls, ['propose business.brand.set', 'confirm 30']);
    expect(api.sent.single, {'template': 'modern', 'accentColour': '#B3261E', 'phone': null});
    expect(find.byKey(const Key('stationery-done')), findsOneWidget);
  });

  testWidgets('wording and the letterhead switch are sent as changes; an untouched field is not', (tester) async {
    final api = _Api(fixtures);
    await _show(tester, api);
    expect(tester.widget<TextField>(find.byKey(const Key('brand-bankDetails'))).controller!.text, 'FNB Cheque\n62012345678');
    await tester.enterText(find.byKey(const Key('brand-bankDetails')), '  FNB Cheque  \n\n62012345678 ');
    await tester.pump();
    expect(tester.widget<FilledButton>(find.byKey(const Key('stationery-save'))).onPressed, isNull);
    await tester.enterText(find.byKey(const Key('brand-invoiceTerms')), 'Payment is due within 30 days.');
    await tester.enterText(find.byKey(const Key('brand-footerMessage')), 'Thank you for your business');
    await tester.tap(find.byKey(const Key('brand-letterhead')));
    await tester.pump();
    await tester.tap(find.byKey(const Key('stationery-save')));
    await tester.pumpAndSettle();
    expect(api.sent.single, {'invoiceTerms': 'Payment is due within 30 days.', 'footerMessage': 'Thank you for your business', 'letterhead': true});
  });

  testWidgets('emptying a wording field clears it', (tester) async {
    final api = _Api(fixtures);
    await _show(tester, api);
    await tester.enterText(find.byKey(const Key('brand-bankDetails')), '');
    await tester.pump();
    await tester.tap(find.byKey(const Key('stationery-save')));
    await tester.pumpAndSettle();
    expect(api.sent.single, {'bankDetails': null});
  });

  testWidgets('Preview opens the real page with the unsaved choices, on the latest invoice, and saves nothing', (tester) async {
    final api = _Api(fixtures);
    Uri? opened;
    await _show(tester, api, opener: (u) async {
      opened = u;
      return true;
    });
    await tester.tap(find.byKey(const Key('font-serif')));
    await tester.tap(find.byKey(const Key('spacing-roomy')));
    await tester.pump();
    await tester.tap(find.byKey(const Key('stationery-preview')));
    await tester.pumpAndSettle();
    final ask = api.reads.last;
    expect(ask.startsWith('/engine/export/link?format=pdf&record=document%2F12&preview='), isTrue);
    expect(Uri.decodeQueryComponent(ask.split('&preview=').last), '{"font":"serif","spacing":"roomy"}');
    expect(opened.toString(), 'https://x.example/engine/print/abc/pdf?sig=s');
    expect(api.calls, isEmpty);
  });

  testWidgets('with nothing changed the preview shows the page as it is', (tester) async {
    final api = _Api(fixtures);
    await _show(tester, api, opener: (u) async => true);
    await tester.tap(find.byKey(const Key('stationery-preview')));
    await tester.pumpAndSettle();
    expect(api.reads.last, '/engine/export/link?format=pdf&record=document%2F12');
  });

  testWidgets('a logo is sent as chosen, its verdict is shown, and the owner decides', (tester) async {
    final api = _Api(fixtures);
    await _show(tester, api, chooser: () async => const LogoPick([1, 2, 3], 'logo.png', 'image/png'));
    await tester.tap(find.byKey(const Key('logo-pick')));
    await tester.pumpAndSettle();
    expect(api.calls.single, 'upload logo.png image/png 3');
    expect(find.text('Soft'), findsOneWidget);
    expect(find.byKey(const Key('logo-note')), findsOneWidget);
    await tester.tap(find.byKey(const Key('logo-use')));
    await tester.pumpAndSettle();
    expect(api.calls, ['upload logo.png image/png 3', 'confirm 31']);
    expect(find.byKey(const Key('logo-quality')), findsNothing);
  });

  testWidgets('a logo the owner does not want is declined, nothing is saved', (tester) async {
    final api = _Api(fixtures);
    await _show(tester, api, chooser: () async => const LogoPick([1], 'x.png', 'image/png'));
    await tester.tap(find.byKey(const Key('logo-pick')));
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('logo-discard')));
    await tester.pumpAndSettle();
    expect(api.calls.last, 'reject 31');
    expect(find.byKey(const Key('logo-quality')), findsNothing);
  });

  testWidgets('a picture the engine cannot use is refused in the engine\'s words', (tester) async {
    final api = _Api(fixtures)..upload = const EngineResponse(422, <String, Object?>{'error': 'invalid_picture', 'message': 'That is a GIF. Send the logo as a PNG or JPEG.'});
    await _show(tester, api, chooser: () async => const LogoPick([1], 'x.gif', 'image/gif'));
    await tester.tap(find.byKey(const Key('logo-pick')));
    await tester.pumpAndSettle();
    expect(find.text('That is a GIF. Send the logo as a PNG or JPEG.'), findsOneWidget);
    expect(find.byKey(const Key('logo-use')), findsNothing);
  });

  testWidgets('a member who may not set the stationery sees the engine\'s reason', (tester) async {
    final api = _Api(fixtures)..brand = const EngineResponse(403, <String, Object?>{'error': 'not_permitted', 'message': 'Only the owner sets the stationery.'});
    await _show(tester, api);
    expect(find.text('Only the owner sets the stationery.'), findsOneWidget);
    expect(find.byKey(const Key('stationery-save')), findsNothing);
  });
}
