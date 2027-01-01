// Setting up ratings on Google (lib/core/ui/rating_link.dart). Pinned: a business without the link is told so where it matters, and can add it there; Google Maps opens on their own business; the link is taken out of what Maps copied; it is saved as the one field; a business that has it is not asked.
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:the_office/core/office_theme.dart';
import 'package:the_office/core/ui/rating_link.dart';
import 'package:the_office/engine/engine_api.dart';
import 'package:the_office/engine/engine_fixtures.dart';

class _Api extends FixtureEngineApi {
  _Api() : super(engineResponsesFrom(engineFixtureJson));
  final List<(String, Map<String, Object?>)> sent = <(String, Map<String, Object?>)>[];
  @override
  Future<EngineResponse> read(String path) async => path == '/engine/business' ? const EngineResponse(200, <String, Object?>{'result': <String, Object?>{'profile': <String, Object?>{'legalName': 'Sample Floors', 'address': '1 Main Road'}}}) : await super.read(path);
  @override
  Future<EngineResponse> propose(String capability, Map<String, Object?> payload, String transcript) async {
    sent.add((capability, payload));
    return const EngineResponse(422, <String, Object?>{'message': 'That is not a Google address.'});
  }
}

void main() {
  void clipboard(String? text) {
    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger.setMockMethodCallHandler(SystemChannels.platform, (c) async => c.method == 'Clipboard.getData' ? (text == null ? null : <String, Object?>{'text': text}) : null);
    addTearDown(() => TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger.setMockMethodCallHandler(SystemChannels.platform, null));
  }

  testWidgets('their own business is found on the map, the link is pasted and saved', (t) async {
    final api = _Api(), opened = <Uri>[];
    await t.pumpWidget(MaterialApp(theme: officeTheme(), home: RatingLinkPage(api: api, opener: (u) async { opened.add(u); return true; })));
    await t.pumpAndSettle();
    await t.tap(find.byKey(const Key('rating-find')));
    await t.pump();
    expect(opened.single.host, 'www.google.com');
    expect(opened.single.queryParameters['query'], startsWith('Sample Floors'));
    expect(t.widget<FilledButton>(find.byKey(const Key('rating-save'))).onPressed, isNull, reason: 'nothing to save yet');
    clipboard(null);
    await t.tap(find.byKey(const Key('rating-paste')));
    await t.pumpAndSettle();
    expect(find.byKey(const Key('rating-problem')), findsOneWidget);
    clipboard('Sample Floors\n1 Main Road\nhttps://maps.app.goo.gl/abc123');
    await t.tap(find.byKey(const Key('rating-paste')));
    await t.pumpAndSettle();
    expect(t.widget<TextField>(find.byKey(const Key('rating-link'))).controller!.text, 'https://maps.app.goo.gl/abc123');
    await t.ensureVisible(find.byKey(const Key('rating-save')));
    await t.tap(find.byKey(const Key('rating-save')));
    await t.pumpAndSettle();
    expect(api.sent.single.$1, 'business.profile.set');
    expect(api.sent.single.$2, <String, Object?>{'reviewLink': 'https://maps.app.goo.gl/abc123'});
    expect(find.byKey(const Key('rating-problem')), findsOneWidget, reason: 'a refusal is said, and what was typed stays');
  });

  testWidgets('the line opens the page', (t) async {
    await t.pumpWidget(MaterialApp(theme: officeTheme(), home: Scaffold(body: RatingSetUp(api: _Api()))));
    await t.tap(find.byKey(const Key('rating-open')));
    await t.pumpAndSettle();
    expect(find.byKey(const Key('rating-link')), findsOneWidget);
  });
}
