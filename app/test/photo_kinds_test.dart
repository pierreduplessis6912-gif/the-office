// What a photo of a delivery shows (lib/core/ui/photo_kinds.dart, docs/decisions/deliveries.md, section 5). Pinned: when something came it is asked whether all of it did, or to read the note, and both go on from there; the signed note and the damage each have a button; damage to one of several lines is asked; the words stand under the photo; a photo can be added to a delivery that was recorded, and a refusal is said. Recorded client, no network.
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:the_office/core/ui/evidence_photos.dart';
import 'package:the_office/core/ui/photo_kinds.dart';
import 'package:the_office/data/approvable.dart';
import 'package:the_office/data/papers.dart';
import 'package:the_office/engine/assistant_panel.dart' show EngineCaptureFile;
import 'package:the_office/engine/engine_api.dart';
import 'package:the_office/engine/engine_fixtures.dart';

class _Api extends FixtureEngineApi implements HeldEdits, PapersApi, DeliveryPhotoApi {
  _Api({this.refuse = false}) : super(const <String, EngineResponse>{});
  final bool refuse;
  final List<Map<String, Object?>> kept = <Map<String, Object?>>[];
  @override
  Future<EngineResponse> captureImage(List<int> bytes, {required String kind, String? intent, String? caption, required String idempotencyKey, String filename = 'photo.jpg', String contentType = 'image/jpeg', int? partyId, int? jobId}) async => const EngineResponse(200, <String, Object?>{'captureId': 31});
  @override
  Future<EngineResponse> deliveryPhoto(Map<String, Object?> body) async {
    kept.add(body);
    return refuse ? const EngineResponse(422, <String, Object?>{'message': 'That photo is kept with the delivery already.'}) : const EngineResponse(200, <String, Object?>{'status': 'ok'});
  }

  @override
  Future<List<int>?> evidencePhoto(int photoId) async => null;
  @override
  Future<EngineResponse> editHeld(int actionId, String seen, Map<String, String> changes) async => const EngineResponse(404, null);
  @override
  Future<EngineResponse> confirmSeen(int actionId, String seen) async => const EngineResponse(404, null);
  @override
  Future<EngineResponse> sendPaper(List<EngineCaptureFile> pages, {required String idempotencyKey, String? place, String note = '', int? addTo, String? seen, int? paper}) async => const EngineResponse(404, null);
  @override
  Future<EngineResponse> fileMessage(int messageId, {int? file}) async => const EngineResponse(404, null);
  @override
  Future<EngineResponse> papers() async => const EngineResponse(404, null);
}

const List<PhotoKind> _kinds = <PhotoKind>[(value: 'signed', label: 'Signed delivery note'), (value: 'damage:1', label: 'Damage: Laminate'), (value: 'damage:2', label: 'Damage: Trim')];

void main() {
  late Future<EngineCaptureFile?> Function(bool) before;
  late List<bool> camera;
  setUp(() {
    before = pickEvidence;
    camera = <bool>[];
    pickEvidence = (c) async {
      camera.add(c);
      return const EngineCaptureFile(bytes: <int>[1, 2, 3]);
    };
  });
  tearDown(() => pickEvidence = before);
  Future<void> show(WidgetTester t, Widget w) async {
    await t.pumpWidget(MaterialApp(home: Scaffold(body: SingleChildScrollView(child: w))));
    await t.pump();
  }

  testWidgets('a photo is added to a delivery that was recorded, and says what it shows', (t) async {
    final api = _Api();
    var read = 0;
    await show(t, DeliveryPhotos(api: api, documentId: 12, rows: const <Map<String, Object?>>[<String, Object?>{'photoId': 5, 'on': '2026-12-29', 'label': 'Damage: Laminate'}], kinds: _kinds, onAdded: () => read++));
    expect(t.widget<Text>(find.byKey(const Key('photo-label-5'))).data, 'Damage: Laminate');
    await t.tap(find.byKey(const Key('photo-signed')));
    await t.pumpAndSettle();
    expect(camera, <bool>[true]);
    expect(api.kept.single, <String, Object?>{'documentId': 12, 'photoId': 31, 'of': 'signed'});
    expect(read, 1);
    await t.tap(find.byKey(const Key('photo-damage')));
    await t.pumpAndSettle();
    expect(find.text('Damage to what?'), findsOneWidget);
    await t.tap(find.byKey(const Key('photo-of-damage:2')));
    await t.pumpAndSettle();
    expect(api.kept.last['of'], 'damage:2');
    await t.tap(find.byKey(const Key('photo-choose')));
    await t.pumpAndSettle();
    expect(find.text('What does it show?'), findsOneWidget);
    await t.tap(find.byKey(const Key('photo-of-signed')));
    await t.pumpAndSettle();
    expect((camera.last, api.kept.last['of']), (false, 'signed'));
  });

  testWidgets('a refusal is said', (t) async {
    await show(t, DeliveryPhotos(api: _Api(refuse: true), documentId: 12, rows: const <Map<String, Object?>>[], kinds: _kinds));
    await t.tap(find.byKey(const Key('photo-signed')));
    await t.pumpAndSettle();
    expect(find.text('That photo is kept with the delivery already.'), findsOneWidget);
  });

  testWidgets('something came: all of it, or read the note', (t) async {
    bool? all;
    await show(t, Builder(builder: (c) => TextButton(onPressed: () async => all = await askWhatCame(c, _Api(), 41), child: const Text('It came'))));
    await t.tap(find.text('It came'));
    await t.pumpAndSettle();
    expect(find.text('Photograph the delivery note'), findsOneWidget);
    await t.tap(find.byKey(const Key('came-all')));
    await t.pumpAndSettle();
    expect(all, isTrue);
  });
}
