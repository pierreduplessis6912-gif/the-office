// Photos on a job (lib/core/ui/job_photos.dart, docs/decisions/job-photos.md). Pinned: before, during and after each have their own photos; a photo is kept with the job as the one that was chosen; the next one starts where the last stopped; one can be taken off, after asking; nothing is added to a cancelled job.
import 'dart:typed_data';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:the_office/core/ui/evidence_photos.dart';
import 'package:the_office/core/ui/job_photos.dart';
import 'package:the_office/data/approvable.dart';
import 'package:the_office/data/job_photos.dart';
import 'package:the_office/engine/assistant_panel.dart' show EngineCaptureFile;
import 'package:the_office/engine/engine_api.dart';
import 'package:the_office/engine/engine_fixtures.dart';

class _Api extends FixtureEngineApi implements JobPhotoApi, HeldEdits {
  _Api() : super(const <String, EngineResponse>{});
  final List<Map<String, Object?>> said = <Map<String, Object?>>[];
  @override
  Future<EngineResponse> captureImage(List<int> bytes, {required String kind, required String idempotencyKey, String? intent, int? partyId, int? jobId, String? caption, String filename = 'photo.jpg', String contentType = 'image/jpeg'}) async => const EngineResponse(200, <String, Object?>{'captureId': 12});
  @override
  Future<EngineResponse> jobPhoto(Map<String, Object?> body) async {
    said.add(body);
    return const EngineResponse(200, <String, Object?>{'status': 'ok'});
  }

  @override
  Future<List<int>?> evidencePhoto(int photoId) async => null;
  @override
  Future<EngineResponse> editHeld(int actionId, String seen, Map<String, String> changes) async => const EngineResponse(404, null);
  @override
  Future<EngineResponse> confirmSeen(int actionId, String seen) async => const EngineResponse(404, null);
}

void main() {
  final before = pickEvidence;
  setUp(() => pickEvidence = (_) async => EngineCaptureFile(bytes: Uint8List(1), filename: 'a.jpg', contentType: 'image/jpeg'));
  tearDown(() => pickEvidence = before);
  Future<_Api> show(WidgetTester t, List<JobPhoto> photos, {bool open = true, VoidCallback? changed}) async {
    final api = _Api();
    await t.pumpWidget(MaterialApp(home: Scaffold(body: SingleChildScrollView(child: JobPhotos(api: api, jobId: 4, photos: photos, open: open, onChanged: changed)))));
    await t.pump();
    return api;
  }

  test('the engine\'s answer is read, and what is not one is left out', () {
    expect(JobPhoto.read(<Object?>[<String, Object?>{'photoId': 5, 'of': 'after', 'on': '2026-12-30'}, <String, Object?>{'photoId': 6, 'of': 'later'}, 'x']).map((p) => (p.photoId, p.of)), <(int, JobPhase)>[(5, JobPhase.after)]);
  });

  testWidgets('a photo is kept as the one that was chosen', (t) async {
    var changed = 0;
    final api = await show(t, const <JobPhoto>[], changed: () => changed++);
    expect(find.text('No photos from before the work.'), findsOneWidget);
    await t.tap(find.byKey(const Key('job-photos-after')));
    await t.pump();
    await t.tap(find.text('Take a photo after'));
    await t.pumpAndSettle();
    expect(api.said.single, <String, Object?>{'jobId': 4, 'photoId': 12, 'of': 'after'});
    expect(changed, 1);
  });

  testWidgets('it opens where the last photo stopped, and one can be taken off', (t) async {
    final api = await show(t, const <JobPhoto>[JobPhoto(photoId: 5, of: JobPhase.before), JobPhoto(photoId: 6, of: JobPhase.during)]);
    expect(find.text('Before 1'), findsOneWidget);
    expect(find.byKey(const Key('job-photo-6')), findsOneWidget);
    expect(find.byKey(const Key('job-photo-5')), findsNothing);
    await t.tap(find.byKey(const Key('job-photo-6')));
    await t.pumpAndSettle();
    await t.tap(find.byKey(const Key('job-photo-off')));
    await t.pumpAndSettle();
    expect(api.said, isEmpty, reason: 'asked first');
    await t.tap(find.byKey(const Key('job-photo-off-yes')));
    await t.pumpAndSettle();
    expect(api.said.single, <String, Object?>{'jobId': 4, 'photoId': 6, 'remove': true});
  });

  testWidgets('nothing is added to a cancelled job', (t) async {
    await show(t, const <JobPhoto>[JobPhoto(photoId: 5, of: JobPhase.after)], open: false);
    expect(find.byKey(const Key('job-photo-take')), findsNothing);
    expect(find.byKey(const Key('job-photo-5')), findsOneWidget);
  });
}
