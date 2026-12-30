// Approve on the spot (lib/core/ui/approval_here.dart; docs/decisions/approval-cards.md, section 6). Pinned: a form opens the card over itself and Approve closes the form; "Change it" declines and keeps what was typed; "Decide later" and
// closing the sheet decide nothing; a refusal keeps the card and says why; a long card keeps its buttons in view; when this person cannot see the card, the page says where it waits; something said to the orb is approved in the answer
// itself; the orb steps aside while a card is open; an open page reads itself again once something is recorded. Recorded client, no network.
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:the_office/core/orb_answer.dart';
import 'package:the_office/core/page_scope.dart';
import 'package:the_office/core/records_changed.dart';
import 'package:the_office/core/ui/approval_here.dart';
import 'package:the_office/core/ui/evidence_photos.dart';
import 'package:the_office/data/approvable.dart';
import 'package:the_office/data/orb_asker.dart';
import 'package:the_office/engine/assistant_panel.dart' show EngineCaptureFile;
import 'package:the_office/engine/engine_api.dart';
import 'package:the_office/engine/party_form.dart';
import 'package:the_office/features/orb/orb_overlay.dart';
import 'package:the_office/features/orb_loop/answer_screen.dart';

class _Api extends FixtureEngineApi implements PendingOne {
  _Api({this.lines = 1, this.visible = true, this.refuse = false}) : super(const <String, EngineResponse>{});
  final int lines;
  final bool visible;
  final bool refuse;
  final List<int> approved = <int>[];
  final List<int> declined = <int>[];

  @override
  Future<EngineResponse> propose(String capability, Map<String, Object?> payload, String transcript) async => const EngineResponse(200, <String, Object?>{'status': 'held', 'actionId': 7, 'message': 'Held.'});

  @override
  Future<EngineResponse> interpret(String text, {Map<String, Object?>? scope, String? previous}) async =>
      const EngineResponse(200, <String, Object?>{'status': 'held', 'actionId': 7, 'message': 'Held.', 'understood': <String, Object?>{'capability': 'party.create', 'interpreter': 'model'}});

  @override
  Future<EngineResponse> pendingOne(int actionId) async => EngineResponse(200, <String, Object?>{
        'pending': <Object?>[
          if (visible)
            <String, Object?>{
              'id': actionId,
              'type': 'engine.party.create',
              'payload': '{}',
              'source_transcript': 'x',
              'card': <String, Object?>{
                'title': 'Add a customer or supplier',
                'lines': <Object?>[for (var i = 1; i <= lines; i++) <String, Object?>{'label': 'Line $i', 'value': 'Dlamini Timber $i'}],
              },
            },
        ],
      });

  @override
  Future<EngineResponse> confirm(int actionId) async {
    if (refuse) return const EngineResponse(409, <String, Object?>{'error': 'stale', 'message': 'The books moved since.'});
    approved.add(actionId);
    return const EngineResponse(200, <String, Object?>{'status': 'confirmed'});
  }

  @override
  Future<EngineResponse> reject(int actionId) async {
    declined.add(actionId);
    return const EngineResponse(200, <String, Object?>{'status': 'rejected'});
  }
}

/// An engine that lets the name on the card be corrected, and refuses to approve a reading that is no longer the current one.
class _Editable extends _Api implements HeldEdits {
  String name = 'Dlamni Timber';
  int reading = 1;
  final List<Map<String, String>> sent = <Map<String, String>>[];

  EngineResponse _now(int id) => EngineResponse(200, <String, Object?>{
        'status': 'edited',
        'pending': <Object?>[
          <String, Object?>{
            'id': id,
            'type': 'engine.party.create',
            'payload': '{}',
            'card': <String, Object?>{
              'title': 'Add a customer or supplier',
              'seen': 'r$reading',
              'lines': <Object?>[
                <String, Object?>{
                  'label': 'Name',
                  'value': name,
                  'edit': <Object?>[<String, Object?>{'path': 'name', 'label': 'Name', 'kind': 'text', 'value': name}],
                },
                <String, Object?>{'label': 'Role', 'value': 'supplier'},
              ],
            },
          },
        ],
      });

  @override
  Future<EngineResponse> pendingOne(int actionId) async => _now(actionId);

  @override
  Future<EngineResponse> editHeld(int actionId, String seen, Map<String, String> changes) async {
    sent.add(changes);
    if (changes['name']!.isEmpty) return const EngineResponse(422, <String, Object?>{'error': 'invalid_payload', 'message': 'Name cannot be left empty.'});
    name = changes['name']!;
    reading++;
    return _now(actionId);
  }

  @override
  Future<List<int>?> evidencePhoto(int photoId) async => null;

  @override
  Future<EngineResponse> confirmSeen(int actionId, String seen) async {
    if (seen != 'r$reading') return const EngineResponse(409, <String, Object?>{'error': 'stale', 'message': 'This was changed after you opened it.'});
    approved.add(actionId);
    return const EngineResponse(200, <String, Object?>{'status': 'confirmed'});
  }
}

/// A new customer's card, whose address is corrected like every address: with streets and the spot.
class _Address extends _Editable {
  @override
  Future<EngineResponse> read(String path) async => path.contains('typing=') ? const EngineResponse(200, <String, Object?>{'status': 'ok', 'result': <String, Object?>{'found': <Object?>[<String, Object?>{'address': '15 Sea View Drive, Umkomaas', 'pin': '-30.200000,30.790000'}]}}) : await super.read(path);
  @override
  EngineResponse _now(int id) => EngineResponse(200, <String, Object?>{
        'pending': <Object?>[
          <String, Object?>{
            'id': id,
            'type': 'engine.party.create',
            'payload': '{}',
            'card': <String, Object?>{
              'title': 'Add a customer or supplier',
              'seen': 'r$reading',
              'lines': <Object?>[
                <String, Object?>{'label': 'Address', 'value': '3 Hill Street', 'edit': <Object?>[<String, Object?>{'path': 'contact.address', 'label': 'Address', 'kind': 'text', 'value': '3 Hill Street', 'pin': ''}]},
              ],
            },
          },
        ],
      });
  @override
  Future<EngineResponse> editHeld(int actionId, String seen, Map<String, String> changes) async {
    sent.add(changes);
    return _now(actionId);
  }
}

/// A straight invoice's card, which offers the quote page instead.
class _Invoice extends _Editable {
  @override
  EngineResponse _now(int id) => EngineResponse(200, <String, Object?>{
        'pending': <Object?>[
          <String, Object?>{'id': id, 'type': 'engine.invoice.issue', 'payload': '{}', 'card': <String, Object?>{
            'title': 'Issue an invoice',
            'seen': 'r1',
            'lines': <Object?>[<String, Object?>{'label': 'Not here, to order', 'value': 'Oak vinyl, 4 boxes'}],
            'instead': <String, Object?>{'words': 'Make it a quote instead', 'quote': <String, Object?>{'changes': <Object?>[], 'ask': null}},
          }},
        ],
      });
}

/// A delivery card: a line with a choice, and photos.
class _Delivery extends _Api implements HeldEdits {
  final List<Map<String, String>> sent = <Map<String, String>>[];
  final List<int> photos = <int>[];
  String? intent;
  String fate = '';

  EngineResponse _now(int id) => EngineResponse(200, <String, Object?>{
        'pending': <Object?>[
          <String, Object?>{
            'id': id,
            'type': 'engine.delivery.arrive',
            'payload': '{}',
            'card': <String, Object?>{
              'title': 'A delivery arrived',
              'seen': 's${sent.length}',
              'photos': photos,
              'lines': <Object?>[
                <String, Object?>{
                  'label': 'Laminate',
                  'value': fate == '' ? '10 box arrived' : '10 box arrived, 1 damaged',
                  'edit': <Object?>[
                    <String, Object?>{'path': 'lines.0.badMilli', 'label': 'Damaged or wrong', 'kind': 'quantity', 'value': '0'},
                    <String, Object?>{
                      'path': 'lines.0.fate',
                      'label': 'What happened to those',
                      'kind': 'choice',
                      'value': fate,
                      'options': <Object?>[<String, Object?>{'value': '', 'label': 'Nothing was wrong'}, <String, Object?>{'value': 'sent_back', 'label': 'Sent back'}, <String, Object?>{'value': 'kept', 'label': 'Kept, to claim'}],
                    },
                  ],
                },
              ],
            },
          },
        ],
      });

  @override
  Future<EngineResponse> pendingOne(int actionId) async => _now(actionId);

  @override
  Future<EngineResponse> editHeld(int actionId, String seen, Map<String, String> changes) async {
    sent.add(changes);
    fate = changes['lines.0.fate'] ?? fate;
    final add = int.tryParse(changes['photos.add'] ?? ''), off = int.tryParse(changes['photos.remove'] ?? '');
    if (add != null) photos.add(add);
    if (off != null) photos.remove(off);
    return _now(actionId);
  }

  @override
  Future<EngineResponse> captureImage(List<int> bytes, {required String kind, required String idempotencyKey, String? intent, int? partyId, int? jobId, String? caption, String filename = 'photo.jpg', String contentType = 'image/jpeg'}) async {
    this.intent = intent;
    return const EngineResponse(200, <String, Object?>{'status': 'kept', 'captureId': 31});
  }

  @override
  Future<List<int>?> evidencePhoto(int photoId) async => null;

  @override
  Future<EngineResponse> confirmSeen(int actionId, String seen) => confirm(actionId);
}

Future<void> _settle(WidgetTester t) async {
  await t.pump();
  await t.pump();
  await t.pump(const Duration(milliseconds: 500));
  await t.pump(const Duration(milliseconds: 500));
}

Future<List<String>> _sendForm(WidgetTester t, _Api api) async {
  final closed = <String>[];
  await t.pumpWidget(MaterialApp(home: Scaffold(body: PartyForm(api: api, onClose: () => closed.add('closed')))));
  await t.pump();
  await t.enterText(find.byKey(const Key('party-form-name')), 'Dlamini Timber');
  await t.ensureVisible(find.byKey(const Key('party-form-send')));
  await t.tap(find.byKey(const Key('party-form-send')));
  await _settle(t);
  return closed;
}

class _Reads extends StatefulWidget {
  const _Reads(this.onRead);
  final VoidCallback onRead;
  @override
  State<_Reads> createState() => _ReadsState();
}

class _ReadsState extends State<_Reads> with ReloadOnChange<_Reads> {
  @override
  void reload() => widget.onRead();
  @override
  Widget build(BuildContext context) => const SizedBox.shrink();
}

void main() {
  testWidgets('an invoice that is better a quote: the card is put away and the quote page opens', (t) async {
    final api = _Invoice(), pages = PageScopeRegistry(), went = <Object?>[];
    addTearDown(pages.dispose);
    pages.house = OrbHouse(ask: (_) => (_, __) async => const OrbAnswer('', <AnswerView>[], <String>[]), go: (g) {
      went.add(g.quote);
      return const Scaffold(body: Text('the quote page'));
    });
    await t.pumpWidget(MaterialApp(navigatorObservers: <NavigatorObserver>[OrbRoutes(pages)], builder: (_, child) => PageScopeHost(registry: pages, child: child!), home: Scaffold(body: PartyForm(api: api, onClose: () {}))));
    await t.pump();
    await t.enterText(find.byKey(const Key('party-form-name')), 'Dlamini Timber');
    await t.ensureVisible(find.byKey(const Key('party-form-send')));
    await t.tap(find.byKey(const Key('party-form-send')));
    await _settle(t);
    await t.tap(find.byKey(const Key('here-instead')));
    await _settle(t);
    await _settle(t);
    expect(api.declined, hasLength(1));
    expect(went, <Object?>[<String, Object?>{'changes': <Object?>[], 'ask': null}]);
    expect(find.text('the quote page'), findsOneWidget);
    expect(t.takeException(), isNull);
  });

  testWidgets('an address on a card is corrected with streets, and its spot goes with it', (t) async {
    final api = _Address();
    await _sendForm(t, api);
    await t.tap(find.byKey(const Key('line-0')));
    await _settle(t);
    await t.enterText(find.byKey(const Key('edit-contact.address')), '15 Sea Vi');
    await _settle(t);
    await t.ensureVisible(find.byKey(const Key('where-found-0')));
    await t.tap(find.byKey(const Key('where-found-0')));
    await _settle(t);
    await t.ensureVisible(find.byKey(const Key('edit-save')));
    await t.tap(find.byKey(const Key('edit-save')));
    await _settle(t);
    expect(api.sent.single, <String, String>{'contact.address': '15 Sea View Drive, Umkomaas', 'contact.mapPin': '-30.200000,30.790000'});
    expect(t.takeException(), isNull);
  });

  testWidgets('a form opens the card over itself; Approve records it and the form is done', (t) async {
    final api = _Api();
    final closed = await _sendForm(t, api);
    expect(find.text('Add a customer or supplier'), findsOneWidget);
    expect(find.text('Dlamini Timber 1'), findsOneWidget);
    expect(api.approved, isEmpty);
    expect(closed, isEmpty);
    await t.tap(find.byKey(const Key('here-approve')));
    await _settle(t);
    expect(api.approved, <int>[7]);
    expect(closed, <String>['closed']);
    expect(find.text('Done: it is now recorded.'), findsOneWidget);
  });

  testWidgets('"Change it" declines what was sent and keeps what was typed', (t) async {
    final api = _Api();
    final closed = await _sendForm(t, api);
    await t.tap(find.text('Change it'));
    await _settle(t);
    expect(api.declined, <int>[7]);
    expect(api.approved, isEmpty);
    expect(closed, isEmpty);
    expect(find.widgetWithText(TextField, 'Dlamini Timber'), findsOneWidget);
    expect(find.byKey(const Key('here-approve')), findsNothing);
  });

  testWidgets('"Decide later" decides nothing and says where it waits', (t) async {
    final api = _Api();
    final closed = await _sendForm(t, api);
    await t.tap(find.byKey(const Key('here-later')));
    await _settle(t);
    expect(api.approved, isEmpty);
    expect(api.declined, isEmpty);
    expect(closed, <String>['closed']);
    expect(find.text(keptForLater), findsOneWidget);
  });

  testWidgets('tapping beside the card decides nothing', (t) async {
    final api = _Api();
    await _sendForm(t, api);
    expect(find.byKey(const Key('here-approve')), findsOneWidget);
    await t.tapAt(const Offset(10, 10));
    await _settle(t);
    expect(find.byKey(const Key('here-approve')), findsNothing);
    expect(api.approved, isEmpty);
    expect(api.declined, isEmpty);
  });

  testWidgets('a refusal keeps the card open and says why', (t) async {
    final api = _Api(refuse: true);
    final closed = await _sendForm(t, api);
    await t.tap(find.byKey(const Key('here-approve')));
    await _settle(t);
    expect(find.text('The books moved since.'), findsOneWidget);
    expect(find.byKey(const Key('here-approve')), findsOneWidget);
    expect(closed, isEmpty);
  });

  testWidgets('a long card keeps Approve in view', (t) async {
    await _sendForm(t, _Api(lines: 60));
    expect(find.byKey(const Key('here-approve')).hitTestable(), findsOneWidget);
    expect(find.text('Dlamini Timber 60'), findsOneWidget);
  });

  testWidgets('when this person cannot see the card, the form says where it waits', (t) async {
    final api = _Api(visible: false);
    final closed = await _sendForm(t, api);
    expect(find.byKey(const Key('here-approve')), findsNothing);
    expect(find.byKey(const Key('party-form-sent')), findsOneWidget);
    expect(closed, isEmpty);
  });

  testWidgets('something said is approved in the answer itself', (t) async {
    final api = _Api();
    final answer = await t.runAsync(() => OrbAsker.forBusiness(api).ask('Add Dlamini Timber', null));
    expect(answer!.approvals.single.actionId, 7);
    expect(answer.capability, 'party.create');
    await t.pumpWidget(MaterialApp(home: Scaffold(body: AnswerScreen(answer: answer, onAgain: () {}, onDone: () {}))));
    await _settle(t);
    expect(find.text('Dlamini Timber 1'), findsOneWidget);
    await t.ensureVisible(find.byKey(const Key('here-approve')));
    await t.tap(find.byKey(const Key('here-approve')));
    await _settle(t);
    expect(api.approved, <int>[7]);
    expect(find.byKey(const Key('here-outcome')), findsOneWidget);
    expect(find.byKey(const Key('here-approve')), findsNothing);
  });

  testWidgets('the small orb offers the card on the page it is on', (t) async {
    final api = _Api();
    await t.pumpWidget(MaterialApp(
      builder: (c, child) => OrbOverlay(child: child!),
      home: PageTag(kind: 'job', id: 1, label: 'Job: Lounge', questions: const <OrbQuestion>[OrbQuestion('add', 'Add Dlamini')], ask: OrbAsker.forPage(api, 'job', 1).ask, child: const Scaffold(body: Text('the job'))),
    ));
    await t.pump();
    await t.tap(find.byKey(const Key('orb-button')));
    await t.pump();
    await t.tap(find.byKey(const Key('orb-q-add')));
    await _settle(t);
    await t.ensureVisible(find.byKey(const Key('here-approve')));
    await t.tap(find.byKey(const Key('here-approve')));
    await _settle(t);
    expect(api.approved, <int>[7]);
    expect(find.text('the job'), findsOneWidget);
  });

  testWidgets('the orb steps aside while a card is open', (t) async {
    final api = _Api();
    await t.pumpWidget(MaterialApp(
      builder: (c, child) => OrbOverlay(child: child!),
      home: PageTag(kind: 'party', id: 1, label: 'New', child: Scaffold(body: Builder(builder: (c) => TextButton(onPressed: () => sendAndDecide(c, api, 'party.create', const <String, Object?>{}, 'x'), child: const Text('send'))))),
    ));
    await t.pump();
    expect(find.byKey(const Key('orb-button')), findsOneWidget);
    await t.tap(find.text('send'));
    await _settle(t);
    expect(find.byKey(const Key('here-approve')), findsOneWidget);
    expect(find.byKey(const Key('orb-button')), findsNothing);
    await t.tap(find.byKey(const Key('here-later')));
    await _settle(t);
    expect(find.byKey(const Key('orb-button')), findsOneWidget);
  });

  testWidgets('an open page reads itself again when something is recorded, not when it is declined or refused', (t) async {
    var reads = 0;
    await t.pumpWidget(_Reads(() => reads++));
    await Approvable(_Api(), 7).decide(approve: false);
    await Approvable(_Api(refuse: true), 7).decide(approve: true);
    expect(reads, 0);
    await Approvable(_Api(), 7).decide(approve: true);
    expect(reads, 1);
    await t.pumpWidget(const SizedBox.shrink());
    await Approvable(_Api(), 7).decide(approve: true);
    expect(reads, 1);
  });

  testWidgets('a typo is corrected on the card, and what is approved is the corrected card', (t) async {
    final api = _Editable();
    final closed = await _sendForm(t, api);
    expect(find.byKey(const Key('line-0')), findsOneWidget);
    expect(find.byKey(const Key('line-1')), findsNothing);
    await t.tap(find.byKey(const Key('line-0')));
    await _settle(t);
    expect(t.widget<FilledButton>(find.byKey(const Key('here-approve'))).onPressed, isNull);
    await t.enterText(find.byKey(const Key('edit-name')), 'Dlamini Timber');
    await t.ensureVisible(find.byKey(const Key('edit-save')));
    await t.tap(find.byKey(const Key('edit-save')));
    await _settle(t);
    expect(api.sent, <Map<String, String>>[<String, String>{'name': 'Dlamini Timber'}]);
    expect(api.approved, isEmpty);
    expect(find.byKey(const Key('edit-name')), findsNothing);
    expect(find.text('Dlamni Timber'), findsNothing);
    await t.tap(find.byKey(const Key('here-approve')));
    await _settle(t);
    expect(api.approved, <int>[7]);
    expect(closed, <String>['closed']);
  });

  testWidgets('a correction the engine refuses says why and keeps what was typed; Cancel leaves the card as it was', (t) async {
    final api = _Editable();
    await _sendForm(t, api);
    await t.tap(find.byKey(const Key('line-0')));
    await _settle(t);
    await t.enterText(find.byKey(const Key('edit-name')), '');
    await t.ensureVisible(find.byKey(const Key('edit-save')));
    await t.tap(find.byKey(const Key('edit-save')));
    await _settle(t);
    expect(find.text('Name cannot be left empty.'), findsOneWidget);
    expect(find.byKey(const Key('edit-name')), findsOneWidget);
    await t.ensureVisible(find.byKey(const Key('edit-cancel')));
    await t.tap(find.byKey(const Key('edit-cancel')));
    await _settle(t);
    expect(find.text('Dlamni Timber'), findsOneWidget);
    expect(t.widget<FilledButton>(find.byKey(const Key('here-approve'))).onPressed, isNotNull);
  });

  testWidgets('a card changed by someone else is shown as it now stands, not approved', (t) async {
    final api = _Editable();
    await _sendForm(t, api);
    api
      ..name = 'Dlamini and Sons'
      ..reading = 5;
    await t.tap(find.byKey(const Key('here-approve')));
    await _settle(t);
    expect(api.approved, isEmpty);
    expect(find.text('This was changed after you opened it.'), findsOneWidget);
    expect(find.text('Dlamini and Sons'), findsOneWidget);
    await t.tap(find.byKey(const Key('here-approve')));
    await _settle(t);
    expect(api.approved, <int>[7]);
  });

  testWidgets('a delivery card asks what was damaged and what happened to it, and takes photos', (t) async {
    final api = _Delivery();
    final before = pickEvidence;
    addTearDown(() => pickEvidence = before);
    pickEvidence = (camera) async => const EngineCaptureFile(bytes: <int>[1, 2, 3]);
    await t.pumpWidget(MaterialApp(home: Scaffold(body: Builder(builder: (c) => TextButton(onPressed: () => sendAndDecide(c, api, 'delivery.arrive', const <String, Object?>{}, 'x'), child: const Text('go'))))));
    await t.tap(find.text('go'));
    await _settle(t);
    await t.tap(find.byKey(const Key('line-0')));
    await _settle(t);
    expect(find.byKey(const Key('photo-take')), findsNothing);
    await t.enterText(find.byKey(const Key('edit-lines.0.badMilli')), '1');
    await t.tap(find.byKey(const Key('edit-lines.0.fate-kept')));
    await t.pump();
    await t.ensureVisible(find.byKey(const Key('edit-save')));
    await t.tap(find.byKey(const Key('edit-save')));
    await _settle(t);
    expect(api.sent.single, <String, String>{'lines.0.badMilli': '1', 'lines.0.fate': 'kept'});
    expect(find.text('10 box arrived, 1 damaged'), findsOneWidget);
    await t.ensureVisible(find.byKey(const Key('photo-take')));
    await t.tap(find.byKey(const Key('photo-take')));
    await _settle(t);
    expect(api.intent, 'evidence');
    expect(api.sent.last, <String, String>{'photos.add': '31'});
    expect(find.byKey(const Key('photo-31')), findsOneWidget);
    await t.tap(find.byKey(const Key('photo-remove-31')));
    await _settle(t);
    expect(find.byKey(const Key('photo-31')), findsNothing);
    await t.tap(find.byKey(const Key('here-approve')));
    await _settle(t);
    expect(api.approved, <int>[7]);
  });
}
