// A customer's yes on Home (lib/features/orb_loop/yes_card.dart). Pinned: it stands on Home while it waits for approval and while nothing is planned; a yes that was declined is gone; there is one card however many there are; it opens where the next step is.
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:the_office/core/office_theme.dart';
import 'package:the_office/engine/assistant_model.dart' show AttentionEntry, HeldAction;
import 'package:the_office/engine/engine_api.dart';
import 'package:the_office/features/orb_loop/loop_screen.dart';
import 'package:the_office/features/orb_loop/yes_card.dart';

import 'loop_screen_test.dart' show FakeApi;

Map<String, Object?> _item(String kind, int id, String title) => <String, Object?>{'kind': kind, 'title': title, 'detail': 'Quotation #$id.', 'amountMinor': 100, 'ref': <String, Object?>{'kind': 'document', 'id': id}};

class _Api extends FakeApi {
  _Api(this.items, {this.waiting = const <int>[]});
  List<Object?> items;
  List<int> waiting;

  @override
  Future<EngineResponse> pending() async => EngineResponse(200, <String, Object?>{
        'pending': <Object?>[for (final q in waiting) <String, Object?>{'id': 70 + q, 'type': 'engine.quotation.accept', 'payload': <String, Object?>{'quotationId': q}, 'transcript': "[from the customer's page] yes"}],
      });

  @override
  Future<EngineResponse> attention() async => EngineResponse(200, <String, Object?>{'status': 'ok', 'result': <String, Object?>{'count': items.length, 'items': items}});
}

Future<List<String>> _home(WidgetTester t, _Api api) async {
  final opened = <String>[];
  await t.pumpWidget(MaterialApp(
    theme: officeTheme(),
    home: LoopScreen(api: api, record: (kind, id) {
      opened.add('$kind $id');
      return const Scaffold(body: Text('the page'));
    }),
  ));
  await t.pump(const Duration(milliseconds: 500));
  await t.pump(const Duration(milliseconds: 500));
  return opened;
}

void main() {
  testWidgets('a yes that waits for approval stands on Home and opens the quote', (t) async {
    final opened = await _home(t, _Api(<Object?>[_item('quote_chosen', 5, 'Naidoo said yes to Ash laminate'), _item('invoice_late', 9, 'Mokoena')], waiting: <int>[5]));
    expect(t.widget<Text>(find.byKey(const Key('home-yes-title'))).data, 'Naidoo said yes to Ash laminate');
    expect(find.text('Tap to approve it.'), findsOneWidget);
    await t.tap(find.byKey(const Key('home-yes')));
    await t.pump(const Duration(milliseconds: 500));
    expect(opened, <String>['quote 5']);
  });

  testWidgets('approved with nothing planned, it stays and opens what comes next', (t) async {
    final opened = await _home(t, _Api(<Object?>[_item('quote_won', 6, 'Naidoo said yes, and nothing is planned yet')]));
    expect(t.widget<Text>(find.byKey(const Key('home-yes-title'))).data, 'Naidoo said yes');
    await t.tap(find.byKey(const Key('home-yes')));
    await t.pump(const Duration(milliseconds: 500));
    expect(opened, <String>['after_yes 6']);
  });

  testWidgets('with the deposit asked for it still stands there and says the next step', (t) async {
    final opened = await _home(t, _Api(<Object?>[_item('quote_won', 8, 'Ward: plan the job')]));
    expect(t.widget<Text>(find.byKey(const Key('home-yes-title'))).data, 'Ward: plan the job');
    expect(find.text('Tap for the next step.'), findsOneWidget);
    await t.tap(find.byKey(const Key('home-yes')));
    await t.pump(const Duration(milliseconds: 500));
    expect(opened, <String>['after_yes 8']);
  });

  testWidgets('more than one is still one card, and nothing to say is no card', (t) async {
    await _home(t, _Api(<Object?>[_item('quote_chosen', 5, 'Naidoo said yes to Ash laminate'), _item('quote_won', 6, 'Dube said yes, and nothing is planned yet')], waiting: <int>[5]));
    expect(t.widget<Text>(find.byKey(const Key('home-yes-title'))).data, '2 things need a next step');
    expect(find.text('Naidoo, Dube'), findsOneWidget);
    await t.pumpWidget(const SizedBox());
    await _home(t, _Api(<Object?>[_item('invoice_late', 9, 'Mokoena')]));
    expect(find.byKey(const Key('home-yes')), findsNothing);
  });

  testWidgets('somebody who says they paid comes first, and opens where it is confirmed', (t) async {
    final paid = <String, Object?>{..._item('payment_said', 6, 'Ward says they paid'), 'ref': <String, Object?>{'kind': 'after_yes', 'id': 6}};
    final opened = await _home(t, _Api(<Object?>[paid]));
    expect(t.widget<Text>(find.byKey(const Key('home-yes-title'))).data, 'Ward says they paid');
    expect(find.text('Look in your bank, then tap here.'), findsOneWidget);
    await t.tap(find.byKey(const Key('home-yes')));
    await t.pump(const Duration(milliseconds: 500));
    expect(opened, <String>['after_yes 6']);
  });

  test('a yes somebody declined is no longer news; one that could not be checked still is', () {
    const yes = AttentionEntry(kind: 'quote_chosen', title: 'Naidoo said yes', detail: '', refKind: 'document', refId: 5);
    expect(yesesFrom(const <AttentionEntry>[yes], const <HeldAction>[]), isEmpty);
    expect(yesesFrom(const <AttentionEntry>[yes], null), hasLength(1));
  });
}
