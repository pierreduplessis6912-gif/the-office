// News to a closed app (lib/data/push_news.dart, features/settings/news_rows.dart, and what Home does with it). Pinned: without keys nothing is seen or asked; the phone gives its address at each start unless it was
// switched off here; permission is asked once ever, after a quote was sent; a tapped notification opens its quote, also the one that started the app; one that comes while the app is open is said on the page. The Android
// side is not here: only a phone can prove it.
import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:the_office/core/office_theme.dart';
import 'package:the_office/data/push_news.dart';
import 'package:the_office/engine/engine_api.dart';
import 'package:the_office/features/orb_loop/loop_screen.dart';
import 'package:the_office/features/settings/news_rows.dart';

import 'features/orb_loop/loop_screen_test.dart' show FakeApi;

class _Engine implements PushApi {
  _Engine({this.available = true, this.offline = false});
  bool available, offline;
  final List<String> told = <String>[];
  @override
  Future<EngineResponse> read(String path) async {
    if (offline) throw TimeoutException('no signal');
    return EngineResponse(200, <String, Object?>{'available': available, 'on': false, 'config': available ? <String, Object?>{'apiKey': 'a', 'appId': 'b', 'senderId': '1', 'projectId': 'p'} : null});
  }

  @override
  Future<EngineResponse> tellEngine(String path, Map<String, Object?> body) async {
    told.add(body['token'] == null ? path : '$path ${body['token']}');
    return const EngineResponse(200, <String, Object?>{'status': 'ok'});
  }
}

class _Phone implements PushPhone {
  _Phone({this.may = false, this.says = true, this.first});
  bool may, says;
  final News? first;
  int asked = 0, begun = 0;
  final Map<String, String> notes = <String, String>{};
  final StreamController<News> came = StreamController<News>.broadcast(), taps = StreamController<News>.broadcast();
  final StreamController<String> moved = StreamController<String>.broadcast();
  @override
  bool get supported => true;
  @override
  Future<bool> begin(PushKeys keys) async => ++begun > 0;
  @override
  Future<String?> address() async => 'phone-1';
  @override
  Stream<String> get newAddress => moved.stream;
  @override
  Future<bool> allowed() async => may;
  @override
  Future<bool> ask() async {
    asked++;
    return may = says;
  }

  @override
  Stream<News> get arrived => came.stream;
  @override
  Stream<News> get opened => taps.stream;
  @override
  Future<News?> openedWith() async => first;
  @override
  Future<String?> note(String key) async => notes[key];
  @override
  Future<void> keep(String key, String? value) async => value == null ? notes.remove(key) : notes[key] = value;
}

const News _yes = News(title: 'Naidoo said yes to Ash laminate', open: 'quote', id: 5);

Future<List<String>> _home(WidgetTester t, PushNews news) async {
  final opened = <String>[];
  await t.pumpWidget(MaterialApp(
    theme: officeTheme(),
    home: LoopScreen(api: FakeApi(), news: news, record: (kind, id) {
      if (kind != 'quote') return null;
      opened.add('$kind $id');
      return const Scaffold(body: Text('the quote'));
    }),
  ));
  await t.pump(const Duration(milliseconds: 500));
  await t.pump(const Duration(milliseconds: 500));
  return opened;
}

Future<void> _rows(WidgetTester t, PushNews news) => t.pumpWidget(MaterialApp(home: Scaffold(body: ListView(children: <Widget>[NewsRows(news: news)]))));

void main() {
  test('without keys, without a connection or without a phone nothing happens', () async {
    for (final e in <_Engine>[_Engine(available: false), _Engine(offline: true)]) {
      final p = _Phone(), n = PushNews(p);
      await n.start(e);
      await n.sentAQuote(left: false);
      expect((n.available, n.on, p.begun, p.asked, e.told.length), (false, false, 0, 0, 0));
    }
    final e = _Engine(), n = PushNews(const NoPushPhone());
    await n.start(e);
    expect((n.available, e.told.length), (false, 0));
  });

  test('the phone gives its address at every start and when it changes; permission is not asked for at a start', () async {
    final e = _Engine(), p = _Phone(), n = PushNews(p);
    await n.start(e);
    await n.start(e);
    p.moved.add('phone-1');
    await pumpEventQueue();
    expect(e.told, <String>['/auth/push phone-1', '/auth/push phone-1', '/auth/push phone-1']);
    expect((n.available, n.on, p.begun, p.asked), (true, false, 1, 0));
  });

  test('after a quote was sent it is asked once ever: at once after a copy, on coming back after WhatsApp', () async {
    final p = _Phone(says: false), n = PushNews(p);
    await n.start(_Engine());
    await n.back();
    expect(p.asked, 0);
    await n.sentAQuote(left: true);
    expect(p.asked, 0);
    await n.back();
    expect((p.asked, n.on), (1, false));
    await n.sentAQuote(left: false);
    expect(p.asked, 1);
    final q = _Phone(), m = PushNews(q);
    await m.start(_Engine());
    await m.sentAQuote(left: false);
    expect((q.asked, m.on), (1, true));
  });

  test('off stays off at the next start; signing out tells the engine and forgets the choice', () async {
    final e = _Engine(), p = _Phone(may: true), n = PushNews(p);
    await n.start(e);
    expect(n.on, true);
    await n.turn(false);
    await n.start(e);
    await n.sentAQuote(left: false);
    expect((n.on, p.asked), (false, 0));
    expect(e.told, <String>['/auth/push phone-1', '/auth/push/off']);
    expect(await n.turn(true), true);
    await n.leave();
    expect((n.available, e.told.last, p.notes.isEmpty), (false, '/auth/push/off', true));
  });

  testWidgets('Settings: a switch and a test, and nothing where it is not set up', (t) async {
    final n = PushNews(_Phone(says: false));
    await _rows(t, n);
    expect(find.byKey(const Key('settings-news')), findsNothing);
    await n.start(_Engine());
    await t.pump();
    expect(find.text('Test it with the app closed'), findsNothing);
    await t.tap(find.byKey(const Key('settings-news')));
    await t.pump();
    await t.pump();
    expect(find.textContaining('Allow notifications for The Office in the phone settings'), findsOneWidget);
    final e = _Engine(), m = PushNews(_Phone(may: true));
    await m.start(e);
    await t.pumpWidget(const SizedBox());
    await _rows(t, m);
    await t.tap(find.text('Test it with the app closed'));
    await t.pump();
    await t.pump();
    expect(e.told.last, '/auth/push/test');
    expect(find.text('Close the app now. The test comes in about ten seconds.'), findsOneWidget);
  });

  testWidgets('a tapped notification opens its quote; the test opens nothing', (t) async {
    final p = _Phone(may: true), n = PushNews(p);
    await n.start(_Engine());
    final opened = await _home(t, n);
    p.taps.add(const News(title: 'This is a test', open: 'test', id: 0));
    await t.pump();
    expect(opened, isEmpty);
    p.taps.add(_yes);
    await t.pump();
    await t.pump(const Duration(milliseconds: 500));
    await t.pump(const Duration(milliseconds: 500));
    expect(opened, <String>['quote 5']);
    expect(find.text('the quote'), findsOneWidget);
  });

  testWidgets('the notification that started the app opens its quote, before or after Home is there, and once', (t) async {
    final n = PushNews(_Phone(may: true, first: _yes));
    await n.start(_Engine());
    expect(await _home(t, n), <String>['quote 5']);
    await t.pumpWidget(const SizedBox());
    expect(await _home(t, n), isEmpty);
    await t.pumpWidget(const SizedBox());
    final late = PushNews(_Phone(may: true, first: _yes)), opened = await _home(t, late);
    expect(opened, isEmpty);
    await late.start(_Engine());
    await t.pump(const Duration(milliseconds: 500));
    await t.pump(const Duration(milliseconds: 500));
    expect(opened, <String>['quote 5']);
  });

  testWidgets('one that comes while the app is open is said on the page, with a way to it', (t) async {
    final p = _Phone(may: true), n = PushNews(p);
    await n.start(_Engine());
    final opened = await _home(t, n);
    p.came.add(_yes);
    await t.pump();
    await t.pump(const Duration(milliseconds: 750));
    await t.pump(const Duration(milliseconds: 750));
    expect(find.text('Naidoo said yes to Ash laminate'), findsOneWidget);
    await t.tap(find.text('Open'));
    await t.pump();
    await t.pump(const Duration(milliseconds: 500));
    expect(opened, <String>['quote 5']);
  });

  test('what cannot be read is not news', () {
    expect(News.of('x', <String, Object?>{'open': 'quote', 'id': 'five'}), isNull);
    expect(News.of('x', <String, Object?>{'id': '5'}), isNull);
    expect(News.of(null, <String, Object?>{'open': 'quote', 'id': '5'})?.id, 5);
  });
}
