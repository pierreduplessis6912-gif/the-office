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
          ],
        },
      });

  @override
  Future<EngineResponse> read(String path) async => const EngineResponse(200, <String, Object?>{'status': 'ok', 'result': <String, Object?>{'leads': [], 'cases': [], 'assets': []}});
}

const _held = EngineResponse(200, <String, Object?>{'status': 'held', 'actionId': 9, 'message': 'Held for approval.'});

Future<void> _open(WidgetTester tester, Widget form) async {
  await tester.pumpWidget(MaterialApp(home: form));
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
}
