// The pack forms (lib/engine/pack_forms.dart): note a lead, open a service case, register a vehicle or tool. Each sends exactly the payload the assistant would (lead.create, case.open, asset.register) to be HELD; plain
// mistakes are not sent; the engine's own reason is shown on a refusal. Recorded client, no network.
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:the_office/engine/engine_api.dart';
import 'package:the_office/engine/pack_forms.dart';
import 'package:the_office/engine/pack_rooms.dart';

class _Api extends FixtureEngineApi {
  final EngineResponse answer;
  final List<Map<String, Object?>> sent = <Map<String, Object?>>[];
  _Api(this.answer) : super(<String, EngineResponse>{});

  @override
  Future<EngineResponse> propose(String capability, Map<String, Object?> payload, String transcript) async {
    sent.add(<String, Object?>{'capability': capability, 'payload': payload});
    return answer;
  }

  @override
  Future<EngineResponse> parties({String? role}) async => const EngineResponse(200, <String, Object?>{
        'status': 'ok',
        'result': <String, Object?>{
          'parties': [
            <String, Object?>{'id': 3, 'name': 'Mokoena', 'roles': ['customer']},
            <String, Object?>{'id': 4, 'name': 'Timber Supplies', 'roles': ['supplier']},
            <String, Object?>{'id': 5, 'name': 'Sepo', 'roles': ['installer']},
          ],
        },
      });

  final List<String> asked = <String>[];

  @override
  Future<EngineResponse> read(String path) async {
    asked.add(path);
    if (path.startsWith('/engine/history')) {
      return const EngineResponse(200, <String, Object?>{
        'status': 'ok',
        'result': <String, Object?>{
          'entries': [
            <String, Object?>{'at': '2026-12-01T08:00:00Z', 'by': 'owner@example.com', 'type': 'lead.created', 'text': 'Noted as a lead: Zandile'},
            <String, Object?>{'at': '2026-12-02T09:30:00Z', 'by': 'clerk@example.com', 'type': 'lead.edited', 'text': 'Details corrected: phone'},
          ],
        },
      });
    }
    return _rows;
  }

  static const EngineResponse _rows = EngineResponse(200, <String, Object?>{
        'status': 'ok',
        'result': <String, Object?>{
          'leads': [<String, Object?>{'id': 11, 'name': 'Zandile', 'stage': 'new'}],
          'cases': [<String, Object?>{'id': 21, 'partyId': 3, 'partyName': 'Mokoena', 'description': 'Squeaky boards'}],
          'assets': [<String, Object?>{'id': 31, 'name': 'The Hilux', 'kind': 'vehicle', 'serviceState': 'ok'}],
        },
      });
}

const _held = EngineResponse(200, <String, Object?>{'status': 'held', 'actionId': 9, 'message': 'Held for approval.'});

Future<void> _open(WidgetTester tester, Widget form) async {
  await tester.pumpWidget(MaterialApp(home: form));
  await tester.pumpAndSettle();
}

Future<void> _menu(WidgetTester tester, Widget room, String prefix, int action) async {
  await tester.pumpWidget(const SizedBox()); // a fresh app, so a form left open by an earlier step does not cover this room
  await tester.pumpWidget(MaterialApp(home: Scaffold(body: room)));
  await tester.pumpAndSettle();
  await tester.tap(find.byKey(Key('$prefix-menu-0')));
  await tester.pumpAndSettle();
  await tester.tap(find.byKey(Key('$prefix-action-0-$action')));
  await tester.pumpAndSettle();
}

void main() {
  testWidgets('lead: needs a name, turns rand into cents, and sends exactly lead.create to be held', (tester) async {
    final api = _Api(_held);
    await _open(tester, LeadForm(api: api));
    await tester.tap(find.byKey(const Key('lead-form-send')));
    await tester.pumpAndSettle();
    expect(api.sent, isEmpty);
    expect(find.byKey(const Key('lead-form-problem')), findsOneWidget);
    await tester.enterText(find.byKey(const Key('lead-name')), 'Zandile Ngcobo');
    await tester.enterText(find.byKey(const Key('lead-estimate')), 'lots');
    await tester.tap(find.byKey(const Key('lead-form-send')));
    await tester.pumpAndSettle();
    expect(api.sent, isEmpty);
    await tester.enterText(find.byKey(const Key('lead-estimate')), '4500');
    await tester.enterText(find.byKey(const Key('lead-source')), 'Facebook');
    await tester.tap(find.byKey(const Key('lead-form-send')));
    await tester.pumpAndSettle();
    expect(api.sent.single['capability'], 'lead.create');
    expect(api.sent.single['payload'], <String, Object?>{'name': 'Zandile Ngcobo', 'source': 'Facebook', 'estimateMinor': 450000});
    expect(find.byKey(const Key('lead-form-sent')), findsOneWidget);
  });

  testWidgets('case: needs a customer and a description; only customers are offered', (tester) async {
    final api = _Api(_held);
    await _open(tester, CaseForm(api: api));
    await tester.tap(find.byKey(const Key('case-form-send')));
    await tester.pumpAndSettle();
    expect(api.sent, isEmpty);
    await tester.tap(find.byKey(const Key('case-customer')));
    await tester.pumpAndSettle();
    expect(find.text('Timber Supplies'), findsNothing);
    await tester.tap(find.text('Mokoena').last);
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('case-form-send')));
    await tester.pumpAndSettle();
    expect(api.sent, isEmpty);
    await tester.enterText(find.byKey(const Key('case-description')), 'Squeaking boards in the hall');
    await tester.tap(find.byKey(const Key('case-form-send')));
    await tester.pumpAndSettle();
    expect(api.sent.single['capability'], 'case.open');
    expect(api.sent.single['payload'], <String, Object?>{'partyId': 3, 'description': 'Squeaking boards in the hall'});
  });

  testWidgets('asset: checks days and date before sending; sends kind and whole numbers', (tester) async {
    final api = _Api(_held);
    await _open(tester, AssetForm(api: api));
    await tester.enterText(find.byKey(const Key('asset-name')), 'The Hilux');
    await tester.enterText(find.byKey(const Key('asset-every')), '0');
    await tester.tap(find.byKey(const Key('asset-form-send')));
    await tester.pumpAndSettle();
    expect(api.sent, isEmpty);
    await tester.enterText(find.byKey(const Key('asset-every')), '180');
    await tester.enterText(find.byKey(const Key('asset-since')), 'last June');
    await tester.tap(find.byKey(const Key('asset-form-send')));
    await tester.pumpAndSettle();
    expect(api.sent, isEmpty);
    await tester.enterText(find.byKey(const Key('asset-since')), '2026-06-01');
    await tester.tap(find.byKey(const Key('asset-form-send')));
    await tester.pumpAndSettle();
    expect(api.sent.single['capability'], 'asset.register');
    expect(api.sent.single['payload'], <String, Object?>{'name': 'The Hilux', 'kind': 'vehicle', 'serviceEveryDays': 180, 'since': '2026-06-01'});
  });

  testWidgets('a refusal shows the engine\'s own reason and sends nothing more', (tester) async {
    final api = _Api(const EngineResponse(422, <String, Object?>{'error': 'invalid_payload', 'message': 'a lead needs the person\'s own name'}));
    await _open(tester, LeadForm(api: api));
    await tester.enterText(find.byKey(const Key('lead-name')), 'New lead');
    await tester.tap(find.byKey(const Key('lead-form-send')));
    await tester.pumpAndSettle();
    expect(find.textContaining('own name'), findsOneWidget);
    expect(find.byKey(const Key('lead-form-sent')), findsNothing);
  });

  testWidgets('the rooms offer their add button; the inbox does not', (tester) async {
    await tester.pumpWidget(MaterialApp(home: Scaffold(body: LeadsRoom(api: _Api(_held)))));
    await tester.pumpAndSettle();
    expect(find.byKey(const Key('leads-add')), findsOneWidget);
    await tester.tap(find.byKey(const Key('leads-add')));
    await tester.pumpAndSettle();
    expect(find.byKey(const Key('lead-name')), findsOneWidget);
    await tester.pumpWidget(MaterialApp(home: Scaffold(body: InboxRoom(api: _Api(_held)))));
    await tester.pumpAndSettle();
    expect(find.byKey(const Key('inbox-add')), findsNothing);
  });


  testWidgets('lead menu: move along, won (customers only) and did not go ahead each send one held proposal about THAT lead', (tester) async {
    var api = _Api(_held);
    await _menu(tester, LeadsRoom(api: api), 'leads', 2);
    await tester.tap(find.byKey(const Key('lead-stage-send')));
    await tester.pumpAndSettle();
    expect(api.sent, isEmpty);
    await tester.tap(find.byKey(const Key('lead-stage-pick')));
    await tester.pumpAndSettle();
    await tester.tap(find.text('quoted').last);
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('lead-stage-send')));
    await tester.pumpAndSettle();
    expect(api.sent.single, <String, Object?>{'capability': 'lead.advance', 'payload': <String, Object?>{'leadId': 11, 'stage': 'quoted'}});

    api = _Api(_held);
    await _menu(tester, LeadsRoom(api: api), 'leads', 3);
    await tester.tap(find.byKey(const Key('lead-win-pick')));
    await tester.pumpAndSettle();
    expect(find.text('Sepo'), findsNothing);
    await tester.tap(find.text('Mokoena').last);
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('lead-win-send')));
    await tester.pumpAndSettle();
    expect(api.sent.single, <String, Object?>{'capability': 'lead.win', 'payload': <String, Object?>{'leadId': 11, 'partyId': 3}});

    api = _Api(_held);
    await _menu(tester, LeadsRoom(api: api), 'leads', 4);
    await tester.tap(find.byKey(const Key('lead-lose-send')));
    await tester.pumpAndSettle();
    expect(api.sent, isEmpty);
    await tester.enterText(find.byKey(const Key('lead-lose-text')), 'Went with someone cheaper');
    await tester.tap(find.byKey(const Key('lead-lose-send')));
    await tester.pumpAndSettle();
    expect(api.sent.single, <String, Object?>{'capability': 'lead.lose', 'payload': <String, Object?>{'leadId': 11, 'reason': 'Went with someone cheaper'}});
  });

  testWidgets('case menu: only installers are offered, and "take them off" sends a null assignee; resolve needs words', (tester) async {
    var api = _Api(_held);
    await _menu(tester, CasesRoom(api: api), 'cases', 2);
    await tester.tap(find.byKey(const Key('case-assign-none')));
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('case-assign-send')));
    await tester.pumpAndSettle();
    expect(api.sent.single, <String, Object?>{'capability': 'case.assign', 'payload': <String, Object?>{'caseId': 21, 'assigneeId': null}});

    api = _Api(_held);
    await _menu(tester, CasesRoom(api: api), 'cases', 2);
    await tester.tap(find.byKey(const Key('case-assign-pick')));
    await tester.pumpAndSettle();
    expect(find.text('Mokoena'), findsNothing);
    await tester.tap(find.text('Sepo').last);
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('case-assign-send')));
    await tester.pumpAndSettle();
    expect(api.sent.single['payload'], <String, Object?>{'caseId': 21, 'assigneeId': 5});

    api = _Api(_held);
    await _menu(tester, CasesRoom(api: api), 'cases', 3);
    await tester.enterText(find.byKey(const Key('case-resolve-text')), 'Re-fixed the boards');
    await tester.tap(find.byKey(const Key('case-resolve-send')));
    await tester.pumpAndSettle();
    expect(api.sent.single, <String, Object?>{'capability': 'case.resolve', 'payload': <String, Object?>{'caseId': 21, 'resolution': 'Re-fixed the boards'}});
  });

  testWidgets('vehicle menu: a service needs a real date; retire needs a reason', (tester) async {
    var api = _Api(_held);
    await _menu(tester, AssetsRoom(api: api), 'assets', 2);
    await tester.enterText(find.byKey(const Key('asset-service-on')), 'yesterday');
    await tester.tap(find.byKey(const Key('asset-service-send')));
    await tester.pumpAndSettle();
    expect(api.sent, isEmpty);
    await tester.enterText(find.byKey(const Key('asset-service-on')), '2026-12-01');
    await tester.tap(find.byKey(const Key('asset-service-send')));
    await tester.pumpAndSettle();
    expect(api.sent.single, <String, Object?>{'capability': 'asset.service', 'payload': <String, Object?>{'assetId': 31, 'on': '2026-12-01'}});

    api = _Api(_held);
    await _menu(tester, AssetsRoom(api: api), 'assets', 3);
    await tester.enterText(find.byKey(const Key('asset-retire-text')), 'Sold');
    await tester.tap(find.byKey(const Key('asset-retire-send')));
    await tester.pumpAndSettle();
    expect(api.sent.single, <String, Object?>{'capability': 'asset.retire', 'payload': <String, Object?>{'assetId': 31, 'reason': 'Sold'}});
  });

  testWidgets('correct details: only the filled boxes are sent, with the record\'s number; an empty form is not sent', (tester) async {
    var api = _Api(_held);
    await _menu(tester, LeadsRoom(api: api), 'leads', 1);
    await tester.ensureVisible(find.byKey(const Key('lead-edit-send')));
    await tester.tap(find.byKey(const Key('lead-edit-send')));
    await tester.pumpAndSettle();
    expect(api.sent, isEmpty);
    await tester.enterText(find.byKey(const Key('lead-edit-phone')), '083 111 2222');
    await tester.enterText(find.byKey(const Key('lead-edit-estimate')), '5000');
    await tester.ensureVisible(find.byKey(const Key('lead-edit-send')));
    await tester.tap(find.byKey(const Key('lead-edit-send')));
    await tester.pumpAndSettle();
    expect(api.sent.single, <String, Object?>{'capability': 'lead.edit', 'payload': <String, Object?>{'leadId': 11, 'phone': '083 111 2222', 'estimateMinor': 500000}});

    api = _Api(_held);
    await _menu(tester, CasesRoom(api: api), 'cases', 1);
    await tester.enterText(find.byKey(const Key('case-edit-site')), '12 Marine Drive');
    await tester.ensureVisible(find.byKey(const Key('case-edit-send')));
    await tester.tap(find.byKey(const Key('case-edit-send')));
    await tester.pumpAndSettle();
    expect(api.sent.single, <String, Object?>{'capability': 'case.edit', 'payload': <String, Object?>{'caseId': 21, 'siteAddress': '12 Marine Drive'}});

    api = _Api(_held);
    await _menu(tester, AssetsRoom(api: api), 'assets', 1);
    await tester.enterText(find.byKey(const Key('asset-edit-every')), '0');
    await tester.ensureVisible(find.byKey(const Key('asset-edit-send')));
    await tester.tap(find.byKey(const Key('asset-edit-send')));
    await tester.pumpAndSettle();
    expect(api.sent, isEmpty);
    await tester.enterText(find.byKey(const Key('asset-edit-every')), '90');
    await tester.enterText(find.byKey(const Key('asset-edit-identifier')), 'ND 123-456');
    await tester.ensureVisible(find.byKey(const Key('asset-edit-send')));
    await tester.tap(find.byKey(const Key('asset-edit-send')));
    await tester.pumpAndSettle();
    expect(api.sent.single, <String, Object?>{'capability': 'asset.edit', 'payload': <String, Object?>{'assetId': 31, 'identifier': 'ND 123-456', 'serviceEveryDays': 90}});
  });

  testWidgets('History shows everything recorded about that record, with who and when, from the engine\'s own words', (tester) async {
    final api = _Api(_held);
    await _menu(tester, LeadsRoom(api: api), 'leads', 0);
    expect(api.asked, contains('/engine/history?kind=lead&id=11'));
    expect(find.text('Noted as a lead: Zandile'), findsOneWidget);
    expect(find.text('Details corrected: phone'), findsOneWidget);
    expect(find.text('2026-12-02 · clerk@example.com'), findsOneWidget);
    expect(api.sent, isEmpty);
    await _menu(tester, AssetsRoom(api: api), 'assets', 0);
    expect(api.asked, contains('/engine/history?kind=asset&id=31'));
  });

  test('history: entries without words are dropped; an unreadable answer is null', () {
    final v = parseHistory(200, <String, Object?>{'status': 'ok', 'result': <String, Object?>{'entries': [<String, Object?>{'at': '2026-12-02T09:30:00Z', 'text': ''}, <String, Object?>{'at': '2026-12-03', 'by': 'a@b.example', 'text': 'Retired: sold'}]}});
    expect(v!.length, 1);
    expect(v.single.by, 'a@b.example');
    expect(parseHistory(404, <String, Object?>{}), isNull);
  });
}
