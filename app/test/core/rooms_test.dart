// The six rooms as the live app joins them (lib/live_home.dart officeRooms; docs/decisions/finding.md). Pinned: every room opens, and so does every list in it and the list with the finished ones; a customer's page lists everything of theirs; signing
// out leaves nothing open. Recorded client, no network.
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:the_office/core/office_theme.dart';
import 'package:the_office/core/ui/office_rooms.dart';
import 'package:the_office/core/ui/person_records.dart';
import 'package:the_office/core/ui/room_page.dart';
import 'package:the_office/data/finder.dart';
import 'package:the_office/engine/daily_summary.dart';
import 'package:the_office/engine/engine_api.dart';
import 'package:the_office/live_home.dart';

class _Office extends FixtureEngineApi implements FinderApi {
  _Office() : super(const <String, EngineResponse>{});
  final List<String> asked = <String>[];

  @override
  Future<EngineResponse> find({String text = '', String? kind, int? party, String? role, bool open = false, int offset = 0}) async {
    asked.add([kind ?? 'all', if (party != null) 'party $party', if (role != null) role, if (text.isNotEmpty) text].join(' '));
    return EngineResponse(200, <String, Object?>{
      'status': 'ok',
      'result': <String, Object?>{'records': const <Object?>[], 'more': false, 'openMinor': kind == 'invoices' ? 5000 : null},
    });
  }
}

void main() {
  Future<void> show(WidgetTester t, Widget page) async {
    t.view.physicalSize = const Size(1080, 2400);
    t.view.devicePixelRatio = 3;
    addTearDown(t.view.reset);
    await t.pumpWidget(MaterialApp(theme: officeTheme(), home: Builder(builder: (c) => TextButton(onPressed: () => Navigator.of(c).push(MaterialPageRoute<void>(builder: (_) => page)), child: const Text('Home')))));
    await t.tap(find.text('Home'));
    await t.pump();
    await t.pump(const Duration(seconds: 1));
  }

  Future<void> settle(WidgetTester t) async {
    await t.pump();
    await t.pump(const Duration(seconds: 1));
    expect(t.takeException(), isNull);
  }

  final ways = RoomWays(find: () {}, count: () {});
  OfficeRooms rooms(EngineApi api, {VoidCallback? out}) => officeRooms(api, summary: const NoDailySummary(), onSignOut: out ?? () {});

  final lists = <String, (RoomBuilder Function(OfficeRooms), List<String>)>{
    'People': ((r) => r.people, ['people', 'customers', 'suppliers', 'leads', 'cases']),
    'Quotes': ((r) => r.quotes, []),
    'Jobs': ((r) => r.jobs, ['jobs', 'off', 'assets']),
    'Stock': ((r) => r.stock, ['items', 'orders', 'deliveries']),
    'Inbox': ((r) => r.inbox, []),
    'What needs attention': ((r) => r.attention, ['attention', 'review']),
  };
  for (final MapEntry(key: name, value: (room, tabs)) in lists.entries) {
    testWidgets('$name: every list opens, and the finished ones can be brought in', (t) async {
      final api = _Office();
      await show(t, room(rooms(api))(api, ways));
      expect(t.takeException(), isNull);
      expect(find.text(name), findsWidgets);
      for (final tab in tabs.isEmpty ? <String?>[null] : tabs) {
        if (tab != null) {
          await t.ensureVisible(find.byKey(Key('room-$tab')));
          await settle(t);
          await t.tap(find.byKey(Key('room-$tab')));
          await settle(t);
        }
        if (find.byKey(const Key('room-all')).evaluate().isEmpty) continue;
        final before = api.asked.length;
        await t.tap(find.byKey(const Key('room-all')));
        await settle(t);
        expect(find.byType(FoundScroll), findsOneWidget, reason: '$name $tab');
        expect(api.asked.length, greaterThan(before), reason: '$name $tab');
      }
    });
  }

  testWidgets('customers and suppliers are asked for apart, and the box narrows the list', (t) async {
    final api = _Office();
    await show(t, rooms(api).people(api, ways));
    await t.ensureVisible(find.byKey(const Key('room-suppliers')));
    await t.pumpAndSettle();
    await t.tap(find.byKey(const Key('room-suppliers')));
    await settle(t);
    expect(api.asked.last, 'people supplier');
    await t.enterText(find.byKey(const Key('room-box')), 'floor');
    await t.pump(const Duration(milliseconds: 400));
    await settle(t);
    expect(api.asked.last, 'people supplier floor');
  });

  testWidgets('a customer: what was recorded with them, by kind, and what they owe; a supplier is offered other kinds', (t) async {
    final api = _Office();
    Widget person({required bool customer, required bool supplier}) => Scaffold(body: ListView(children: [PersonRecords(key: ValueKey(customer), api: api, door: (_) => const SizedBox(), partyId: 4, customer: customer, supplier: supplier)]));
    await show(t, person(customer: true, supplier: false));
    expect(api.asked, <String>['all party 4']);
    expect(find.byKey(const Key('person-bills')), findsNothing);
    await t.ensureVisible(find.byKey(const Key('person-invoices')));
    await t.pumpAndSettle();
    await t.tap(find.byKey(const Key('person-invoices')));
    await settle(t);
    expect(api.asked.last, 'invoices party 4');
    expect(find.byKey(const Key('person-total')), findsOneWidget);
    await t.pumpWidget(MaterialApp(key: UniqueKey(), home: person(customer: false, supplier: true)));
    await settle(t);
    expect(find.byKey(const Key('person-bills')), findsOneWidget);
    expect(find.byKey(const Key('person-invoices')), findsNothing);
  });

  testWidgets('Settings: every page opens, and signing out leaves nothing of the business open', (t) async {
    var out = 0;
    final api = _Office();
    await show(t, rooms(api, out: () => out++).settings(api, ways));
    for (final row in const <String>['Your business details', 'Logo and documents', 'Links you sent', 'Your team', 'Memory', 'Your words', 'What you can say', 'Add a list']) {
      await t.scrollUntilVisible(find.text(row), 80, scrollable: find.byType(Scrollable).first);
      await t.tap(find.text(row));
      await settle(t);
      expect(find.byType(RoomPage), findsOneWidget, reason: row);
      t.state<NavigatorState>(find.byType(Navigator).first).pop();
      await settle(t);
    }
    await t.scrollUntilVisible(find.text('Sign out'), 80, scrollable: find.byType(Scrollable).first);
    await t.tap(find.text('Sign out'));
    await settle(t);
    expect(out, 1);
    expect(find.text('Home'), findsOneWidget);
  });
}
