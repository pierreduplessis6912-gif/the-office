// The orb goes everywhere (docs/decisions/orb-everywhere.md). Pinned, on the app as live_main.dart joins it: a page nobody tagged has the orb and asks about the business; Home, a dialog and a decision have none; every room, and every list in it, has it and says
// which room it is; a tap listens, the words heard are asked with the page they were said on, a second tap ends the listening, and what is heard after the page was left is dropped; the panel stays while the orb's own box is typed in, and steps aside for the
// page's; a line of an answer opens its record.
import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:the_office/data/stock_line.dart' show StockLineApi;
import 'package:the_office/core/office_theme.dart';
import 'package:the_office/core/orb_answer.dart';
import 'package:the_office/core/page_scope.dart';
import 'package:the_office/core/ui/office_rooms.dart';
import 'package:the_office/data/finder.dart';
import 'package:the_office/data/speech_input.dart';
import 'package:the_office/engine/daily_summary.dart';
import 'package:the_office/engine/engine_api.dart';
import 'package:the_office/data/orb_reply.dart';
import 'package:the_office/features/finding/find_page.dart';
import 'package:the_office/features/money/aged_page.dart';
import 'package:the_office/features/orb/office_bar.dart';
import 'package:the_office/features/orb/orb_overlay.dart';
import 'package:the_office/features/records/record_door.dart';
import 'package:the_office/live_home.dart';

class _Mic implements SpeechInput {
  Completer<String?>? _now;
  int stopped = 0;
  void hear(String? words) => _now!.complete(words);

  @override
  Future<String?> listen() => (_now = Completer<String?>()).future;

  @override
  Future<void> stop() async {
    stopped += 1;
    if (!(_now?.isCompleted ?? true)) _now!.complete('so far');
  }
}

class _Office extends FixtureEngineApi implements FinderApi, StockLineApi {
  @override
  Future<EngineResponse> stockOrderPlan(Map<String, Object?> ask) async => const EngineResponse(404, null);

  _Office() : super(const <String, EngineResponse>{});

  @override
  Future<EngineResponse> read(String path) async => switch (path) {
        '/engine/reports/aged-receivables' => const EngineResponse(200, <String, Object?>{'status': 'ok', 'result': <String, Object?>{'totalMinor': 2357500, 'buckets': <String, Object?>{'notDue': 920000, 'd31to60': 1437500}, 'rows': <Object?>[
              <String, Object?>{'partyId': 7, 'partyName': 'Nkosi Properties', 'totalMinor': 1437500, 'items': <Object?>[<String, Object?>{'ref': <String, Object?>{'kind': 'document', 'id': 6}, 'number': 6, 'dueOn': '2026-11-02', 'daysLate': 52, 'outstandingMinor': 1437500}]},
              <String, Object?>{'partyId': 2, 'partyName': 'Dube Interiors', 'totalMinor': 920000, 'items': <Object?>[<String, Object?>{'ref': <String, Object?>{'kind': 'document', 'id': 4}, 'number': 4, 'dueOn': '2027-01-02', 'daysLate': 0, 'outstandingMinor': 920000}]},
            ]}}),
        '/engine/reports/aged-payables' => const EngineResponse(200, <String, Object?>{'status': 'ok', 'result': <String, Object?>{'totalMinor': 0, 'buckets': <String, Object?>{}, 'rows': <Object?>[]}}),
        _ => await super.read(path),
      };

  @override
  Future<EngineResponse> find({String text = '', String? kind, int? party, String? role, bool open = false, int offset = 0}) async =>
      const EngineResponse(200, <String, Object?>{'status': 'ok', 'result': <String, Object?>{'records': <Object?>[], 'more': false, 'openMinor': null}});
}

Future<void> go0(WidgetTester t, PageScopeRegistry pages) async {
  unawaited(pages.navigator!.push(MaterialPageRoute<void>(builder: (_) => const Scaffold(body: Text('a page')))));
  await t.pump();
  await t.pump(const Duration(seconds: 1));
  await t.pump();
}

void main() {
  final orb = find.byKey(const Key('orb-button'));
  late PageScopeRegistry pages;
  late _Mic mic;
  late List<(String, Map<String, Object?>?)> asked;
  late List<int> opened;

  Future<void> start(WidgetTester t, {bool ears = true, bool bar = false}) async {
    t.view.physicalSize = const Size(1080, 2400);
    t.view.devicePixelRatio = 3;
    addTearDown(t.view.reset);
    pages = PageScopeRegistry();
    mic = _Mic();
    asked = <(String, Map<String, Object?>?)>[];
    opened = <int>[];
    pages.house = OrbHouse(
      ask: (page) => (s, _) async {
        asked.add((s, page.scope));
        return const OrbAnswer('Answer', <AnswerView>[AnswerView('All', 'R9 200', <AnswerRow>[AnswerRow('Invoice #4', 'R9 200', open: (kind: 'document', id: 4))])], <String>[], words: 'Dube owes R9 200.');
      },
      speech: ears ? mic : null,
      open: (_, row) => opened.add(row.open!.id),
    );
    await t.pumpWidget(MaterialApp(theme: officeTheme(), navigatorObservers: <NavigatorObserver>[OrbRoutes(pages)], builder: (_, child) => OrbOverlay(pages: pages, child: child!), home: const Scaffold(body: Text('Home'))));
    if (bar) pages.bar = BarWays(today: () {}, rooms: () {}, speak: () {}, type: () {}, resting: () => true);
    await t.pump();
  }

  Future<void> settle(WidgetTester t) async {
    await t.pump();
    await t.pump(const Duration(seconds: 1));
    await t.pump();
  }

  Future<void> go(WidgetTester t, Widget page) async {
    unawaited(pages.navigator!.push(MaterialPageRoute<void>(builder: (_) => page)));
    await settle(t);
  }

  testWidgets('a page that says nothing about itself still has the orb; Home and a dialog do not', (t) async {
    await start(t);
    expect(orb, findsNothing);
    await go(t, const Scaffold(body: Text('a form')));
    expect(orb, findsOneWidget);
    unawaited(showDialog<void>(context: pages.navigator!.context, builder: (_) => const AlertDialog(title: Text('Sure?'))));
    await settle(t);
    expect(orb, findsNothing);
    pages.navigator!.pop();
    await settle(t);
    expect(orb, findsOneWidget);
    await go(t, const PageTag(kind: 'approval', label: 'Pay', quiet: true, child: Scaffold(body: Text('decide'))));
    expect(orb, findsNothing);
    pages.navigator!.popUntil((r) => r.isFirst);
    await settle(t);
    expect(orb, findsNothing);
  });

  testWidgets('every room has the orb, and it knows which one it is in', (t) async {
    final api = _Office();
    final rooms = officeRooms(api, summary: const NoDailySummary(), onSignOut: () {});
    final ways = RoomWays(find: () {}, count: () {});
    final all = <(RoomBuilder, List<String>, String)>[
      (rooms.people, <String>['people', 'customers', 'suppliers', 'leads', 'cases'], 'people'),
      (rooms.quotes, const <String>[], 'quotes'),
      (rooms.jobs, <String>['jobs', 'off', 'assets'], 'jobs'),
      (rooms.money, const <String>[], 'invoices'),
      (rooms.stock, <String>['stock_now', 'items', 'orders', 'deliveries'], 'stock_now'),
      (rooms.inbox, const <String>[], 'inbox'),
      (rooms.attention, <String>['attention', 'review'], 'attention'),
      (rooms.settings, const <String>[], 'settings'),
    ];
    await start(t);
    for (final (room, tabs, first) in all) {
      await go(t, room(api, ways));
      expect(orb, findsOneWidget, reason: first);
      expect(pages.current!.scope!['key'], first);
      for (final tab in tabs) {
        await t.ensureVisible(find.byKey(Key('room-$tab')));
        await settle(t);
        await t.tap(find.byKey(Key('room-$tab')));
        await settle(t);
        expect(pages.current!.scope!['key'], tab);
        expect(orb, findsOneWidget, reason: tab);
      }
      pages.navigator!.pop();
      await settle(t);
      expect(orb, findsNothing, reason: 'back at Home from $first');
    }
    await go(t, rooms.money(api, ways));
    for (final kind in const <String>['bills', 'expenses', 'payments', 'credits']) {
      await t.ensureVisible(find.byKey(Key('money-$kind')));
      await settle(t);
      await t.tap(find.byKey(Key('money-$kind')));
      await settle(t);
      expect(pages.current!.scope, <String, Object?>{'kind': 'room', 'key': kind});
    }
    await go(t, FindPage(api: api, door: (_) => const SizedBox()));
    await t.enterText(find.byKey(const Key('find-box')), 'dube');
    await settle(t);
    expect(pages.current!.scope, <String, Object?>{'kind': 'room', 'key': 'find', 'text': 'dube'});
  });

  testWidgets('tap and talk: what is heard is asked with the page it was said on, and a line opens its record', (t) async {
    await start(t);
    await go(t, PageTag.room('bills', label: 'Money: Bills', open: true, child: const Scaffold(body: Text('bills'))));
    await t.tap(orb);
    await t.pump();
    expect(find.byKey(const Key('orb-listening')), findsOneWidget);
    expect(find.text('Asking about Money: Bills'), findsOneWidget);
    mic.hear('who is the biggest here');
    await settle(t);
    expect(asked.single.$1, 'who is the biggest here');
    expect(asked.single.$2, <String, Object?>{'kind': 'room', 'key': 'bills', 'open': true});
    expect(find.text('Dube owes R9 200.'), findsOneWidget);
    expect(find.byKey(const Key('orb-listening')), findsNothing);
    await t.tap(find.byKey(const Key('orb-open-All/0')));
    await settle(t);
    expect(opened, <int>[4]);
    expect(find.byKey(const Key('orb-panel')), findsNothing, reason: 'the panel makes way for the record');
    await t.tap(orb);
    await t.pump();
    await t.tap(orb);
    await settle(t);
    expect(mic.stopped, 1);
    expect(asked.last.$1, 'so far', reason: 'the second tap ends the listening');
    await t.tap(orb);
    await t.pump();
    mic.hear(null);
    await settle(t);
    expect(find.byKey(const Key('orb-unheard')), findsOneWidget);
  });

  testWidgets('"send him a reminder": the message is on a card, can be changed there, and is sent only by a tap', (t) async {
    await start(t, ears: false);
    final sent = <(String, bool)>[];
    final house = pages.house!;
    pages.house = OrbHouse(
      ask: (page) => (s, _) async => parseConverseReply(200, const <String, Object?>{
            'status': 'conversed', 'reply': <String, Object?>{'text': 'The reminder to Nkosi is ready to check and send.'}, 'held': <Object?>[],
            'reads': <Object?>[<String, Object?>{'capability': 'payment.reminder', 'result': <String, Object?>{'measure': 'payment_reminder', 'name': 'Nkosi Properties', 'phone': '083 123 4567', 'totalMinor': 1437500, 'record': 'document/6', 'message': 'Hi Nkosi Properties', 'invoices': <Object?>[]}}],
          }),
      open: house.open,
      send: (letter, message, by) async { sent.add((message, by == SendBy.copy)); return 'WhatsApp is open.'; },
    );
    await go(t, const Scaffold(body: Text('invoice')));
    await t.tap(orb);
    await t.pump();
    await t.enterText(find.byKey(const Key('orb-typed')), 'send him a reminder');
    await t.testTextInput.receiveAction(TextInputAction.send);
    await settle(t);
    expect(find.byKey(const Key('letter-card')), findsOneWidget);
    expect(find.text('Nothing is sent until you send it.'), findsOneWidget);
    expect(find.textContaining('approval'), findsNothing);
    expect(sent, isEmpty);
    await t.showKeyboard(find.byKey(const Key('letter-text')));
    t.view.viewInsets = const FakeViewPadding(bottom: 900);
    await settle(t);
    expect(find.byKey(const Key('letter-card')), findsOneWidget, reason: 'the card stays while it is typed in');
    await t.enterText(find.byKey(const Key('letter-text')), 'Hi Thandi');
    FocusManager.instance.primaryFocus?.unfocus();
    await settle(t);
    t.view.viewInsets = FakeViewPadding.zero;
    await settle(t);
    await t.ensureVisible(find.byKey(const Key('letter-send')));
    await t.pump();
    await t.tap(find.byKey(const Key('letter-send')));
    await settle(t);
    expect(sent, <(String, bool)>[('Hi Thandi', false)], reason: 'what was changed is what goes, also after the keyboard went down');
    expect(find.text('WhatsApp is open.'), findsOneWidget);
  });

  testWidgets('"open the debtors page": it is opened, and the panel makes way', (t) async {
    await start(t);
    final api = _Office(), found = foundDoorFor(api);
    final go = pageDoor(api, officeRooms(api, summary: const NoDailySummary(), onSignOut: () {}), found);
    var room = 'debtors';
    pages.house = OrbHouse(
      speech: mic,
      go: go,
      ask: (page) => (s, _) async {
        asked.add((s, page.scope));
        return parseOrbReply(200, <String, Object?>{'status': 'ok', 'understood': const <String, Object?>{'capability': 'page.open'}, 'result': <String, Object?>{'measure': 'open_page', 'title': 'Who owes you', 'room': room}});
      },
    );
    await go0(t, pages);
    await t.tap(orb);
    await t.pump();
    // he typed it and tapped the orb instead of the arrow: the words are sent, not listened over
    await t.enterText(find.byKey(const Key('orb-typed')), 'can we open the full debtors page');
    await t.pump();
    await t.tap(orb);
    await settle(t);
    expect(asked.single.$1, 'can we open the full debtors page');
    expect(find.byType(AgedPage), findsOneWidget);
    expect(find.byKey(const Key('orb-panel')), findsNothing);
    expect(pages.current!.scope!['key'], 'debtors');
    expect(find.text('R14,375.00'), findsWidgets);
    expect(find.text('52 days late'), findsOneWidget);
    await t.tap(find.byKey(const Key('aged-7')));
    await t.pump();
    expect(find.byKey(const Key('aged-doc-6')), findsOneWidget);
    await t.tap(find.byKey(const Key('aged-late')));
    await t.pump();
    expect(find.text('Dube Interiors'), findsNothing, reason: 'not late yet');
    await t.tap(find.byKey(const Key('room-creditors')));
    await settle(t);
    expect(find.text('You owe nobody.'), findsOneWidget);
    // each of these opens a page that knows where it is
    for (final (key, at) in const <(String, String)>[('customers', 'customers'), ('payments', 'payments'), ('orders', 'orders'), ('assets', 'assets'), ('the_bank', 'the_bank'), ('find', 'find'), ('settings', 'settings')]) {
      unawaited(pages.navigator!.push(MaterialPageRoute<void>(builder: (_) => go(OrbGo.room(key, key))!)));
      await settle(t);
      expect(pages.current!.scope!['key'], at);
    }
    expect(go(const OrbGo.room('no_such_page', 'x')), isNull);
  });

  test('what was put on the list is never said to be unrecorded', () {
    final a = parseConverseReply(200, const <String, Object?>{'status': 'conversed', 'reply': <String, Object?>{'text': 'That is on your list.'}, 'held': <Object?>[], 'reads': <Object?>[<String, Object?>{'capability': 'reminder.add', 'result': <String, Object?>{'measure': 'reminders_added', 'reminders': <Object?>[<String, Object?>{'id': 1, 'text': 'order trims'}]}}]})!;
    expect(a.footer, isNot(contains('Nothing has been recorded')));
    expect(a.footer, contains('To do list'));
  });

  testWidgets('leaving the page while it listens ends it, and nothing is asked', (t) async {
    await start(t);
    await go(t, const Scaffold(body: Text('a page')));
    await t.tap(orb);
    await t.pump();
    pages.navigator!.pop();
    await settle(t);
    expect(mic.stopped, 1);
    expect(asked, isEmpty);
    await go(t, const Scaffold(body: Text('another')));
    expect(find.byKey(const Key('orb-panel')), findsNothing);
  });

  testWidgets('with the bar there, the keyboard comes up for the orb and stays: the same box, still typed in', (t) async {
    await start(t, bar: true);
    await go(t, const Scaffold(body: Text('a page')));
    expect(find.byType(OfficeBar), findsOneWidget);
    for (final type in <bool>[true, false]) {
      await t.tap(type ? find.byKey(const Key('bar-type')) : orb);
      await settle(t);
      if (!type) mic.hear('');
      await settle(t);
      final box = find.byKey(const Key('orb-typed'));
      await t.showKeyboard(box);
      final was = t.state(box);
      t.view.viewInsets = const FakeViewPadding(bottom: 900);
      await settle(t);
      expect(find.byType(OfficeBar), findsNothing, reason: 'the bar makes room for the keyboard');
      expect(identical(t.state(box), was), isTrue, reason: 'the box is the same one, so the keyboard has something to type in');
      expect(t.testTextInput.isVisible, isTrue);
      expect(t.widget<TextField>(box).focusNode!.hasFocus, isTrue);
      t.view.viewInsets = FakeViewPadding.zero;
      await settle(t);
      expect(identical(t.state(box), was), isTrue);
      await t.tap(find.byKey(const Key('orb-close')));
      await settle(t);
    }
  });

  testWidgets('with the keyboard up the orb steps aside for the page, and stays for its own box', (t) async {
    await start(t, ears: false);
    await go(t, const Scaffold(body: TextField(key: Key('of-the-page'))));
    await t.showKeyboard(find.byKey(const Key('of-the-page')));
    t.view.viewInsets = const FakeViewPadding(bottom: 900);
    await settle(t);
    expect(orb, findsNothing);
    t.view.viewInsets = FakeViewPadding.zero;
    await settle(t);
    await t.tap(orb);
    await t.pump();
    await t.showKeyboard(find.byKey(const Key('orb-typed')));
    t.view.viewInsets = const FakeViewPadding(bottom: 900);
    await settle(t);
    expect(find.byKey(const Key('orb-panel')), findsOneWidget, reason: 'its own box is being typed in');
    expect(t.getBottomLeft(orb).dy, lessThan(500.0));
    await t.enterText(find.byKey(const Key('orb-typed')), 'what does dube owe');
    await t.testTextInput.receiveAction(TextInputAction.send);
    await settle(t);
    expect(asked.single, ('what does dube owe', null));
  });
}
