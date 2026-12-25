// Finding (lib/core/ui/found_list.dart, features/finding, features/money; docs/decisions/finding.md). Pinned: what is typed is asked once, after a pause; every row opens its record; there is always a way to more; the Money room shows everything
// first and only what is open when asked; a kind of record without a page says so. Recorded client, no network.
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:the_office/core/ui/rooms_page.dart';
import 'package:the_office/data/finder.dart';
import 'package:the_office/engine/engine_api.dart';
import 'package:the_office/features/finding/find_page.dart';
import 'package:the_office/features/money/money_page.dart';
import 'package:the_office/features/records/record_door.dart';

class _Finder extends FixtureEngineApi implements FinderApi {
  _Finder({this.fail = false}) : super(const <String, EngineResponse>{});
  bool fail;
  final List<String> asked = <String>[];

  @override
  Future<EngineResponse> find({String text = '', String? kind, int? party, String? role, bool open = false, int offset = 0}) async {
    asked.add('$text|${kind ?? 'all'}|$open|$offset${party == null ? '' : '|party $party'}${role == null ? '' : '|$role'}');
    if (fail) return const EngineResponse(500, <String, Object?>{});
    final none = text == 'zebra';
    return EngineResponse(200, <String, Object?>{
      'status': 'ok',
      'result': <String, Object?>{
        'records': <Object?>[
          if (!none) <String, Object?>{'ref': <String, Object?>{'kind': 'document', 'id': 8 + offset}, 'title': 'Expense #${8 + offset}', 'who': 'Build It', 'date': '2026-12-23', 'amountMinor': 34500, 'status': 'Partly paid', 'openMinor': 4500},
        ],
        'more': !none && offset == 0,
        'openMinor': kind == 'invoices' || kind == 'bills' ? 120000 : null,
      },
    });
  }
}

void main() {
  void phone(WidgetTester t) {
    t.view.physicalSize = const Size(1080, 2400);
    t.view.devicePixelRatio = 3;
    addTearDown(t.view.reset);
  }

  Widget door(FoundRecord r) => Scaffold(body: Text('page of ${r.kind} ${r.id}'));

  testWidgets('typing asks once the typing pauses; a row opens its record; more is fetched', (t) async {
    phone(t);
    final api = _Finder();
    await t.pumpWidget(MaterialApp(home: FindPage(api: api, door: door)));
    await t.pumpAndSettle();
    expect(api.asked, <String>['|all|false|0']);
    await t.enterText(find.byKey(const Key('find-box')), '34');
    await t.pump(const Duration(milliseconds: 100));
    await t.enterText(find.byKey(const Key('find-box')), '345');
    await t.pump(const Duration(milliseconds: 400));
    await t.pumpAndSettle();
    expect(api.asked.last, '345|all|false|0');
    expect(api.asked.length, 2);
    expect(find.text('Expense #8'), findsOneWidget);
    expect(find.text('Build It · 23 Dec 2026'), findsOneWidget);
    await t.tap(find.byKey(const Key('found-more')));
    await t.pumpAndSettle();
    expect(api.asked.last, '345|all|false|1');
    expect(find.text('Expense #9'), findsOneWidget);
    expect(find.byKey(const Key('found-more')), findsNothing);
    await t.tap(find.byKey(const Key('found-document-8')));
    await t.pumpAndSettle();
    expect(find.text('page of document 8'), findsOneWidget);
  });

  testWidgets('one kind at a time, nothing found, and a read that failed', (t) async {
    phone(t);
    final api = _Finder();
    await t.pumpWidget(MaterialApp(home: FindPage(api: api, door: door)));
    await t.pumpAndSettle();
    await t.ensureVisible(find.byKey(const Key('find-kind-bills')));
    await t.pumpAndSettle();
    await t.tap(find.byKey(const Key('find-kind-bills')));
    await t.pumpAndSettle();
    expect(api.asked.last, '|bills|false|0');
    await t.enterText(find.byKey(const Key('find-box')), 'zebra');
    await t.pump(const Duration(milliseconds: 400));
    await t.pumpAndSettle();
    expect(find.textContaining('Nothing found for “zebra”'), findsOneWidget);
    api.fail = true;
    await t.enterText(find.byKey(const Key('find-box')), 'x');
    await t.pump(const Duration(milliseconds: 400));
    await t.pumpAndSettle();
    expect(find.byKey(const Key('found-problem')), findsOneWidget);
    api.fail = false;
    await t.tap(find.byKey(const Key('found-retry')));
    await t.pumpAndSettle();
    expect(find.byKey(const Key('found-problem')), findsNothing);
  });

  testWidgets('the Money room shows everything first, and only what is open when asked', (t) async {
    phone(t);
    final api = _Finder();
    var finding = 0;
    await t.pumpWidget(MaterialApp(home: MoneyPage(api: api, door: door, onFind: () => finding++)));
    await t.pumpAndSettle();
    expect(api.asked, <String>['|invoices|false|0']);
    expect(find.textContaining('Owed to you: R1'), findsOneWidget);
    await t.tap(find.byKey(const Key('money-bills')));
    await t.pumpAndSettle();
    expect(api.asked.last, '|bills|false|0');
    await t.tap(find.byKey(const Key('money-open')));
    await t.pumpAndSettle();
    expect(api.asked.last, '|bills|true|0');
    await t.tap(find.byKey(const Key('money-expenses')));
    await t.pumpAndSettle();
    expect(api.asked.last, '|expenses|false|0');
    expect(find.byKey(const Key('money-open')), findsNothing);
    await t.tap(find.textContaining('Find something else'));
    expect(finding, 1);
  });

  testWidgets('every kind the engine gives has a page, and Everything has the box', (t) async {
    final api = _Finder();
    for (final kind in const <String>['document', 'party', 'movement', 'job', 'item', 'lead', 'case', 'asset', 'message', 'paper']) {
      final page = foundDoorFor(api)(FoundRecord(kind: kind, id: 1, title: 'x'));
      expect(page, isNot(isA<Scaffold>()), reason: kind);
    }
    expect(foundDoorFor(api)(const FoundRecord(kind: 'spaceship', id: 1, title: 'x')), isA<Scaffold>());
    var opened = 0;
    await t.pumpWidget(MaterialApp(home: RoomsPage(rooms: const <RoomEntry>[], onFind: () => opened++)));
    await t.tap(find.byKey(const Key('rooms-find')));
    expect(opened, 1);
  });
}
