// Where customers pay (lib/features/settings/pay_accounts_page.dart). Pinned: the first account starts on for both kinds of invoice and off for quotes; a paper that shows an account the one before it does not is warned about; nothing is sent before "Check and approve", and then the whole list goes.
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:the_office/data/approvable.dart';
import 'package:the_office/data/pay_accounts.dart';
import 'package:the_office/engine/engine_api.dart';
import 'package:the_office/engine/engine_fixtures.dart';
import 'package:the_office/features/settings/pay_accounts_page.dart';

class _Api extends FixtureEngineApi implements PendingOne {
  _Api(this.brand) : super(engineResponsesFrom(engineFixtureJson));
  Map<String, Object?> brand;
  final List<Map<String, Object?>> proposed = <Map<String, Object?>>[];

  @override
  Future<EngineResponse> read(String path) async {
    if (path != '/engine/brand') return super.read(path);
    return EngineResponse(200, <String, Object?>{'status': 'ok', 'result': <String, Object?>{'brand': brand}});
  }

  @override
  Future<EngineResponse> propose(String capability, Map<String, Object?> payload, String transcript) async {
    proposed.add(<String, Object?>{'capability': capability, 'payload': payload});
    return const EngineResponse(200, <String, Object?>{'status': 'held', 'actionId': 7, 'message': 'Waiting for approval.'});
  }

  @override
  Future<EngineResponse> pendingOne(int actionId) async => EngineResponse(200, <String, Object?>{
        'pending': <Object?>[
          <String, Object?>{'id': actionId, 'type': 'engine.business.brand.set', 'payload': '{}', 'source_transcript': 'x', 'card': <String, Object?>{'title': 'Change your bank details', 'lines': <Object?>[<String, Object?>{'label': 'FNB', 'value': '62012345678'}]}},
        ],
      });

  @override
  Future<EngineResponse> confirm(int actionId) async {
    brand = <String, Object?>{...brand, ...(proposed.last['payload']! as Map).cast<String, Object?>()};
    return const EngineResponse(200, <String, Object?>{'status': 'confirmed', 'outcome': <String, Object?>{'eventId': 1}});
  }
}

Future<void> _open(WidgetTester t, _Api api) async {
  t.view.physicalSize = const Size(400, 1800);
  t.view.devicePixelRatio = 1;
  addTearDown(t.view.reset);
  await t.pumpWidget(MaterialApp(home: Scaffold(body: PayAccountsPage(api: api))));
  await t.pumpAndSettle();
}

Future<void> _tap(WidgetTester t, String key) async {
  await t.ensureVisible(find.byKey(Key(key)));
  await t.pumpAndSettle();
  await t.tap(find.byKey(Key(key)));
  await t.pumpAndSettle();
}

Future<void> _type(WidgetTester t, Map<String, String> boxes) async {
  for (final b in boxes.entries) {
    await t.enterText(find.byKey(Key('account-${b.key}')), b.value);
  }
}

void main() {
  testWidgets('the first account, then a second, and what a customer would trip over', (t) async {
    final api = _Api(<String, Object?>{'bankDetails': 'FNB 111'});
    await _open(t, api);
    expect(t.widget<Text>(find.byKey(const Key('pay-words'))).data, 'FNB 111', reason: 'what prints now is said');
    expect(find.byKey(const Key('pay-save')), findsNothing);
    await _tap(t, 'pay-add');
    await _type(t, <String, String>{'bank': 'FNB', 'holder': 'Sample Floors', 'number': '12'});
    await _tap(t, 'account-done');
    expect(t.widget<Text>(find.byKey(const Key('account-why'))).data, 'That does not look like an account number.');
    await _type(t, <String, String>{'number': '620 1234 5678', 'branch': '250655'});
    await _tap(t, 'account-done');
    bool on(String key) => t.widget<SwitchListTile>(find.byKey(Key(key))).value;
    expect(<bool>[on('pay-quote-0'), on('pay-deposit-0'), on('pay-final-0')], <bool>[false, true, true]);
    await _tap(t, 'pay-add');
    expect(t.widget<TextField>(find.byKey(const Key('account-holder'))).controller!.text, 'Sample Floors');
    await _type(t, <String, String>{'bank': 'Absa', 'number': '62012345678'});
    await _tap(t, 'account-done');
    expect(t.widget<Text>(find.byKey(const Key('account-why'))).data, 'That account is already there.');
    await _type(t, <String, String>{'number': '4098765432'});
    await _tap(t, 'account-done');
    expect(<bool>[on('pay-quote-1'), on('pay-deposit-1'), on('pay-final-1')], <bool>[false, false, false]);
    await _tap(t, 'pay-quote-0');
    await _tap(t, 'pay-deposit-1');
    expect(find.textContaining('A deposit invoice shows an account that the quote does not'), findsOneWidget);
    expect(api.proposed, isEmpty);
    await _tap(t, 'pay-save');
    final sent = ((api.proposed.single['payload']! as Map)['bankAccounts']! as List<Object?>).cast<Map<String, Object?>>();
    expect(sent.map((a) => <Object?>[a['bank'], a['quote'], a['deposit'], a['final']]).toList(), <Object?>[<Object?>['FNB', true, true, true], <Object?>['Absa', false, true, false]]);
    await _tap(t, 'here-approve');
    expect(find.byKey(const Key('pay-save')), findsNothing);
    expect(t.widget<Text>(find.byKey(const Key('pay-said'))).data, startsWith('Saved.'));
  });

  testWidgets('taking the last one off sends that there is none', (t) async {
    final api = _Api(<String, Object?>{'bankAccounts': <Object?>[const PayAccount(bank: 'FNB', holder: 'S', number: '62012345678').toJson()]});
    await _open(t, api);
    await _tap(t, 'pay-off-0');
    await _tap(t, 'pay-save');
    expect(api.proposed.single['payload'], <String, Object?>{'bankAccounts': null});
  });

  test('no deposit account is said, and the same one everywhere is no trouble', () {
    const a = PayAccount(bank: 'FNB', holder: 'S', number: '62012345678', quote: true);
    expect(payTrouble(const <PayAccount>[a]), isEmpty);
    expect(payTrouble(<PayAccount>[a.on(deposit: false)]), <String>['A deposit invoice will not say where to pay.']);
    expect(parsePayAccounts(500, null), isNull);
  });
}
