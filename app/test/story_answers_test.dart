// The answers behind open questions (lib/data/story_answers.dart) and the one door for what is said (lib/data/orb_asker.dart, POST /engine/ask); docs/decisions/orb-ask.md. Pinned: The Office's own sentence comes first with the figures under it, a line
// opens the record it is about, a statement can be printed, several people with one name are asked about, and an engine from before the one door still answers.
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:the_office/core/office_theme.dart';
import 'package:the_office/core/orb_answer.dart';
import 'package:the_office/core/ui/card_lines.dart';
import 'package:the_office/data/approvable.dart';
import 'package:the_office/data/held_card.dart';
import 'package:the_office/data/orb_asker.dart';
import 'package:the_office/data/orb_reply.dart';
import 'package:the_office/engine/engine_api.dart';
import 'package:the_office/features/orb_loop/answer_screen.dart';

typedef _M = Map<String, Object?>;
_M _doc(int id) => <String, Object?>{'kind': 'document', 'id': id};
_M _ok(String cap, _M result, {String? told}) => <String, Object?>{'status': 'ok', 'layer': 'quick', 'understood': <String, Object?>{'capability': cap}, 'result': result, if (told != null) 'told': <String, Object?>{'text': told}};

final _M _spend = <String, Object?>{
  'from': '2026-12-01', 'to': '2026-12-23', 'supplier': 'Builders Warehouse', 'totalMinor': 143000,
  'rows': <Object?>[<String, Object?>{'ref': <String, Object?>{'kind': 'party', 'id': 4}, 'supplierName': 'Builders Warehouse', 'totalMinor': 143000, 'records': <Object?>[<String, Object?>{'ref': _doc(9), 'what': 'bill', 'number': 3, 'on': '2026-12-02', 'totalMinor': 115000}, <String, Object?>{'ref': _doc(8), 'what': 'expense', 'number': 8, 'on': '2026-12-01', 'totalMinor': 28000}]}],
  'notes': <Object?>['Amounts include VAT.'],
};
final _M _statement = <String, Object?>{
  'ref': <String, Object?>{'kind': 'party', 'id': 2}, 'customer': 'Bon Hotel', 'from': '2026-10-01', 'to': '2026-12-23', 'openingMinor': 10000, 'closingMinor': 60000,
  'lines': <Object?>[<String, Object?>{'on': '2026-11-02', 'what': 'invoice', 'number': 12, 'ref': _doc(12), 'chargeMinor': 80000, 'paidMinor': 0, 'balanceMinor': 90000}, <String, Object?>{'on': '2026-11-20', 'what': 'payment', 'number': 5, 'ref': <String, Object?>{'kind': 'movement', 'id': 5}, 'chargeMinor': 0, 'paidMinor': 30000, 'balanceMinor': 60000}],
};

class _Door extends FixtureEngineApi implements OfficeAsker {
  _Door(this.answer) : super(const <String, EngineResponse>{});
  final EngineResponse answer;
  final List<Map<String, Object?>?> pickings = <Map<String, Object?>?>[];
  final List<List<Map<String, Object?>>?> histories = <List<Map<String, Object?>>?>[];
  int quick = 0;
  @override
  Future<EngineResponse> askOffice(String text, {List<Map<String, Object?>>? history, Map<String, Object?>? scope, String? previous, Map<String, Object?>? picking}) async {
    histories.add(history);
    pickings.add(picking);
    return picking?['id'] != null || picking?['newName'] != null ? EngineResponse(200, _ok('reports.spend', _spend)) : answer;
  }

  @override
  Future<EngineResponse> interpret(String text, {Map<String, Object?>? scope, String? previous}) async {
    quick++;
    return EngineResponse(200, _ok('reports.spend', _spend));
  }
}

void main() {
  test('the sentence is said first and the figures are under it; each line opens its record', () {
    final a = parseOrbReply(200, _ok('reports.spend', _spend, told: 'R1 430 at Builders so far this month.'))!;
    expect(a.words, 'R1 430 at Builders so far this month.');
    expect(a.notes, <String>['R1 430 at Builders so far this month.', 'Amounts include VAT.']);
    expect(a.capability, 'reports.spend');
    expect(a.views.single.rows.map((r) => r.open?.id), <int>[9, 8]);
    expect(a.views.single.rows.last.label, 'Expense #8 · 2026-12-01');
  });

  test('a statement can be printed for the days it covers', () {
    final a = parseOrbReply(200, _ok('party.statement', _statement))!;
    expect(a.print, 'report=statement&partyId=2&from=2026-10-01&to=2026-12-23');
    expect(a.views.single.rows.length, 3);
    expect(a.views.single.rows[2].value, startsWith('-'));
    final c = parseConverseReply(200, <String, Object?>{'status': 'conversed', 'reply': <String, Object?>{'text': 'Here is the statement.'}, 'reads': <Object?>[<String, Object?>{'capability': 'party.statement', 'result': _statement}], 'held': <Object?>[]})!;
    expect(c.print, a.print);
    expect(c.words, 'Here is the statement.');
  });

  _M asked({bool canBeNew = true}) => <String, Object?>{..._ok('quotation.create', <String, Object?>{'parties': <Object?>[for (final (id, name) in const <(int, String)>[(2, 'Nkosi Properties'), (8, 'Thandi Nkosi')]) <String, Object?>{'id': id, 'ref': <String, Object?>{'kind': 'party', 'id': id}, 'name': name, 'contact': <String, Object?>{'phone': id == 8 ? '082 555 0101' : null}}]}, told: 'Which one do you mean: Nkosi Properties or Thandi Nkosi, or somebody new?'), 'which': <String, Object?>{'text': 'a quote for nkosi', 'capability': 'quotation.create', 'arguments': <String, Object?>{'customer': 'nkosi'}, 'name': 'nkosi', 'canBeNew': canBeNew}};

  testWidgets('which one: a tap goes on with what was asked for, and somebody new gets a name', (t) async {
    final door = _Door(EngineResponse(200, asked())), a = (await OrbAsker.forBusiness(door).ask('a quote for nkosi', null))!;
    expect(a.words, 'Which one do you mean: Nkosi Properties or Thandi Nkosi, or somebody new?');
    final said = <String>[];
    OrbAnswer? went;
    await t.pumpWidget(MaterialApp(home: Scaffold(body: AnswerScreen(answer: a, onAgain: () {}, onDone: () {}, onPick: (s, go) async {
      said.add(s);
      went = await go();
    }))));
    expect(find.text('082 555 0101'), findsOneWidget);
    await t.tap(find.byKey(const Key('which-8')));
    await t.pump();
    expect((said.single, door.pickings.last!['id'], (door.pickings.last!['which']! as Map)['text']), ('Thandi Nkosi', 8, 'a quote for nkosi'));
    expect(went?.capability, 'reports.spend', reason: 'it went on');
    await t.tap(find.byKey(const Key('which-new')));
    await t.pump();
    expect(t.widget<TextField>(find.byKey(const Key('which-new-name'))).controller!.text, 'Nkosi');
    await t.enterText(find.byKey(const Key('which-new-name')), 'Sipho Nkosi');
    await t.tap(find.byKey(const Key('which-new-go')));
    await t.pump();
    expect((said.last, door.pickings.last!['newName']), ('Sipho Nkosi', 'Sipho Nkosi'));
  });

  test('which one: what is said next goes with the question, once', () async {
    final door = _Door(EngineResponse(200, asked(canBeNew: false))), asker = OrbAsker.forBusiness(door), a = (await asker.ask('what does nkosi owe', null))!;
    expect(a.which!.canBeNew, isFalse);
    await asker.ask('Thandi', null);
    expect((door.pickings.last!['which']! as Map)['name'], 'nkosi');
    await a.which!.go!(id: 8);
    await asker.ask('and last month?', null);
    expect(door.pickings.last, isNull, reason: 'it was answered');
  });

  test('several people with the name: it asks, and each can be opened', () {
    final a = parseOrbReply(200, _ok('receivables.query', <String, Object?>{'parties': <Object?>[for (final id in <int>[2, 8]) <String, Object?>{'ref': <String, Object?>{'kind': 'party', 'id': id}, 'name': 'Dube $id'}]}))!;
    expect(a.words, 'Which one do you mean?');
    expect(a.views.single.rows.map((r) => r.open?.id), <int>[2, 8]);
  });

  test('sales against last year, a story, a search and what is owed are drawn, and an odd answer never throws', () {
    final s = parseOrbReply(200, _ok('reports.product_sales', <String, Object?>{'words': 'vinyl', 'from': '2026-01-01', 'to': '2026-12-23', 'compared': <String, Object?>{'from': '2025-01-01', 'to': '2025-12-23'}, 'total': <String, Object?>{'netMinor': 1000}, 'totalBefore': <String, Object?>{'netMinor': 500}, 'salesChangePercent': 100, 'rows': <Object?>[<String, Object?>{'ref': <String, Object?>{'kind': 'item', 'id': 1}, 'name': 'Oak', 'netMinor': 1000, 'marginMinor': 430, 'marginPercent': 43, 'before': <String, Object?>{'netMinor': 500, 'marginPercent': null}}]}))!;
    expect(s.views.single.rows.first.value, contains('+100%'));
    expect(s.views.single.rows.last.value, contains('43% margin'));
    expect(s.views.single.rows.last.sources.length, 3);
    final t = parseOrbReply(200, _ok('party.story', <String, Object?>{'ref': <String, Object?>{'kind': 'party', 'id': 7}, 'name': 'Timber City', 'boughtFromThem': <String, Object?>{'firstOn': '2026-01-10', 'lastOn': '2026-04-10', 'count': 4}, 'writtenDown': <String, Object?>{'notes': <Object?>[<String, Object?>{'on': '2026-04-12', 'text': 'Always late'}]}, 'says': <Object?>['x']}))!;
    expect(t.views.single.rows.any((r) => r.label.contains('Always late')), isTrue);
    expect(t.views.single.rows.last.open?.id, 7);
    expect(parseOrbReply(200, _ok('records.find', <String, Object?>{'records': <Object?>[]}))!.notes.single, contains('Nothing on record'));
    expect(parseOrbReply(200, _ok('receivables.query', <String, Object?>{'party': <String, Object?>{'id': 1, 'name': 'Dube'}, 'totalMinor': 500, 'documents': <Object?>[]}))!.views.single.headline, contains('5'));
    for (final cap in const <String>['reports.spend', 'party.statement', 'reports.product_sales', 'party.story', 'records.find', 'receivables.query']) {
      expect(() => parseOrbReply(200, _ok(cap, const <String, Object?>{'rows': 'x', 'records': 3})), returnsNormally, reason: cap);
    }
  });

  test('one door: what was said goes with the next question, and an older engine still answers', () async {
    final api = _Door(EngineResponse(200, _ok('reports.spend', _spend, told: 'R1 430 so far.')));
    final asker = OrbAsker.forPage(api, 'customer', 777001);
    await asker.ask('how much at Builders?', null);
    await asker.ask('and last month?', 'reports.spend');
    expect(api.histories.first, isEmpty);
    expect(api.histories.last!.map((t) => t['text']), <String>['how much at Builders?', 'R1 430 so far.']);
    expect(api.quick, 0);
    final old = _Door(const EngineResponse(404, <String, Object?>{'error': 'not_found', 'message': 'There is no such engine route.'}));
    final a = await OrbAsker.forPage(old, 'customer', 777002).ask('how much at Builders?', null);
    expect(old.quick, 1);
    expect(a!.title, 'Spent at Builders Warehouse');
  });

  testWidgets('on the answer screen a line opens, and the statement prints', (t) async {
    t.view.physicalSize = const Size(1080, 2600);
    t.view.devicePixelRatio = 3;
    addTearDown(t.view.reset);
    final opened = <int>[], printed = <String>[];
    final a = parseOrbReply(200, _ok('party.statement', _statement, told: 'Bon Hotel owes you R600.'))!;
    await t.pumpWidget(MaterialApp(theme: officeTheme(), home: MediaQuery(data: const MediaQueryData(disableAnimations: true), child: Scaffold(body: AnswerScreen(answer: a, onAgain: () {}, onDone: () {}, onOpen: (AnswerRow r) => opened.add(r.open!.id), onPrint: printed.add)))));
    await t.pump(const Duration(seconds: 1));
    expect(find.text('Bon Hotel owes you R600.'), findsOneWidget);
    await t.tap(find.textContaining('Invoice #12'));
    await t.tap(find.byKey(const Key('answer-print')));
    expect(opened, <int>[12]);
    expect(printed.single, contains('partyId=2'));
  });

  testWidgets('what the person said about them before is on their card, above what is approved', (t) async {
    final card = parseHeldCard(<String, Object?>{'title': 'Order from a supplier', 'lines': <Object?>[<String, Object?>{'label': 'Supplier', 'value': 'Builders Warehouse'}], 'said': <Object?>['On 23 December you said: “never again”', 'Since then: 3 purchases from them.']})!;
    expect(card.said.length, 2);
    expect(parseHeldCard(<String, Object?>{'title': 'x', 'lines': <Object?>[]})!.said, isEmpty);
    await t.pumpWidget(MaterialApp(theme: officeTheme(), home: Scaffold(body: CardLines(card: card, approvable: Approvable(FixtureEngineApi(const <String, EngineResponse>{}), 1), onCard: (_) {}, onOpen: (_) {}))));
    expect(t.getTopLeft(find.byKey(const Key('said-0'))).dy, lessThan(t.getTopLeft(find.text('Builders Warehouse')).dy));
    expect(find.textContaining('3 purchases'), findsOneWidget);
  });
}
