// A photo of a paper (lib/core/ui/paper_button.dart, papers_page.dart; docs/decisions/papers.md). Pinned: one tap sends the photo with the place it was taken from and opens its card, with the photo above the lines; a long list of places
// opens as a list; what it is can be changed and approved there; a refusal is said in the engine's words; the papers page lists them and opens where each belongs. Recorded client, no network.
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:the_office/core/ui/evidence_photos.dart';
import 'package:the_office/core/ui/kept_file.dart';
import 'package:the_office/core/ui/message_file_page.dart';
import 'package:the_office/core/ui/paper_button.dart';
import 'package:the_office/core/ui/paper_pages.dart';
import 'package:the_office/core/ui/papers_page.dart';
import 'package:the_office/data/approvable.dart';
import 'package:the_office/data/papers.dart';
import 'package:the_office/engine/assistant_panel.dart' show EngineCaptureFile;
import 'package:the_office/engine/engine_api.dart';

class _Papers extends FixtureEngineApi implements PendingOne, HeldEdits, PapersApi {
  _Papers({this.refuse = false, this.fieldStaff = false}) : super(const <String, EngineResponse>{});
  final bool refuse;
  final bool fieldStaff;
  int sentPages = 0;
  String note = '';
  List<int> pages = <int>[31];
  String? filed;
  final List<int> later = <int>[];
  String? place;
  String where = 'general';
  bool approved = false;
  final List<Map<String, String>> sent = <Map<String, String>>[];

  EngineResponse _now(int id) => EngineResponse(200, <String, Object?>{
        'pending': <Object?>[
          <String, Object?>{
            'id': id,
            'type': 'engine.paper.record',
            'payload': '{}',
            'card': <String, Object?>{
              'title': 'A paper to file',
              'seen': 's${sent.length}',
              'paper': 31,
              'pages': pages,
              'photos': <int>[],
              'lines': <Object?>[
                <String, Object?>{
                  'label': 'Where it belongs',
                  'value': where,
                  'edit': <Object?>[
                    <String, Object?>{
                      'path': 'place',
                      'label': 'Where it belongs',
                      'kind': 'choice',
                      'value': where,
                      'options': <Object?>[
                        <String, Object?>{'value': 'general', 'label': 'General expense'},
                        for (var i = 1; i <= 8; i++) <String, Object?>{'value': 'job:$i', 'label': 'Mokoena: job $i'},
                      ],
                    },
                  ],
                },
              ],
            },
          },
        ],
      });

  @override
  Future<EngineResponse> fileMessage(int messageId, {int? file}) async {
    filed = '$messageId:$file';
    return const EngineResponse(200, <String, Object?>{'status': 'held', 'actionId': 7, 'captureId': 31});
  }

  @override
  Future<List<int>?> messageFile(int messageId, {int? file}) async => <int>[0x25, 0x50, 0x44, 0x46, 0x2d];

  @override
  Future<EngineResponse> sendPaper(List<EngineCaptureFile> pages, {required String idempotencyKey, String? place, String note = '', int? addTo, String? seen, int? paper}) async {
    if (paper != null) {
      later.add(paper);
      return const EngineResponse(200, <String, Object?>{'status': 'kept', 'message': 'The page is kept with the paper. The recorded amounts did not change.'});
    }
    if (addTo != null) {
      this.pages = <int>[...this.pages, for (var i = 0; i < pages.length; i++) 40 + i];
      return _now(addTo);
    }
    sentPages = pages.length;
    this.note = note;
    this.pages = <int>[for (var i = 0; i < pages.length; i++) 31 + i];
    if (fieldStaff) return const EngineResponse(200, <String, Object?>{'status': 'sent', 'captureId': 31, 'message': 'Sent to the office. They will check it and approve it.'});
    this.place = place;
    return refuse
        ? const EngineResponse(403, <String, Object?>{'error': 'not_permitted', 'message': 'Filing a paper needs permission you do not have.'})
        : const EngineResponse(200, <String, Object?>{'status': 'held', 'actionId': 7, 'captureId': 31});
  }

  @override
  Future<EngineResponse> papers() async => EngineResponse(200, <String, Object?>{
        'status': 'ok',
        'result': <String, Object?>{
          'papers': <Object?>[
            if (approved) <String, Object?>{'id': 5, 'title': 'Shop slip, Build It', 'date': '2026-12-23', 'number': 'T-441', 'photos': <int>[31, for (var i = 0; i < later.length; i++) 60 + i], 'pages': 1 + later.length, 'documentId': 12, 'orderId': null, 'jobId': null, 'jobIds': <int>[2, 3]},
          ],
        },
      });

  @override
  Future<EngineResponse> pendingOne(int actionId) async => _now(actionId);

  @override
  Future<EngineResponse> editHeld(int actionId, String seen, Map<String, String> changes) async {
    sent.add(changes);
    where = changes['place'] ?? where;
    return _now(actionId);
  }

  @override
  Future<EngineResponse> confirmSeen(int actionId, String seen) async {
    approved = true;
    return const EngineResponse(200, <String, Object?>{'status': 'confirmed'});
  }

  @override
  Future<List<int>?> evidencePhoto(int photoId) async => null;
}

Future<void> _settle(WidgetTester t) async {
  for (var i = 0; i < 8; i++) {
    await t.pump(const Duration(milliseconds: 100));
  }
}

void main() {
  setUp(() {
    pickEvidence = (camera) async => const EngineCaptureFile(bytes: <int>[1, 2, 3]);
    pickPaperFiles = () async => const <EngineCaptureFile>[EngineCaptureFile(bytes: <int>[0x25, 0x50, 0x44, 0x46, 0x2d], filename: 'bill.pdf', contentType: 'application/pdf')];
    pdfPictures = (pdf, {required bool first}) async => const [];
  });

  testWidgets('a photo taken on a job opens its card, which is corrected and approved there', (t) async {
    final api = _Papers();
    await t.pumpWidget(MaterialApp(home: Scaffold(body: SingleChildScrollView(child: PaperShelf(api: api, jobId: 2)))));
    await _settle(t);
    await t.tap(find.byKey(const Key('paper-take')));
    await _settle(t);
    await t.tap(find.byKey(const Key('pages-send')));
    await _settle(t);
    expect(api.place, 'job:2');
    expect(find.text('A paper to file'), findsOneWidget);
    expect(find.byKey(const Key('paper-picture')), findsOneWidget);
    await t.tap(find.byKey(const Key('line-0')));
    await _settle(t);
    await t.tap(find.byKey(const Key('edit-place')));
    await _settle(t);
    await t.tap(find.text('Mokoena: job 2').last);
    await _settle(t);
    await t.ensureVisible(find.byKey(const Key('edit-save')));
    await t.tap(find.byKey(const Key('edit-save')));
    await _settle(t);
    expect(api.sent.single, <String, String>{'place': 'job:2'});
    await t.tap(find.byKey(const Key('here-approve')));
    await _settle(t);
    expect(api.approved, isTrue);
    expect(find.byKey(const Key('photo-31')), findsOneWidget);
  });

  testWidgets('a refusal is said in the engine\'s own words', (t) async {
    await t.pumpWidget(MaterialApp(home: Scaffold(body: PaperButton(api: _Papers(refuse: true)))));
    await t.tap(find.byKey(const Key('paper-choose')));
    await _settle(t);
    await t.tap(find.byKey(const Key('pages-send')));
    await _settle(t);
    expect(find.text('Filing a paper needs permission you do not have.'), findsOneWidget);
  });

  testWidgets('several pages are photographed, one is taken off, and they are sent as one paper; a forgotten page is added on the card', (t) async {
    final api = _Papers();
    await t.pumpWidget(MaterialApp(home: Scaffold(body: PaperButton(api: api))));
    await t.tap(find.byKey(const Key('paper-take')));
    await _settle(t);
    for (var i = 0; i < 2; i++) {
      await t.tap(find.byKey(const Key('page-take')));
      await _settle(t);
    }
    expect(find.text('3 pages'), findsOneWidget);
    await t.tap(find.byKey(const Key('page-remove-1')));
    await _settle(t);
    await t.enterText(find.byKey(const Key('pages-note')), 'Two of two');
    await t.pump();
    await t.ensureVisible(find.byKey(const Key('pages-send')));
    expect(find.text('Read these 2 pages'), findsOneWidget);
    await t.tap(find.byKey(const Key('pages-send')));
    await _settle(t);
    expect(api.sentPages, 2);
    expect(api.note, 'Two of two');
    expect(find.textContaining('Page 1 of 2'), findsOneWidget);
    await t.tap(find.byKey(const Key('paper-add-page')));
    await _settle(t);
    expect(find.textContaining('of 3'), findsOneWidget);
  });

  testWidgets('field staff are told it went to the office, and get no card', (t) async {
    await t.pumpWidget(MaterialApp(home: Scaffold(body: PaperButton(api: _Papers(fieldStaff: true)))));
    await t.tap(find.byKey(const Key('paper-take')));
    await _settle(t);
    await t.tap(find.byKey(const Key('pages-send')));
    await _settle(t);
    expect(find.textContaining('Sent to the office'), findsOneWidget);
    expect(find.text('A paper to file'), findsNothing);
  });

  testWidgets('a PDF that came with a message is filed as a paper by one tap', (t) async {
    final api = _Papers();
    await t.pumpWidget(MaterialApp(home: MessageFilePage(api: api, messageId: 9, title: 'bill.pdf', file: 1)));
    await _settle(t);
    await t.tap(find.byKey(const Key('message-paper')));
    await _settle(t);
    expect(api.filed, '9:1');
    expect(find.text('A paper to file'), findsOneWidget);
  });

  testWidgets('nothing is offered where photos cannot be sent', (t) async {
    await t.pumpWidget(MaterialApp(home: Scaffold(body: PaperButton(api: FixtureEngineApi(const <String, EngineResponse>{})))));
    expect(find.byKey(const Key('paper-take')), findsNothing);
  });

  testWidgets('the papers page starts empty, lists a paper once kept, and opens where it belongs', (t) async {
    final api = _Papers();
    final opened = <String>[];
    Widget page(Key key) => MaterialApp(home: PapersPage(key: key, api: api, onOpen: (kind, id) => opened.add('$kind:$id')));
    await t.pumpWidget(page(const Key('a')));
    await _settle(t);
    expect(find.byKey(const Key('papers-empty')), findsOneWidget);
    api.approved = true;
    await t.pumpWidget(page(const Key('b')));
    await _settle(t);
    expect(find.text('Shop slip, Build It'), findsOneWidget);
    await t.tap(find.byKey(const Key('paper-later-5')));
    await _settle(t);
    expect(api.later, <int>[5]);
    expect(find.byKey(const Key('photo-60')), findsOneWidget);
    expect(find.textContaining('did not change'), findsOneWidget);
    await t.ensureVisible(find.textContaining('Open where it belongs'));
    await t.tap(find.textContaining('Open where it belongs'));
    expect(opened, <String>['document:12']);
  });

  test('an answer that cannot be read is not an empty list', () {
    expect(parsePapers(500, null), isNull);
    expect(parsePapers(200, <String, Object?>{'result': <String, Object?>{'papers': <Object?>[]}}), isEmpty);
  });
}
