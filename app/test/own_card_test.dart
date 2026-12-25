// A business's own printed card on the phone (docs/decisions/business-card.md, section 6): made straight, sent, read back into the screen, saved as any other change, and sent on as the picture it is. And adding somebody from THEIR card. Run in CI.
import 'dart:convert';   // TEMPORARY-LOOK
import 'dart:typed_data';
import 'dart:ui' as ui;

import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart' show RenderRepaintBoundary;   // TEMPORARY-LOOK
import 'package:flutter/services.dart' show FontLoader, rootBundle;   // TEMPORARY-LOOK
import 'package:the_office/engine/http_engine_api.dart';   // TEMPORARY-LOOK
import 'package:the_office/features/people/from_card.dart';   // TEMPORARY-LOOK
import 'package:flutter_test/flutter_test.dart';
import 'package:the_office/core/office_theme.dart';
import 'package:the_office/core/ui/evidence_photos.dart';
import 'package:the_office/data/business_card.dart';
import 'package:the_office/data/own_card.dart';
import 'package:the_office/data/papers.dart';
import 'package:the_office/engine/assistant_panel.dart' show EngineCaptureFile;
import 'package:the_office/engine/engine_api.dart';
import 'package:the_office/features/card/card_page.dart';
import 'package:the_office/features/card/straighten.dart';

const Color _blue = Color(0xFF1565C0);
const List<Offset> _tilted = <Offset>[Offset(60, 40), Offset(340, 70), Offset(330, 230), Offset(80, 210)];

/// A blue card lying at an angle on a dark table.
Future<ui.Image> _table() {
  final r = ui.PictureRecorder();
  Canvas(r)
    ..drawColor(const Color(0xFF101010), BlendMode.src)
    ..drawPath(Path()..addPolygon(_tilted, true), Paint()..color = _blue);
  return r.endRecording().toImage(400, 300);
}

Future<void> _wait(WidgetTester t) async { for (var i = 0; i < 12; i++) { await t.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 60))); await t.pump(const Duration(milliseconds: 60)); } }   // TEMPORARY-LOOK
Future<Uint8List> _png(ui.Image i) async => (await i.toByteData(format: ui.ImageByteFormat.png))!.buffer.asUint8List();

class _Api extends FixtureEngineApi implements OwnCardApi {
  _Api({this.own = false}) : super(const <String, EngineResponse>{});
  final bool own;
  List<int>? photo;
  Map<String, Object?>? sent;
  static const Map<String, Object?> at = <String, Object?>{'key': 'cards/a/1798155769162.jpg', 'width': 282, 'height': 171};

  @override
  Future<EngineResponse> sendCardPhoto(List<int> jpeg) async {
    photo = jpeg;
    return const EngineResponse(200, <String, Object?>{
      'status': 'ok',
      'result': <String, Object?>{
        'picture': at,
        'read': <String, Object?>{'person': 'Priya Naidoo', 'phone': '031 555 0000', 'email': 'priya@x.co.za', 'services': <String>['Tiles']},
      },
    });
  }

  @override
  Future<List<int>?> cardPhoto() async => photo;
  @override
  Future<EngineResponse> read(String path) async => path != '/engine/card'
      ? await super.read(path)
      : EngineResponse(200, <String, Object?>{
          'status': 'ok',
          'result': <String, Object?>{
            'card': <String, Object?>{'name': 'Sample Floors', 'logo': null, 'address': null},
            'settings': <String, Object?>{'live': true, if (own) 'design': 'own', if (own) 'picture': at},
            'shared': <String, Object?>{'phone': '035 789 1234', 'email': null, 'website': null, 'accentColour': '#1F3A5F'},
            'live': true, 'blocked': null, 'hasAddress': false, 'mayChange': true, 'url': 'https://x.example/c/sample-floors-abcdefghjk',
            'designs': <Object?>[<String, Object?>{'key': 'clean', 'words': 'White and quiet'}, <String, Object?>{'key': 'own', 'words': 'The printed card you already have'}],
            'starters': <Object?>[],
          },
        });
  @override
  Future<EngineResponse> propose(String capability, Map<String, Object?> payload, String transcript) async {
    sent = payload;
    return const EngineResponse(409, <String, Object?>{'error': 'invalid_state', 'message': 'Not now.'});
  }
}

void main() {
  testWidgets('LOOK', (t) async {   // TEMPORARY-LOOK
    late ui.Image photo;
    final api = _Api(own: true);
    await t.runAsync(() async {
      for (final (family, file) in <(String, String)>[('Fraunces', 'assets/fonts/Fraunces-Variable.ttf'), ('DM Sans', 'assets/fonts/DMSans-Variable.ttf')]) {
        await (FontLoader(family)..addFont(rootBundle.load(file))).load();
      }
      photo = await _table();
      api.photo = (await straightened(photo, _tilted)).jpeg;
    });
    t.view.devicePixelRatio = 2;
    addTearDown(t.view.reset);
    for (final (tag, h, page) in <(String, double, Widget)>[('straighten', 740, StraightenPage(photo: photo)), ('page', 1500, Scaffold(body: CardPage(api: api))), ('fromcard', 740, Scaffold(body: SafeArea(child: FromCardForm(api: HttpEngineApi(baseUrl: 'https://x.example', sessionToken: 't'), onClose: () {}))))]) {
      t.view.physicalSize = Size(720, h * 2);
      final k = GlobalKey();
      await t.pumpWidget(RepaintBoundary(key: k, child: MaterialApp(debugShowCheckedModeBanner: false, theme: officeTheme(), home: page)));
      await _wait(t);
      if (tag == 'straighten') {
        final g = await t.startGesture(t.getTopLeft(find.byKey(const Key('straighten'))) + const Offset(40, 30));
        await g.moveBy(const Offset(20, 10));
        await _wait(t);
      }
      await t.runAsync(() async {
        final b = base64Encode(await _png(await (k.currentContext!.findRenderObject()! as RenderRepaintBoundary).toImage(pixelRatio: 2)));
        for (var i = 0; i < b.length; i += 4000) { print('PIC $tag ${b.substring(i, i + 4000 > b.length ? b.length : i + 4000)}'); }
      });
    }
  });   // TEMPORARY-END
  /// Real work (pictures, a second isolate) goes on outside the test's own clock.
  Future<void> settle(WidgetTester t) async {
    for (var i = 0; i < 15; i++) {
      await t.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 60)));
      await t.pump(const Duration(milliseconds: 60));
    }
  }

  test('the four corners land on the corners of a flat card', () {
    const size = Size(900, 500);
    final m = flatten(_tilted, size);
    for (final (from, to) in <(Offset, Offset)>[(_tilted[0], Offset.zero), (_tilted[1], const Offset(900, 0)), (_tilted[2], const Offset(900, 500)), (_tilted[3], const Offset(0, 500))]) {
      expect((MatrixUtils.transformPoint(m, from) - to).distance, lessThan(0.01));
    }
    expect(isCard(_tilted), isTrue);
    expect(isCard(<Offset>[_tilted[1], _tilted[0], _tilted[2], _tilted[3]]), isFalse, reason: 'crossed over');
    expect(isCard(<Offset>[_tilted[0], _tilted[1], _tilted[1], _tilted[3]]), isFalse, reason: 'two dots on one corner');
    expect(cardSize(const <Offset>[Offset.zero, Offset(4000, 0), Offset(4000, 2000), Offset(0, 2000)]), const Size(1680, 840));
  });

  testWidgets('a tilted photo comes out as the card and nothing of the table, with its colour', (t) async {
    await t.runAsync(() async {
      final flat = await straightened(await _table(), _tilted);
      expect(flat.jpeg.sublist(0, 2), <int>[0xFF, 0xD8]);
      var blue = 0;
      for (var i = 0; i < flat.rgba.length; i += 4) {
        if (flat.rgba[i + 2] > 150) blue++;
      }
      expect(blue / (flat.rgba.length / 4), greaterThan(0.97));
      final c = int.parse(strongColour(flat.rgba)!.substring(1), radix: 16);   // drawing may round a shade by one
      for (final at in <int>[16, 8, 0]) {
        expect(((c >> at) & 255) - ((_blue.toARGB32() >> at) & 255), inInclusiveRange(-2, 2));
      }
      expect(strongColour(Uint8List.fromList(<int>[for (var i = 0; i < 400; i++) ...<int>[240, 238, 235, 255]])), isNull);
    });
  });

  test('what the card says fills the empty places only', () {
    final got = fillFrom(const <String, Object?>{'person': 'Priya', 'phone': '031 555 0000', 'website': 'www.x.co.za', 'services': <Object?>['Tiles']}, const CardForm(text: <String, String>{'phone': '035 789 1234', 'website': 'https://x.co.za/'}));
    expect(got.text, <String, String>{'person': 'Priya'});
    expect(got.services, <String>['Tiles']);
    expect(got.differs.single, contains('031 555 0000'));
    expect(fillFrom(const <String, Object?>{'phone': '+27 35 789 1234'}, const CardForm(text: <String, String>{'phone': '035 789 1234'})).differs, isEmpty);
  });

  Future<void> show(WidgetTester t, _Api api, {List<(Uint8List, String, String)>? shared}) async {
    t.view.physicalSize = const Size(1080, 10800);
    t.view.devicePixelRatio = 3;
    addTearDown(t.view.reset);
    await t.pumpWidget(MaterialApp(
      theme: officeTheme(),
      home: Scaffold(
        body: CardPage(
          api: api,
          sharer: (p, w, n) async {
            shared?.add((p, w, n));
            return true;
          },
        ),
      ),
    ));
    await settle(t);
  }

  testWidgets('the printed card is photographed, made straight, read, and saved like any change', (t) async {
    final before = pickEvidence;
    addTearDown(() => pickEvidence = before);
    late Uint8List photo;
    await t.runAsync(() async => photo = await _png(await _table()));
    pickEvidence = (_) async => EngineCaptureFile(bytes: photo, filename: 'c.png', contentType: 'image/png');
    final api = _Api();
    await show(t, api);
    expect(find.byKey(const Key('card-design-own')), findsNothing, reason: 'there is no photo to choose yet');
    await t.tap(find.byKey(const Key('own-card-take')));
    await settle(t);
    expect(find.byType(StraightenPage), findsOneWidget);
    await t.tap(find.byKey(const Key('straighten-turn')));
    await settle(t);
    await t.drag(find.byKey(const Key('straighten')), const Offset(20, 10));
    await t.tap(find.byKey(const Key('straighten-use')));
    await settle(t);
    expect(api.photo, isNotNull);
    expect(find.byKey(const Key('card-own')), findsOneWidget);
    expect(t.widget<TextField>(find.byKey(const Key('card-person'))).controller!.text, 'Priya Naidoo');
    expect(find.textContaining('another phone number, 031 555 0000'), findsOneWidget);
    await t.tap(find.byKey(const Key('card-save')));
    await settle(t);
    expect(api.sent, containsPair('design', 'own'));
    expect(api.sent, containsPair('picture', _Api.at));
    expect(api.sent, containsPair('email', 'priya@x.co.za'));
    expect(api.sent, isNot(contains('phone')));
    expect(t.takeException(), isNull);
  });

  testWidgets('and is what goes out', (t) async {
    final api = _Api(own: true), shared = <(Uint8List, String, String)>[];
    await t.runAsync(() async => api.photo = (await straightened(await _table(), _tilted)).jpeg);
    await show(t, api, shared: shared);
    expect(find.byKey(const Key('card-own')), findsOneWidget);
    expect(find.byKey(const Key('card-design-own')), findsOneWidget);
    await t.tap(find.byKey(const Key('card-send')));
    await settle(t);
    expect(shared.single.$1, api.photo);
    expect(shared.single.$3, 'sample-floors-card.jpg');
  });

  test('a business card among the papers opens whose it is', () {
    final p = parsePapers(200, <String, Object?>{'result': <String, Object?>{'papers': <Object?>[<String, Object?>{'id': 9, 'title': 'Business card, Azura', 'photos': <int>[4], 'partyId': 7}]}});
    expect(p!.single.home, ('party', 7));
  });
}
