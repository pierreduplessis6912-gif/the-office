// PICTURES OF EVERY MAIN SCREEN (docs/decisions/screens.md): the real app, against the real engine on this machine (tools/screens/office.js), on a small phone, a large phone, and a small phone with large letters. Every picture is looked
// at before a staging run; anything that does not fit is also written down (report.json). Not in test/, so the ordinary test run leaves it alone. Run: tools/screens/office.js first, then flutter test test_screens.
import 'dart:convert';
import 'dart:io';
import 'dart:ui' as ui;

import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:the_office/data/held_card.dart';
import 'package:the_office/data/approvable.dart';
import 'package:the_office/core/ui/approval_here.dart';
import 'package:the_office/core/office_theme.dart';
import 'package:the_office/core/orb_answer.dart';
import 'package:the_office/core/page_scope.dart';
import 'package:the_office/core/ui/drill_sheet.dart' show DrillAction;
import 'package:the_office/core/ui/lesson_offer.dart';
import 'package:the_office/core/ui/trouble.dart';
import 'package:the_office/data/phone_alerts.dart';
import 'package:the_office/core/ui/day_field.dart';
import 'package:the_office/core/ui/same_sort_page.dart';
import 'package:the_office/data/phone_calendar.dart';
import 'package:the_office/data/speech_input.dart';
import 'package:the_office/data/glossary.dart';
import 'package:the_office/engine/daily_summary.dart';
import 'package:the_office/engine/engine_api.dart' show EngineResponse, FixtureEngineApi;
import 'package:the_office/engine/http_engine_api.dart';
import 'package:the_office/data/insight.dart';
import 'package:the_office/data/place.dart';
import 'package:the_office/engine/assistant_model.dart';
import 'package:the_office/engine/job_page.dart';
import 'package:the_office/features/insight/insight_page.dart';
import 'package:the_office/features/orb/orb_overlay.dart';
import 'package:the_office/features/orb_loop/thinking_view.dart';
import 'package:the_office/features/stock/work_done.dart';
import 'package:the_office/features/stock/price_list_page.dart' show pickListFile;
import 'package:the_office/core/ui/photo_kinds.dart';
import 'package:the_office/data/snag.dart';
import 'package:the_office/features/faults/fault_page.dart';
import 'package:the_office/features/faults/faults_page.dart';
import 'package:the_office/features/stock/job_story.dart';
import 'package:the_office/features/stock/snag_card.dart';
import 'package:the_office/core/ui/rating_link.dart';
import 'package:the_office/core/ui/room_page.dart';
import 'package:the_office/core/ui/job_photos.dart';
import 'package:the_office/core/ui/where.dart';
import 'package:the_office/features/orb_loop/answer_screen.dart';
import 'package:the_office/data/job_photos.dart';
import 'package:the_office/data/where_choice.dart';
import 'package:the_office/data/stock_line.dart';
import 'package:the_office/features/stock/back_page.dart';
import 'package:the_office/features/stock/now_page.dart';
import 'package:the_office/features/stock/order_page.dart';
import 'package:the_office/features/stock/short_page.dart';
import 'package:the_office/features/stock/stage_page.dart';
import 'package:the_office/live_home.dart';

import '../test/stock_line_data.dart';

final Map<String, Object?> office = jsonDecode(File(Platform.environment['SCREENS_OFFICE'] ?? '/tmp/screens-office.json').readAsStringSync()) as Map<String, Object?>;
final Map<String, Object?> ids = office['ids']! as Map<String, Object?>;
final Directory out = Directory(Platform.environment['SCREENS_DIR'] ?? '/tmp/screens')..createSync(recursive: true);
final List<Map<String, Object?>> report = <Map<String, Object?>>[], nearly = <Map<String, Object?>>[];

/// Asks the engine at once, so that a picture never waits for the clock of a test.
class _Now extends http.BaseClient {
  static int _n = 0;
  @override
  Future<http.StreamedResponse> send(http.BaseRequest q) async {
    final body = await q.finalize().toBytes(), at = '${out.path}/.${_n++}';
    File('$at.q').writeAsBytesSync(body);
    final r = Process.runSync('curl', <String>['-s', '-m', '20', '-X', q.method, '-o', '$at.r', '-w', '%{http_code} %{content_type}', for (final h in q.headers.entries) ...['-H', '${h.key}: ${h.value}'], if (body.isNotEmpty) ...['--data-binary', '@$at.q'], '${q.url}']);
    final said = '${r.stdout}'.split(' '), got = File('$at.r');
    final bytes = got.existsSync() ? got.readAsBytesSync() : Uint8List(0);
    for (final f in <File>[File('$at.q'), got]) {
      if (f.existsSync()) f.deleteSync();
    }
    return http.StreamedResponse(Stream<List<int>>.value(bytes), int.tryParse(said.first) ?? 0, headers: <String, String>{'content-type': said.skip(1).join(' ')});
  }
}

class _Ears implements SpeechInput {
  @override
  Future<String?> listen() async => 'Who owes us money?';
  @override
  Future<void> stop() async {}
}

class _Phone {
  const _Phone(this.name, this.size, this.letters);
  final String name;
  final Size size;
  final double letters;
}

const List<_Phone> phones = <_Phone>[_Phone('small', Size(360, 640), 1), _Phone('large', Size(412, 892), 1), _Phone('letters', Size(360, 740), 1.3)];

/// An engine with one thing to learn: the real one only finds it with a model.
class _Teaches extends FixtureEngineApi implements GlossaryWriter {
  _Teaches() : super(<String, EngineResponse>{});
  @override
  Future<EngineResponse> read(String path) async => const EngineResponse(200, <String, Object?>{'lesson': <String, Object?>{'term': 'the fancy lady', 'meaning': 'Dube Interiors, the kitchen'}});
  @override
  Future<EngineResponse> saveWord(String term, String meaning) async => const EngineResponse(200, <String, Object?>{});
}

/// How is business, on two made-up years of work: the engine's own answers (tools/insight-fixture.js), because the sample office is too young to have a year before.
class _Years extends FixtureEngineApi {
  _Years(this.answer) : super(<String, EngineResponse>{});
  final String answer;
  static final Map<String, Object?> _told = jsonDecode(File('test/fixtures/insight.json').readAsStringSync()) as Map<String, Object?>;
  @override
  Future<EngineResponse> read(String path) async => EngineResponse(200, <String, Object?>{'status': 'ok', 'result': _told[path.contains('period=') ? 'year' : answer]});
}

class _Worth extends _Years {
  _Worth() : super('year');
  @override
  Future<EngineResponse> read(String path) async => path.endsWith('worth-knowing') ? EngineResponse(200, <String, Object?>{'status': 'ok', 'result': _Years._told['worth']}) : await super.read(path);
}

class _Sorts extends FixtureEngineApi {
  _Sorts(this.answer) : super(<String, EngineResponse>{});
  final String answer;
  @override
  Future<EngineResponse> read(String path) async => EngineResponse(200, <String, Object?>{'status': 'ok', 'result': (jsonDecode(File('test/fixtures/same_sort.json').readAsStringSync()) as Map<String, Object?>)[answer]});
}

class Camera {
  Camera(this.t, this.phone, this.name);
  final WidgetTester t;
  final _Phone phone;
  final String name;
  final PageScopeRegistry pages = PageScopeRegistry();
  int _shots = 0;

  Future<void> settle([int times = 12]) async {
    for (var i = 0; i < times; i++) {
      await t.pump(const Duration(milliseconds: 100));
    }
    await t.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 30)));   // pictures are decoded in real time
    await t.pump(const Duration(milliseconds: 50));
  }

  Future<void> shoot([String? of]) async {
    final file = '${phone.name}--${name.replaceAll(' ', '-')}${of == null ? '' : '-${of.toLowerCase().replaceAll(RegExp('[^a-z0-9]+'), '-')}'}';
    final view = t.renderObject<RenderRepaintBoundary>(find.byKey(const Key('camera')));
    await t.runAsync(() async {
      final image = await view.toImage(pixelRatio: 1.25);
      final png = await image.toByteData(format: ui.ImageByteFormat.png);
      File('${out.path}/$file.png').writeAsBytesSync(png!.buffer.asUint8List());
      image.dispose();
    });
    _shots++;
    if (phone.name == 'large') _nearly(file);
  }

  /// A page that only just does not fit: a thumb's push and there is nothing more to see (Pierre, 2027-01-01: "cant we just make it fit?").
  void _nearly(String file) {
    for (final e in find.byType(Scrollable).evaluate()) {
      final s = (e as StatefulElement).state as ScrollableState;
      if (s.position.axis == Axis.vertical && s.position.hasContentDimensions && s.position.maxScrollExtent > 0.5 && s.position.maxScrollExtent <= 56 && s.position.viewportDimension > 300) nearly.add(<String, Object?>{'screen': file, 'by': s.position.maxScrollExtent.round()});
    }
  }

  Future<void> room(String key) => _push(pages.house!.go!(OrbGo.room(key, key)));
  Future<void> record(String kind, String id) => _push(pages.house!.go!(OrbGo.record((kind: kind, id: ids[id]! as int), id == 'item' ? 'Click vinyl plank, natural weathered oak, 5 mm' : id == 'lead' ? 'Ngcobo Hardware' : id)));
  Future<void> _push(Widget? page) async {
    pages.navigator!.push(MaterialPageRoute<void>(builder: (_) => page!));
    await settle();
  }

  void home() => pages.navigator!.popUntil((r) => r.isFirst);

  /// The rest of a long page.
  Future<void> lower() async {
    final lists = find.byType(Scrollable).evaluate().where((e) => e.widget is Scrollable && (e.widget as Scrollable).axis == Axis.vertical && (e as StatefulElement).state is ScrollableState).map((e) => (e as StatefulElement).state as ScrollableState).where((s) => s.position.hasContentDimensions && s.position.maxScrollExtent > 40).toList();
    if (lists.isEmpty) return;
    lists.last.position.jumpTo(lists.last.position.maxScrollExtent);
    await settle(4);
    await shoot('end');
  }

  Future<void> tap(Finder f) async {
    if (f.hitTestable().evaluate().isEmpty) await t.ensureVisible(f.first);
    await t.pump(const Duration(milliseconds: 250));
    await t.tap(f.hitTestable().evaluate().isEmpty ? f.first : f.hitTestable().first, warnIfMissed: false);
    await settle();
  }
}

typedef Scene = Future<void> Function(Camera c);

Future<void> page(Camera c, String key) async {
  await c.room(key);
  await c.shoot();
  await c.lower();
}

Future<void> paper(Camera c, String kind, String id) async {
  await c.record(kind, id);
  await c.shoot();
  await c.lower();
}

/// Every form that can be started from a list.
Future<void> forms(Camera c, String key) async {
  // three ways a form starts: a chip on a room, a line on the money page, and the add button of a list
  final starts = find.byWidgetPredicate((w) => RegExp(r"room-do-|money-do-|-add'").hasMatch('${w.key}') && (w is ActionChip || w is ButtonStyleButton || w is IconButton || w is DrillAction));
  await c.room(key);
  final many = starts.evaluate().length;
  expect(many, greaterThan(0), reason: 'nothing can be started from $key, or its buttons have other names now');
  for (var i = 0; i < many; i++) {
    c.home();
    await c.settle(6);
    await c.room(key);
    final w = starts.evaluate().elementAt(i).widget;
    final words = w is ActionChip ? (w.label as Text).data! : w is DrillAction ? w.label : (w is IconButton ? w.tooltip ?? 'add' : 'add');
    // such a line is as wide as the page, but only its words can be tapped
    await c.tap(w is DrillAction ? find.descendant(of: starts.at(i), matching: find.byType(InkWell)) : starts.at(i));
    await c.shoot(words);
    await c.lower();
  }
}

final Map<String, Scene> scenes = <String, Scene>{
  '01 home': (c) => c.shoot(),
  '02 home typing': (c) async {
    await c.tap(find.byKey(const Key('bar-type')));
    await c.shoot();
  },
  '03 answer': (c) async {
    await c.tap(find.byKey(const Key('home-orb')));
    await c.shoot();
    await c.lower();
  },
  '04 rooms': (c) async {
    await c.tap(find.byKey(const Key('bar-rooms')));
    await c.shoot();
    await c.lower();
  },
  for (final (i, k) in const <String>['approve', 'to_do', 'attention', 'calendar', 'find', 'customers', 'suppliers', 'leads', 'cases', 'quotes', 'jobs', 'off', 'assets', 'invoices', 'bills', 'expenses', 'payments', 'credits', 'debtors', 'creditors', 'the_bank', 'the_books', 'insights', 'items', 'orders', 'deliveries', 'inbox', 'papers', 'settings', 'business_card', 'business_details'].indexed)
    '${10 + i} $k': (c) => page(c, k),
  '50 customer': (c) => paper(c, 'party', 'customer'),
  '51 supplier': (c) => paper(c, 'party', 'supplier'),
  '52 quote': (c) => paper(c, 'document', 'quote'),
  '53 invoice': (c) => paper(c, 'document', 'invoice'),
  '54 bill': (c) => paper(c, 'document', 'bill'),
  '55 order': (c) => paper(c, 'document', 'order'),
  '56 expense': (c) => paper(c, 'document', 'expense'),
  '57 credit note': (c) => paper(c, 'document', 'credit'),
  '58 job': (c) => paper(c, 'job', 'job'),
  '59 item': (c) => paper(c, 'item', 'item'),
  '60 lead': (c) => paper(c, 'lead', 'lead'),
  for (final (i, k) in const <String>['customers', 'suppliers', 'leads', 'quotes', 'jobs', 'invoices', 'bills', 'expenses', 'payments', 'items', 'orders'].indexed) '${70 + i} new from $k': (c) => forms(c, k),
  for (final (i, e) in const <String>['Logo and documents', 'Your team', 'Memory', 'Your words', 'What you can say', 'Add a list'].indexed)
    '${82 + i} settings ${e.toLowerCase()}': (c) async {
      await c.room('settings');
      await c.t.scrollUntilVisible(find.text(e), 80, scrollable: find.byType(Scrollable).last);
      await c.tap(find.text(e));
      await c.shoot();
      await c.lower();
    },
  '93 one sentence quote': (c) async {
    await c.tap(find.byKey(const Key('bar-type')));
    await c.t.enterText(find.byType(TextField), 'Quote Mrs Botha for forty square metres of click vinyl plank at R385 a metre plus fitting at R95 a metre');
    await c.tap(find.byTooltip('Send'));
    await c.settle(20);
    await c.shoot('on the page');
    await c.lower();
  },
  '99 links sent': (c) async {
    await c.room('settings');
    await c.tap(find.text('Links you sent'));
    await c.shoot();
    await c.tap(find.text('Stop this link').first);
    await c.shoot('stopping one');
    await c.tap(find.byKey(const Key('link-sure')));
    await c.shoot('stopped');
  },
  '98 which one': (c) async {
    await c.tap(find.byKey(const Key('bar-type')));
    await c.t.enterText(find.byType(TextField), 'Quote Mrs Botha for forty square metres of vinyl plank at R385 a metre plus fitting at R95 a metre');
    await c.tap(find.byTooltip('Send'));
    await c.settle(20);
    await c.shoot();
    await c.tap(find.textContaining('Loose-lay').first);
    await c.settle(20);
    await c.shoot('settled');
  },
  '94 making a quote': (c) async {
    await c.room('quotes');
    await c.tap(find.byKey(const Key('room-quotes')));
    await c.tap(find.byKey(const Key('quotes-add')));
    await c.shoot('empty');
    Future<void> choose(String letters, Finder what) async {
      await c.t.enterText(find.byKey(const Key('maker-find')), letters);
      await c.settle();
      if (letters == 'weath') await c.shoot('finding');
      await c.tap(what);
    }

    await choose('weath', find.textContaining('weathered oak').last);
    await c.shoot('how much');
    await c.t.enterText(find.byKey(const Key('fresh-much')), '40');
    await c.tap(find.byKey(const Key('fresh-done')));
    await c.shoot('added');
    await choose('fit', find.text('Fitting labour').last);
    await c.shoot('the same measure');
    await c.tap(find.byKey(const Key('fresh-same')));
    await choose('Move the piano', find.byKey(const Key('maker-as-typed')));
    await c.t.enterText(find.byKey(const Key('fresh-price')), '450');
    await c.shoot('own words');
    await c.tap(find.byKey(const Key('fresh-done')));
    await c.tap(find.byKey(const Key('maker-row-l1')));
    await c.shoot('a line open');
    await c.tap(find.byKey(const Key('maker-line-margin')));
    await c.tap(find.byKey(const Key('margin-plus')));
    await c.shoot('its own margin');
    await c.tap(find.byKey(const Key('maker-done')));
    await c.tap(find.byKey(const Key('maker-keep')));
    await c.settle();
    await c.shoot('the wheel open');
    await c.tap(find.byKey(const Key('maker-wheel-done')));
    await c.tap(find.byKey(const Key('maker-keeps-l1')));
    await c.settle();
    await c.shoot('one line');
    await c.tap(find.byKey(const Key('maker-wheel-done')));
    await c.tap(find.byKey(const Key('maker-vat')));
    await c.shoot('no vat');
    await c.tap(find.byKey(const Key('maker-undo')));
    await c.lower();
    // the first phone asks for one; the others find it there, as the last quote had it
    final deposit = find.byKey(const Key('maker-deposit-ask')).evaluate().isNotEmpty ? const Key('maker-deposit-ask') : const Key('maker-deposit-change');
    await c.t.ensureVisible(find.byKey(deposit));
    await c.tap(find.byKey(deposit));
    await c.t.ensureVisible(find.byKey(const Key('maker-deposit-none')));
    await c.settle();
    await c.shoot('the deposit');
    await c.tap(find.byKey(const Key('maker-customer-sees')));
    await c.shoot('customer sees');
    await c.tap(find.byKey(const Key('maker-customer-sees')));
    await c.tap(find.byKey(const Key('maker-make')));
    await c.shoot('who');
    await c.tap(find.text('Mrs Naidoo').last);
    await c.shoot('ready');
    await c.tap(find.byKey(const Key('maker-make')));
    await c.shoot('approve');
    await c.tap(find.byKey(const Key('here-approve')));
    await c.settle(20);
    await c.shoot('approved');
    await c.tap(find.byKey(const Key('maker-make')));
    await c.shoot('send');
    await c.t.tapAt(const Offset(20, 40));
    await c.settle();
    await c.tap(find.byKey(const Key('maker-row-l1')));
    await c.t.enterText(find.byKey(const Key('maker-quantity')), '60');
    await c.settle();
    await c.tap(find.byKey(const Key('maker-done')));
    await c.shoot('changed');
    await c.tap(find.byKey(const Key('maker-make')));
    await c.shoot('the change');
    await c.tap(find.byKey(const Key('here-no')));
    await c.tap(find.text('Quotes').last);
    await c.shoot('leaving');
    await c.tap(find.byKey(const Key('maker-leave')));
  },
  '100 after the yes': (c) async {
    await c.record('document', 'won');
    await c.t.scrollUntilVisible(find.byKey(const Key('action-after-yes')), 120, scrollable: find.byType(Scrollable).last);
    await c.tap(find.byKey(const Key('action-after-yes')));
    await c.shoot('the deposit');
    await c.tap(find.byKey(const Key('yes-less')));
    await c.t.pump(const Duration(milliseconds: 400));
    await c.settle();
    await c.tap(find.byKey(const Key('yes-none')));
    await c.shoot('planning the job');
    c.t.widget<DayField>(find.byKey(const Key('yes-day'))).controller.text = '2027-02-04';   // a Thursday
    await c.settle();
    await c.tap(find.byKey(const Key('days-more')));
    await c.tap(find.byKey(const Key('days-more')));
    await c.t.ensureVisible(find.byKey(const Key('days-weekends')));
    await c.settle();
    await c.shoot('over several days');
  },
  '131 the week': (c) async {
    await c.room('week');
    await c.settle(10);
    await c.shoot();
    final free = find.byWidgetPredicate((w) => '${w.key}'.contains('week-noday-'));
    if (free.evaluate().isNotEmpty) {
      await c.t.ensureVisible(free.first);
      await c.tap(free.first);
      await c.shoot('a day for it');
    }
  },
  '132 slide the months': (c) async {
    await c.room('insights');
    await c.settle(20);
    await c.shoot();
  },
  '133 all quotes': (c) async {
    await c.room('quotes');
    await c.tap(find.byKey(const Key('room-quotes')));
    await c.settle(10);
    await c.tap(find.byKey(const Key('sentence-over')));
    await c.shoot();
  },
  '134 finished work': (c) async {
    // a post is drawn by the phone itself, outside the clock of the test
    Future<void> drawn() async {
      for (var i = 0; i < 20 && find.byKey(const Key('post-picture')).evaluate().isEmpty; i++) {
        await c.t.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 300)));
        await c.settle();
      }
      await c.t.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 600)));
      await c.settle();
      expect(find.byKey(const Key('post-picture')), findsOneWidget);
    }

    await c.record('job', 'finished');
    await c.settle(20);
    await c.shoot();
    final post = find.byKey(const Key('finished-post'));
    await c.t.scrollUntilVisible(post, 200, scrollable: find.descendant(of: find.byType(ListView).last, matching: find.byType(Scrollable)).first);
    await c.tap(post);
    await drawn();
    await c.shoot('a post');
    await c.lower();
    await c.shoot('its words');
    c.t.state<ScrollableState>(find.byType(Scrollable).first).position.jumpTo(0);
    await c.settle();
    await c.tap(find.byKey(const Key('post-place-1')));
    await drawn();
    await c.shoot('on Instagram');
    await c.tap(find.byKey(const Key('post-place-2')));
    await drawn();
    await c.shoot('a status');
  },
  '138 a fault': (c) async {
    final api = HttpEngineApi(baseUrl: office['base']! as String, sessionToken: office['token']! as String, client: _Now());
    Uint8List? png;
    await c.t.runAsync(() async {
      final view = c.t.renderObject<RenderRepaintBoundary>(find.byKey(const Key('camera'))), image = await view.toImage(pixelRatio: 1);
      png = (await image.toByteData(format: ui.ImageByteFormat.png))!.buffer.asUint8List();
      image.dispose();
    });
    await c._push(FaultPage(api: api, page: 'Today', facts: const <String, Object?>{}, picture: png));
    await c.settle(12);
    await c.shoot('what is wrong');
    await c._push(Scaffold(backgroundColor: OfficeColors.daylight, body: SafeArea(child: FaultsList(api: api))));
    await c.settle(12);
    await c.shoot('the list');
  },
  '139 order or locally': (c) async {
    JobSnag snag(String stands) => parseSnags(<Object?>[<String, Object?>{'id': 31, 'note': 'Strip at the door is loose', 'open': true, 'stands': 'order', 'needs': <Object?>[<String, Object?>{'key': 'item:3', 'name': 'Aluminium ramp trim, champagne, 2.7 m', 'itemId': 3, 'unit': 'each', 'quantityMilli': 1000, 'stands': stands, 'toBuyMilli': stands == 'way' ? 0 : 1000, 'orderId': stands == 'way' ? 9 : null, 'number': 41, 'supplier': 'Floornet Distributors KwaZulu-Natal', 'alone': true}]}]).single;
    final api = HttpEngineApi(baseUrl: office['base']! as String, sessionToken: 'x', client: _Now());
    await c._push(Scaffold(backgroundColor: OfficeColors.daylight, body: SafeArea(child: ListView(padding: const EdgeInsets.all(20), children: <Widget>[
      for (final w in const <String>['order', 'way']) SnagCard(api: api, jobId: 4, customer: 'Koos', snag: snag(w), onChanged: () {}),
      const FixedSnags(snags: <FixedSnag>[FixedSnag(id: 32, note: 'Scratched plank by the window', fixedOn: '2027-01-01', fixer: 'Sipho', used: <String>['Oak vinyl, 2 m²'], local: <String>['Wood filler'], costMinor: 40000)]),
      JobOrders(orders: const <JobOrder>[JobOrder(id: 8, number: 40, supplier: 'Floornet Distributors KwaZulu-Natal', stands: 'here'), JobOrder(id: 9, number: 41, supplier: 'Floornet Distributors KwaZulu-Natal', expectedOn: '2027-01-05', snag: 'Strip at the door is loose')], onOpen: (_) {}),
    ]))));
    await c.settle(4);
    await c.shoot('on the job');
    await c.lower();
  },
  '137 rating link': (c) async {
    await c._push(Builder(builder: (x) => Scaffold(backgroundColor: OfficeColors.daylight, body: SafeArea(child: ListView(padding: const EdgeInsets.all(20), children: <Widget>[RatingSetUp(api: HttpEngineApi(baseUrl: office['base']! as String, sessionToken: 'x', client: _Now()))])))));
    await c.settle(4);
    await c.shoot('asked for');
    await c.tap(find.byKey(const Key('rating-open')));
    await c.settle(12);
    await c.shoot('adding it');
  },
  '135 marketing': (c) async {
    await c.room('marketing');
    await c.settle(20);
    await c.shoot('ready');
    await c.tap(find.byKey(const Key('marketing-1')));
    await c.settle(20);
    await c.shoot('not yet');
    await c.tap(find.byKey(const Key('marketing-2')));
    await c.settle(20);
    await c.shoot('shown');
  },
  '136 sending': (c) async {
    await c.record('document', 'finishedInvoice');
    await c.settle(20);
    await c.tap(find.byTooltip('Send to the customer').first);
    await c.settle(20);
    expect(find.byKey(const Key('share-email')), findsOneWidget);
    await c.shoot();
  },
  '128 the weather': (c) async {
    await c.room('weather');
    await c.settle(10);
    await c.shoot();
  },
  '127 jobs now': (c) async {
    await c.room('jobs');
    await c.shoot('to answer');
    await c.tap(find.byKey(const Key('jobs-now-1')));
    await c.shoot('late');
    await c.tap(find.byKey(const Key('jobs-now-2')));
    await c.shoot('today');
  },
  '126 quote to paid': (c) async {
    await c.room('quotes');
    await c.shoot('everybody');
    await c.lower();
    await c.shoot('the rest of the line');
    c.t.state<ScrollableState>(find.byType(Scrollable).last).position.jumpTo(0);
    await c.settle();
    await c.tap(find.byWidgetPredicate((w) => '${w.key}'.contains('path-who-')).first);
    await c.settle(20);
    await c.shoot('one customer');
  },
  '101 after the yes, later': (c) async {
    await c.record('document', 'wonLater');
    await c.t.scrollUntilVisible(find.byKey(const Key('action-after-yes')), 120, scrollable: find.byType(Scrollable).last);
    await c.tap(find.byKey(const Key('action-after-yes')));
    await c.shoot('planned');
    if (find.byKey(const Key('step-job')).evaluate().isNotEmpty) await c.tap(find.byKey(const Key('step-job')));
    await c.t.ensureVisible(find.byKey(const Key('yes-job-days')));
    await c.tap(find.byKey(const Key('yes-job-days')));
    await c.shoot('other days');
    await c.tap(find.byKey(const Key('job-action-cancel')));
    await c.t.ensureVisible(find.byKey(const Key('yes-job-open')));
    await c.tap(find.byKey(const Key('yes-job-open')));
    await c.settle(20);
    await c.shoot('its job');
    c.home();
    await c.settle();
    await c.room('jobs');
    await c.shoot('in the list');
  },
  '102 after the yes, the material': (c) async {
    await c.record('document', 'wonPaid');
    await c.t.scrollUntilVisible(find.byKey(const Key('action-after-yes')), 120, scrollable: find.byType(Scrollable).last);
    await c.tap(find.byKey(const Key('action-after-yes')));
    await c.settle(20);
    await c.shoot('what it needs');
    // each phone takes one step further: the first orders, the others find the orders there
    final who = find.byWidgetPredicate((w) => '${w.key}'.contains('yes-from-'));
    if (who.evaluate().isEmpty) return;
    await c.tap(find.byWidgetPredicate((w) => '${w.key}'.contains('yes-need-') && !'${w.key}'.contains('words')).first);
    await c.settle(20);
    await c.shoot('one opened');
    await c.t.ensureVisible(who.first);
    await c.tap(who.first);
    await c.settle(20);
    await c.shoot('chosen');
    final vat = find.byKey(const Key('yes-vat-on'));
    if (vat.evaluate().isNotEmpty) {
      await c.t.ensureVisible(vat);
      await c.tap(vat);
      await c.settle(20);
    }
    await c.shoot('ready to order');
    await c.tap(find.byKey(const Key('yes-go')));
    await c.settle(20);
    await c.shoot('approve');
    await c.tap(find.byKey(const Key('here-approve')));
    await c.settle(30);
    await c.shoot('ordered');
    await c.tap(find.byKey(const Key('yes-go')));
    await c.settle(20);
    await c.shoot('send');
  },
  '140 your backup': (c) async {
    await c.room('settings');
    await c.t.scrollUntilVisible(find.text('Your backup'), 120, scrollable: find.byType(Scrollable).last);
    await c.tap(find.text('Your backup'));
    await c.settle(20);
    await c.shoot();
  },
  '103 where customers pay': (c) async {
    await c.room('settings');
    await c.tap(find.text('Where customers pay'));
    await c.settle(20);
    await c.shoot('the accounts');
    await c.t.scrollUntilVisible(find.byKey(const Key('pay-deposit-1')), 120, scrollable: find.byType(Scrollable).last);
    await c.tap(find.byKey(const Key('pay-deposit-1')));
    await c.t.scrollUntilVisible(find.byKey(const Key('pay-save')), 120, scrollable: find.byType(Scrollable).last);
    await c.settle();
    await c.shoot('a warning');
    await c.tap(find.byKey(const Key('pay-save')));
    await c.settle(20);
    await c.shoot('approve');
    await c.tap(find.byKey(const Key('here-later')));
    await c.settle();
    await c.t.ensureVisible(find.byKey(const Key('pay-add')));
    await c.tap(find.byKey(const Key('pay-add')));
    await c.settle();
    await c.shoot('add one');
    await c.t.tapAt(const Offset(20, 20));
    await c.settle();
  },
  '104 they say they paid': (c) async {
    await c.record('document', 'wonSaid');
    await c.t.scrollUntilVisible(find.byKey(const Key('action-after-yes')), 120, scrollable: find.byType(Scrollable).last);
    await c.tap(find.byKey(const Key('action-after-yes')));
    await c.settle(20);
    await c.shoot('the page');
    await c.tap(find.byKey(const Key('yes-go')));
    await c.settle(20);
    await c.shoot('is it in');
    await c.tap(find.byKey(const Key('here-later')));
    await c.settle();
  },
  '97 comparing on a made quote': (c) async {
    await c.room('quotes');
    await c.tap(find.byKey(const Key('room-quotes')));
    await c.tap(find.ancestor(of: find.text('Open'), matching: find.byWidgetPredicate((w) => '${w.key}'.contains('quote-row-'))).first);   // the ones on their way stand before it
    await c.settle(20);
    await c.shoot('the quote');
    await c.lower();
    await c.shoot('photos');
    await c.t.ensureVisible(find.byKey(const Key('maker-compare')));
    await c.tap(find.byKey(const Key('maker-compare')));
    await c.settle(30);
    await c.shoot('another');
    await c.tap(find.textContaining('Loose-lay').last);
    await c.settle(20);
    await c.shoot('side by side');
    await c.tap(find.byKey(const Key('beside-both')));
    await c.settle(20);
    await c.shoot('two options');
    await c.t.ensureVisible(find.byKey(const Key('maker-tab-1')));
    await c.settle();
    await c.tap(find.byKey(const Key('maker-tab-1')));
    await c.settle(20);
    await c.t.ensureVisible(find.byKey(const Key('maker-photo-add')));
    await c.settle();
    await c.shoot('the second');
    await c.tap(find.byKey(const Key('maker-photo-add')));
    await c.settle(20);
    await c.shoot('add a photo');
    await c.t.tapAt(const Offset(20, 40));
    await c.settle();
    await c.tap(find.byKey(const Key('maker-make')));
    await c.settle(20);
    await c.shoot('approve both');
    await c.tap(find.byKey(const Key('here-approve')));
    await c.settle(20);
    await c.shoot('approved');
  },
  '95 price list': (c) async {
    pickListFile = () async => ('Floornet July 2026.pdf', File('../tools/fixtures/price-lists/two-tables.pdf').readAsBytesSync());
    await c.room('items');
    await c.tap(find.byKey(const Key('room-do-Price list')));
    await c.tap(find.byKey(const Key('list-supplier')));
    await c.shoot('whose');
    await c.tap(find.textContaining('Floornet').last);
    await c.tap(find.byKey(const Key('list-file')));
    await c.shoot('read');
    await c.lower();
    await c.shoot('questions');
    await c.tap(find.byKey(const Key('list-check')));
    await c.lower();
    await c.shoot('checked');
    await c.tap(find.byKey(const Key('list-load')));
    await c.shoot('approve');
  },
  '96 what goes with it': (c) async {
    await c.room('quotes');
    await c.tap(find.byKey(const Key('room-quotes')));
    await c.tap(find.byKey(const Key('quotes-add')));
    await c.t.enterText(find.byKey(const Key('maker-find')), 'weath');
    await c.settle();
    await c.tap(find.textContaining('weathered oak').last);
    await c.t.enterText(find.byKey(const Key('fresh-much')), '40');
    await c.tap(find.byKey(const Key('fresh-done')));
    await c.settle(95);   // the message that it was added goes after nine seconds
    await c.tap(find.byKey(const Key('maker-row-l1')));
    await c.tap(find.byKey(const Key('maker-goes-with')));
    await c.shoot('rules');
    await c.t.scrollUntilVisible(find.byKey(const Key('goes-with-add')), 80, scrollable: find.descendant(of: find.byType(ListView).last, matching: find.byType(Scrollable)).first);
    await c.tap(find.byKey(const Key('goes-with-add')));
    await c.shoot('finding');
    await c.tap(find.textContaining('Fitting').last);
    await c.lower();
  },
  '90 small orb': (c) async {
    await c.record('document', 'invoice');
    await c.tap(find.byKey(const Key('orb-button')));
    await c.shoot();
  },
  for (final (i, (k, door, ask)) in const <(String, InsightDoor, Map<String, String>)>[
    ('year', InsightDoor.ask, <String, String>{'by': 'month'}),
    ('november', InsightDoor.ask, <String, String>{'by': 'month', 'from': '2026-11-01'}),
    ('customers', InsightDoor.ask, <String, String>{'by': 'customer'}),
    ('quotes', InsightDoor.ask, <String, String>{'look': 'quotes_won'}),
    ('suppliers', InsightDoor.suppliers, <String, String>{'supplierId': '1'}),
    ('goal', InsightDoor.whatIf, <String, String>{'goalMinor': '1'}),
  ].indexed)
    '${107 + i} business $k': (c) async {
      await c._push(InsightPage(api: _Years(k), start: InsightAsk(door, ask), door: (_) => const SizedBox()));
      await c.shoot();
      await c.lower();
    },
  for (final (i, k) in const <String>['ask', 'told'].indexed)
    '${113 + i} same sort $k': (c) async {
      await c._push(SameSortPage(api: _Sorts(k)));
      await c.shoot();
      await c.lower();
    },
  '115 suppliers alike': (c) async {
    await c._push(InsightPage(api: _Sorts('compared'), start: const InsightAsk(InsightDoor.suppliers, <String, String>{'supplierId': '1', 'otherId': '2'}), door: (_) => const SizedBox()));
    await c.shoot();
  },
  '116 worth knowing': (c) async {
    await c._push(InsightPage(api: _Worth(), door: (_) => const SizedBox()));
    await c.shoot();
  },
  '123 a delivery came': (c) async {
    await c._push(Scaffold(backgroundColor: OfficeColors.daylight, body: SafeArea(child: Builder(builder: (x) => Center(child: TextButton(onPressed: () => askWhatCame(x, HttpEngineApi(baseUrl: office['base']! as String, sessionToken: 'x', client: _Now()), 41), child: const Text('It came')))))));
    await c.tap(find.text('It came'));
    await c.shoot('asked');
    await c._push(Scaffold(backgroundColor: OfficeColors.daylight, body: SafeArea(child: Padding(padding: const EdgeInsets.all(20), child: DeliveryPhotos(api: HttpEngineApi(baseUrl: office['base']! as String, sessionToken: 'x', client: _Now()), documentId: 41, rows: const <Map<String, Object?>>[<String, Object?>{'photoId': 5, 'label': 'Signed delivery note'}, <String, Object?>{'photoId': 6, 'label': 'Damage: Laminate 8 mm, light ash'}], kinds: const <PhotoKind>[(value: 'signed', label: 'Signed delivery note'), (value: 'damage:1', label: 'Damage: Laminate')])))));
    await c.shoot('photos');
  },
  '118 stock now': (c) async {
    await c._push(RoomPage(name: 'Stock', tabs: [RoomTab('stock_now', 'Now', (_) => StockNow(api: StockLineFixture())), RoomTab('items', 'Items', (_) => const SizedBox()), RoomTab('orders', 'Orders', (_) => const SizedBox())]));
    await c.shoot();
    await c.lower();
  },
  for (final (i, s) in const <Stage>[Stage.way, Stage.here].indexed)
    '${119 + i} stock ${s.name}': (c) async {
      await c._push(StagePage(api: StockLineFixture(), stage: s));
      await c.shoot();
    },
  '121 stock order': (c) async {
    await c._push(OrderPage(api: StockLineFixture(), quoteIds: const <int>[9], shelf: const <({int itemId, int milli})>[(itemId: 3, milli: 60000)], maybe: const <({int id, String customer, int number})>[(id: 12, customer: 'Mr Pillay', number: 12)]));
    await c.shoot('open');
    await c.tap(find.byKey(const Key('order-from-shelf-3-2')));
    await c.shoot();
    await c.lower();
  },
  '126 which one': (c) async {
    await c._push(Scaffold(backgroundColor: OfficeColors.daylight, body: AnswerScreen(asked: 'Quote Nkosi for a vinyl floor', answer: const OrbAnswer('Which one?', <AnswerView>[], <String>['Which one do you mean: Nkosi Properties or Thandi Nkosi, or somebody new?'], words: 'Which one do you mean: Nkosi Properties or Thandi Nkosi, or somebody new?', which: OrbWhich(name: 'nkosi', canBeNew: true, token: <String, Object?>{}, options: <({int id, String name, String hint})>[(id: 1, name: 'Nkosi Properties', hint: '039 555 0100'), (id: 2, name: 'Thandi Nkosi', hint: '')]), footer: 'Nothing was recorded yet.'), onAgain: () {}, onDone: () {}, onPick: (_, __) {})));
    await c.shoot();
    await c.tap(find.byKey(const Key('which-new')));
    await c.shoot('new');
  },
  '129 straight invoice': (c) async {
    await c._push(Scaffold(backgroundColor: OfficeColors.daylight, body: SafeArea(child: StockNow(api: SaleLineFixture()))));
    await c.shoot();
    await c._push(StagePage(api: SaleLineFixture(), stage: Stage.order));
    await c.shoot('order');
    const card = HeldCard('Issue an invoice', <HeldLine>[
      HeldLine('Customer', 'Mrs Naidoo'),
      HeldLine('Stick-down vinyl, grey ash', '10 boxes at R890.00'),
      HeldLine('Total', 'R10,235.00'),
      HeldLine('Your stock', 'Goes out with this invoice'),
      HeldLine('Out of your stock', 'Stick-down vinyl, grey ash, 6 boxes'),
      HeldLine('Not here, to order', 'Stick-down vinyl, grey ash, 4 boxes'),
    ], instead: (words: 'Make it a quote instead', quote: <String, Object?>{'changes': <Object?>[]}));
    await c._push(Scaffold(backgroundColor: OfficeColors.paper, body: SafeArea(child: SingleChildScrollView(padding: const EdgeInsets.all(24), child: ApprovalHere(approvable: Approvable(SaleLineFixture(), 9), card: card)))));
    await c.shoot('card');
  },
  '128 done but not here': (c) async {
    final api = StockLineFixture(), open = parseUnsaid(200, (await api.read('/engine/stock/line?job=2')).body)!;
    await c._push(WorkDonePage(api: api, jobId: 2, open: open, said: 'x'));
    await c.shoot();
    await c.tap(find.byKey(const Key('done-without-4')));
    await c.lower();
  },
  '127 every address': (c) async {
    const at = Key('w');
    WhereChoice says(String words, Streets how) => WhereChoice(address: words)..streets = how;
    await c._push(Scaffold(backgroundColor: OfficeColors.daylight, body: SafeArea(child: SingleChildScrollView(padding: const EdgeInsets.all(20), child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      WhereField(choice: says('15 Sea Vi', Streets.looking), api: StockLineFixture(), fieldKey: at),
      const SizedBox(height: 24),
      WhereField(choice: says('The farm past the dam', Streets.none), api: StockLineFixture(), fieldKey: const Key('x'), label: 'Business address', help: 'It is on your invoices. Your card shows it only if you say so there.', outlined: true),
      const SizedBox(height: 24),
      WhereField(choice: says('9 Shell Road', Streets.down), api: StockLineFixture(), fieldKey: const Key('y'), label: 'Address (optional)'),
    ])))));
    await c.shoot();
  },
  '130 a snag': (c) async {
    await c.record('job', 'job');
    await c.tap(find.byKey(const Key('job-page-menu')));
    await c.tap(find.text('Note a snag'));
    await c.t.enterText(find.byKey(const Key('snag-note')), 'The strip at the front door is loose, ${c.phone.name}');   // the three phones share one business
    await c.shoot('what is wrong');
    await c.tap(find.byKey(const Key('snag-find')));
    await c.t.enterText(find.byKey(const Key('find-product')), 'weath');
    await c.settle();
    await c.tap(find.textContaining('weathered oak').last);
    await c.t.scrollUntilVisible(find.byKey(const Key('snag-own')), 60, scrollable: find.descendant(of: find.byType(ListView).last, matching: find.byType(Scrollable)).first);
    await c.t.enterText(find.byKey(const Key('snag-own')), 'Brass screws ${c.phone.name}');
    await c.tap(find.byTooltip('Add it'));
    await c.shoot('what it needs');
    await c.lower();
    await c.tap(find.byKey(const Key('next-go')));
    await c.shoot('approve');
    await c.tap(find.byKey(const Key('here-approve')));
    await c.settle(30);
    await c.t.scrollUntilVisible(find.byKey(Key('snag-got-words:brass screws ${c.phone.name}')), 80, scrollable: find.descendant(of: find.byType(ListView).last, matching: find.byType(Scrollable)).first);
    await c.shoot('on the job');
  },
  '125 job photos': (c) async {
    await c._push(Scaffold(backgroundColor: OfficeColors.daylight, body: SafeArea(child: Padding(padding: const EdgeInsets.all(20), child: SingleChildScrollView(child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      JobPhotos(api: HttpEngineApi(baseUrl: office['base']! as String, sessionToken: 'x', client: _Now()), jobId: 4, open: true, photos: const <JobPhoto>[JobPhoto(photoId: 5, of: JobPhase.before), JobPhoto(photoId: 6, of: JobPhase.before), JobPhoto(photoId: 7, of: JobPhase.after)]),
      const SizedBox(height: 40),
      WhereField(choice: WhereChoice(address: '15 Sea Vi')..found = const <Place>[Place(address: '15 Sea View Road, Sezela, KwaZulu-Natal'), Place(address: '15 Sea View Drive, Umkomaas, KwaZulu-Natal', pin: '-30.2,30.79')], api: StockLineFixture(), fieldKey: const Key('w')),
    ]))))));
    await c.shoot();
  },
  '124 stock missing': (c) async {
    await c._push(ShortPage(api: StockLineFixture()));
    await c.shoot();
    await c.lower();
  },
  '122 stock came back': (c) async {
    await c._push(BackPage(api: StockLineFixture(), jobId: 4));
    await c.tap(find.byKey(const Key('more-6')));
    await c.shoot();
  },
  '117 job on the map': (c) async {
    await c._push(JobPage(api: _Worth(), job: const JobEntry(id: 4, partyId: 3, customer: 'Mrs Ward', description: 'Lounge floor in oak vinyl', site: '', place: Place(address: '3 Hill Street, Empangeni, KwaZulu-Natal', theirs: true), reference: '', scheduledOn: '2027-01-04', endsOn: '2027-01-06', assignee: 'Sipho', overdue: false)));
    await c.shoot();
    await c.tap(find.byKey(const Key('job-page-menu')));
    await c.tap(find.text('Change where it is'));
    await c.shoot('where');
  },
  '106 remember that': (c) async {
    await c._push(Scaffold(backgroundColor: OfficeColors.daylight, body: SafeArea(child: Padding(padding: const EdgeInsets.all(20), child: LessonOffer(api: _Teaches(), actionId: 7)))));
    await c.shoot();
  },
  '91 words kept': (c) => c._push(Scaffold(backgroundColor: OfficeColors.daylight, body: UnclearView(canSpeak: true, onTryAgain: () {}, onBack: () {}, kept: 'Quote Mrs Naidoo for forty square metres of vinyl in the lounge at R385 a metre, plus fitting', onSendAgain: () {}))).then((_) => c.shoot()),
  '92 broken part': (c) => c._push(const Scaffold(backgroundColor: OfficeColors.daylight, body: SafeArea(child: TroubleView()))).then((_) => c.shoot()),
};

void main() {
  setUpAll(() async {
    final manifest = jsonDecode(await rootBundle.loadString('FontManifest.json')) as List<Object?>;
    for (final f in manifest.cast<Map<String, Object?>>()) {
      final loader = FontLoader(f['family']! as String);
      for (final a in (f['fonts']! as List<Object?>).cast<Map<String, Object?>>()) {
        loader.addFont(rootBundle.load(a['asset']! as String));
      }
      await loader.load();
    }
  });
  tearDownAll(() {
    File('${out.path}/report.json').writeAsStringSync(const JsonEncoder.withIndent(' ').convert(report));
    File('${out.path}/nearly.json').writeAsStringSync(const JsonEncoder.withIndent(' ').convert(nearly));
  });

  for (final phone in phones) {
    for (final MapEntry(key: name, value: scene) in scenes.entries) {
      testWidgets('${phone.name}: $name', (t) async {
        t.view.physicalSize = phone.size;
        t.view.devicePixelRatio = 1;
        t.view.padding = const FakeViewPadding(top: 28, bottom: 20);
        t.platformDispatcher.textScaleFactorTestValue = phone.letters;
        addTearDown(t.view.reset);
        addTearDown(t.platformDispatcher.clearAllTestValues);
        final was = FlutterError.onError;
        final said = <String>{};
        FlutterError.onError = (d) {
          final where = RegExp(r'(\S+):file:\S*/lib/(\S+)').firstMatch(d.toString());
          said.add('${d.exceptionAsString().split('\n').first}${where == null ? '' : ' at ${where[1]} ${where[2]}'}');
        };
        debugDisableShadows = false;
        Object? stopped;
        final c = Camera(t, phone, name);
        try {
          final home = LiveHome(c.pages, engine: (token) => HttpEngineApi(baseUrl: office['base']! as String, sessionToken: token, client: _Now()), speech: _Ears(), alerts: const NoPhoneAlerts(), phoneCalendar: const NoPhoneCalendar(), summary: const NoDailySummary());
          await t.pumpWidget(RepaintBoundary(
            key: const Key('camera'),
            child: MaterialApp(
              debugShowCheckedModeBanner: false,
              theme: officeTheme(),
              navigatorObservers: <NavigatorObserver>[OrbRoutes(c.pages)],
              builder: (context, child) => OrbOverlay(pages: c.pages, child: child ?? const SizedBox.shrink()),
              home: home.build(office['token']! as String, () {}),
            ),
          ));
          await c.settle();
          await scene(c);
        } catch (e) {
          stopped = e;
          try { await c.shoot('stopped'); } catch (_) {}
        }
        await t.pumpWidget(const SizedBox.shrink());
        await t.pump(const Duration(seconds: 25));
        debugDisableShadows = true;
        FlutterError.onError = was;
        for (Object? e = t.takeException(); e != null; e = t.takeException()) {
          said.add('$e'.split('\n').first);
        }
        if (said.isNotEmpty || stopped != null || c._shots == 0) report.add(<String, Object?>{'phone': phone.name, 'screen': name, 'wrong': said.toList(), if (stopped != null) 'stopped': '$stopped'.split('\n').take(3).join(' ')});
      });
    }
  }
}
