// THE BUSINESS CARD on the phone (docs/decisions/business-card.md): made from what is on record, seen while it is changed, only the changes sent, and shared by its own link. Run in CI.
import 'dart:typed_data';
import 'dart:ui' as ui;

import 'package:flutter/material.dart';
import 'package:flutter/services.dart' show FontLoader, rootBundle;
import 'package:flutter_test/flutter_test.dart';
import 'package:the_office/core/office_theme.dart';
import 'package:the_office/core/ui/qr_code.dart';
import 'package:the_office/data/business_card.dart';
import 'package:the_office/engine/engine_api.dart';
import 'package:the_office/features/card/card_face.dart';
import 'package:the_office/features/card/card_page.dart';
import 'package:the_office/features/card/card_picture.dart';

Map<String, Object?> _body({bool live = false, bool may = true, Map<String, Object?> settings = const <String, Object?>{}, String? blocked}) => <String, Object?>{
      'status': 'ok',
      'result': <String, Object?>{
        'card': <String, Object?>{'name': 'Sample Floors', 'logo': null, 'address': null},
        'settings': <String, Object?>{if (live) 'live': true, ...settings},
        'shared': <String, Object?>{'phone': '035 789 1234', 'email': 'info@x.co.za', 'website': null, 'accentColour': '#0F6B4F'},
        'live': live, 'blocked': blocked, 'hasAddress': true, 'mayChange': may,
        'url': live ? 'https://x.example/c/sample-floors-abcdefghjk' : null,
        'designs': <Object?>[<String, Object?>{'key': 'clean', 'words': 'White and quiet'}, <String, Object?>{'key': 'bold', 'words': 'Your colour across the top'}, <String, Object?>{'key': 'dark', 'words': 'Your colour all over'}],
        'starters': <Object?>[<String, Object?>{'key': 'plumbing', 'label': 'Plumbing', 'headline': 'Plumbing repairs', 'services': <String>['Leaks', 'Geysers']}, <String, Object?>{'key': 'other', 'label': 'Something else', 'headline': '', 'services': <String>[]}],
      },
    };

class _Api extends FixtureEngineApi {
  _Api(this.body) : super(<String, EngineResponse>{});
  Map<String, Object?> body;
  final List<(String, Map<String, Object?>)> sent = <(String, Map<String, Object?>)>[];
  @override
  Future<EngineResponse> read(String path) async => path == '/engine/card' ? EngineResponse(200, body) : await super.read(path);
  @override
  Future<EngineResponse> propose(String capability, Map<String, Object?> payload, String transcript) async {
    sent.add((capability, payload));
    return const EngineResponse(409, <String, Object?>{'error': 'invalid_state', 'message': 'Add a phone number or an email first, so people can reach you.'});
  }
}

void main() {
  Future<_Api> show(WidgetTester t, Map<String, Object?> body, {List<Uri>? opened, List<String>? copied, Future<bool> Function(Uint8List, String, String)? sharer}) async {
    t.view.physicalSize = const Size(1080, 10800);
    t.view.devicePixelRatio = 3;
    addTearDown(t.view.reset);
    final api = _Api(body);
    await t.pumpWidget(const SizedBox());   // a screen of its own each time
    await t.pumpWidget(MaterialApp(
      theme: officeTheme(),
      home: Scaffold(
        body: CardPage(
          api: api,
          opener: (u) async {
            opened?.add(u);
            return true;
          },
          copier: (s) async => copied?.add(s),
          sharer: sharer,
        ),
      ),
    ));
    await t.pumpAndSettle();
    return api;
  }

  test('only what was changed is sent, and an emptied line is taken off', () {
    const saved = CardForm(live: true, text: <String, String>{'headline': 'Old', 'phone': '035 789 1234'}, services: <String>['Tiles']);
    expect(const CardForm(live: true, text: <String, String>{'headline': ' Old ', 'phone': '035 789 1234'}, services: <String>['Tiles']).changesFrom(saved), isEmpty);
    expect(const CardForm(live: false, design: 'dark', text: <String, String>{'headline': '', 'phone': '035 789 1234', 'area': 'Zululand'}).changesFrom(saved), <String, Object?>{'live': false, 'design': 'dark', 'headline': null, 'area': 'Zululand', 'services': null});
    expect(servicesFrom(' Tiles \n\ntiles\nBlinds  and  more'), <String>['Tiles', 'Blinds and more']);
    expect(cardLetters("Pierre's Plumbing (Pty) Ltd"), 'PP');
  });

  testWidgets('a new business picks its trade, sees the card change, and saves it switched on', (t) async {
    final api = await show(t, _body());
    expect(find.byKey(const Key('card-off')), findsOneWidget);
    expect(find.byKey(const Key('card-send')), findsNothing);
    expect(find.byKey(const Key('card-start-Something else')), findsNothing);
    await t.tap(find.byKey(const Key('card-start-Plumbing')));
    await t.pumpAndSettle();
    final face = find.byKey(const Key('card-face'));
    expect(find.descendant(of: face, matching: find.text('Plumbing repairs')), findsOneWidget);
    expect(find.descendant(of: face, matching: find.text('Geysers')), findsOneWidget);
    await t.enterText(find.byKey(const Key('card-headline')), 'Leaks fixed today');
    await t.tap(find.byKey(const Key('card-design-dark')));
    await t.pumpAndSettle();
    expect(find.descendant(of: face, matching: find.text('Leaks fixed today')), findsOneWidget);
    await t.tap(find.byKey(const Key('card-save')));
    await t.pumpAndSettle();
    expect(api.sent.single.$1, 'business.card.set');
    expect(api.sent.single.$2, <String, Object?>{'live': true, 'design': 'dark', 'headline': 'Leaks fixed today', 'services': <String>['Leaks', 'Geysers']});
    expect(find.textContaining('Add a phone number or an email first'), findsOneWidget);
    expect(find.descendant(of: face, matching: find.text('Leaks fixed today')), findsOneWidget, reason: 'nothing typed is lost when it is refused');
  });

  // drawing a picture is real work outside the test's own clock
  Future<void> send(WidgetTester t) async {
    await t.runAsync(() async {
      await t.tap(find.byKey(const Key('card-send-picture')));
      for (var i = 0; i < 50; i++) {
        await Future<void>.delayed(const Duration(milliseconds: 20));
      }
    });
    await t.pumpAndSettle();
  }

  testWidgets('a card that is on is sent as its link, or as a photo with the link under it, copied, looked at and scanned', (t) async {
    final opened = <Uri>[], copied = <String>[], shared = <(Uint8List, String, String)>[];
    await show(t, _body(live: true, settings: <String, Object?>{'headline': 'Floors'}), opened: opened, copied: copied, sharer: (png, words, name) async {
      shared.add((png, words, name));
      return true;
    });
    expect(find.byKey(const Key('card-picture')), findsOneWidget);
    await t.tap(find.byKey(const Key('card-send')));
    await t.pumpAndSettle();
    expect(opened.single.host, 'wa.me', reason: 'the card goes as its link, so that a tap on it opens it');
    expect(opened.single.queryParameters['text'], endsWith('\nhttps://x.example/c/sample-floors-abcdefghjk'));
    expect(shared, isEmpty);
    opened.clear();
    await send(t);
    expect(shared.single.$1.sublist(1, 4), 'PNG'.codeUnits);
    expect(shared.single.$2, endsWith('\nhttps://x.example/c/sample-floors-abcdefghjk'));
    expect(shared.single.$3, 'sample-floors-card.png');
    expect(opened, isEmpty, reason: 'the picture went, so the plain link is not opened as well');
    await t.enterText(find.byKey(const Key('card-headline')), 'Floors and blinds');
    await send(t);
    expect(shared, hasLength(1), reason: 'an unsaved change is saved first: the picture and the page must say the same');
    expect(find.textContaining('Save it first'), findsOneWidget);
    await t.tap(find.byKey(const Key('card-copy')));
    await t.pumpAndSettle();
    expect(copied, <String>['https://x.example/c/sample-floors-abcdefghjk']);
    await t.tap(find.byKey(const Key('card-look')));
    await t.pumpAndSettle();
    expect(opened.last.toString(), 'https://x.example/c/sample-floors-abcdefghjk');
    await t.tap(find.byKey(const Key('card-show-code')));
    await t.pumpAndSettle();
    expect(find.byType(QrCode), findsOneWidget);
    expect(t.takeException(), isNull);
  });

  testWidgets('where a picture cannot be shared, the link still goes', (t) async {
    final opened = <Uri>[];
    await show(t, _body(live: true), opened: opened, sharer: (_, __, ___) async => false);
    await send(t);
    expect(opened.single.host, 'wa.me');
    expect(opened.single.queryParameters['text'], endsWith('https://x.example/c/sample-floors-abcdefghjk'));
  });

  test('the picture says only what the card shows', () {
    const form = CardForm(text: <String, String>{'phone': '035 789 1234', 'whatsapp': '035 789 1234', 'email': 'a@b.co', 'website': 'https://www.x.co.za/'}, hideEmail: true);
    expect(cardPictureLines(form, address: '1 Home Street'), <String>['035 789 1234', 'x.co.za'], reason: 'a hidden email and a home address stay off');
    expect(cardPictureLines(const CardForm(showAddress: true, text: <String, String>{'whatsapp': '082 111 2222'}), address: '1 Shop\nStreet'), <String>['WhatsApp 082 111 2222', '1 Shop Street']);
  });

  testWidgets('the picture draws in every design, short or full to the brim, with or without a logo', (t) async {
    await t.runAsync(() async {
      for (final (family, file) in <(String, String)>[('Fraunces', 'assets/fonts/Fraunces-Variable.ttf'), ('DM Sans', 'assets/fonts/DMSans-Variable.ttf')]) {
        await (FontLoader(family)..addFont(rootBundle.load(file))).load();
      }
      final r = ui.PictureRecorder();
      Canvas(r).drawRect(const Rect.fromLTWH(0, 0, 600, 200), Paint()..color = const Color(0xFFB3261E));
      final logo = await r.endRecording().toImage(600, 200);
      const full = <String, String>{'headline': 'Floors, blinds and shutters, supplied and fitted in homes, shops and guest houses', 'person': 'Nombuso Priyadarshini van der Westhuizen', 'role': 'Owner and head of installations', 'phone': '035 789 1234', 'whatsapp': '082 111 2222', 'email': 'installations@samplefloorsandblinds.co.za', 'website': 'https://www.samplefloorsandblinds.co.za', 'area': 'Richards Bay, Empangeni, Mtunzini and the whole north coast'};
      const plain = <String, String>{'headline': 'Floors and blinds, supplied and fitted', 'person': 'Priya Naidoo', 'role': 'Owner', 'phone': '035 789 1234', 'email': 'info@samplefloors.co.za', 'area': 'Richards Bay and surrounds'};
      for (final (tag, name, form, mark) in <(String, String, CardForm, ui.Image?)>[
        ('bold', 'Sample Floors and Blinds', const CardForm(design: 'bold', text: plain), null),
        ('clean', 'Sample Floors and Blinds', const CardForm(text: plain, accent: '#F2C94C'), logo),
        ('dark', 'Sample Floors and Blinds', const CardForm(design: 'dark', text: plain, accent: '#0F6B4F'), logo),
        ('full', 'Zululand Commercial and Residential Flooring Installations (Pty) Ltd', const CardForm(design: 'bold', text: full), logo),
        ('bare', 'Dube', const CardForm(design: 'dark'), null),
      ]) {
        final png = await CardPicturePainter(name: name, form: form, url: tag == 'bare' ? null : 'https://office.websitehub.co.za/c/sample-floors-and-blinds-htxcq8pkan', logo: mark).png();
        expect(png.length, inInclusiveRange(3000, 600000), reason: tag);
      }
    });
  });

  testWidgets('field staff can send it and cannot change it; a home address is off until asked', (t) async {
    await show(t, _body(live: true, may: false));
    expect(find.byKey(const Key('card-send')), findsOneWidget);
    expect(find.byKey(const Key('card-save')), findsNothing);
    final api = await show(t, _body(live: true));
    expect(t.widget<SwitchListTile>(find.byKey(const Key('card-address'))).value, isFalse);
    await t.tap(find.byKey(const Key('card-save')));
    await t.pumpAndSettle();
    expect(api.sent, isEmpty);
    expect(find.text('Nothing has changed.'), findsOneWidget);
  });
}
