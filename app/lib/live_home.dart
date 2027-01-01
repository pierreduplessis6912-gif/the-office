// What the live app shows once signed in, put together in one place (a feature does not import another, so the joining lives here, beside live_main.dart): the orb loop is the front door and the six rooms are behind "Everything" (the earlier app is no longer reached from here), and both share one engine connection so a fresh Google sign-in for a money approval is asked for once.
import 'dart:async';

import 'package:flutter/material.dart';

import 'core/config.dart';
import 'data/insight.dart';
import 'data/phone_alerts.dart';
import 'data/phone_alerts_platform.dart';
import 'data/phone_calendar.dart';
import 'data/phone_calendar_platform.dart';
import 'data/problem_report.dart';
import 'data/push_news.dart';
import 'data/push_phone_platform.dart';
import 'data/speech_input.dart';
import 'data/speech_input_device.dart';
import 'features/business/details_page.dart';
import 'features/card/card_page.dart';
import 'data/speech_output_device.dart';
import 'data/step_up.dart';
import 'core/orb_answer.dart' show GoDoor, OrbGo;
import 'core/page_scope.dart';
import 'core/ui/calendar_page.dart';
import 'core/ui/found_list.dart' show FoundDoor;
import 'core/ui/office_rooms.dart';
import 'core/ui/papers_page.dart';
import 'core/ui/room_page.dart';
import 'core/ui/same_sort_page.dart';
import 'core/ui/todo_page.dart';
import 'core/voice_mode.dart';
import 'data/after_yes.dart' show AfterYesApi;
import 'data/calendar.dart';
import 'data/finder.dart';
import 'data/orb_asker.dart';
import 'data/quote_draft.dart' show QuoteDraftApi;
import 'data/quote_made.dart' show QuoteReopenApi;
import 'data/quote_said.dart' show readSaid;
import 'data/reminders.dart' show RemindersApi;
import 'engine/attention_room.dart';
import 'engine/bank_room.dart';
import 'engine/books_room.dart';
import 'engine/daily_summary.dart';
import 'engine/daily_summary_platform.dart';
import 'engine/engine_api.dart';
import 'engine/http_engine_api.dart';
import 'engine/insights_room.dart';
import 'engine/memory_room.dart';
import 'engine/pack_rooms.dart' show InboxRoom;
import 'engine/print_button.dart' show openPrinted, sendLetter;
import 'engine/review_room.dart';
import 'engine/shared_links_page.dart' show SharedLinks;
import 'engine/stationery_room.dart';
import 'features/finding/find_page.dart';
import 'features/glossary/glossary_page.dart';
import 'features/finished/show_work.dart';
import 'features/insight/insight_page.dart';
import 'features/jobs/jobs_page.dart';
import 'features/marketing/marketing_page.dart';
import 'features/money/aged_page.dart';
import 'features/money/money_page.dart';
import 'features/orb_loop/approvals_page.dart';
import 'features/orb_loop/loop_screen.dart';
import 'features/people/people_page.dart';
import 'features/quoting/after_yes_page.dart';
import 'features/stock/short_page.dart';
import 'features/quoting/quote_maker_page.dart';
import 'features/quoting/quotes_page.dart';
import 'features/records/record_door.dart';
import 'data/fault_report.dart';
import 'features/faults/faults_page.dart';
import 'features/settings/backup_page.dart';
import 'features/settings/pay_accounts_page.dart';
import 'features/settings/settings_page.dart';
import 'features/setup/import_page.dart';
import 'features/setup/try_it_page.dart';
import 'features/setup/welcome_gate.dart';
import 'features/stock/stock_room_page.dart';
import 'features/team/team_page.dart';
import 'features/weather/weather_page.dart';

class LiveHome {
  /// The rest is for the pictures of the screens (app/test_screens): another way to the engine, and stand-ins for what only a phone has.
  LiveHome(this.pages, {this.engine, SpeechInput? speech, PhoneAlerts? alerts, PhoneCalendar? phoneCalendar, DailySummary? summary, PushPhone? push})
      : _speech = speech,
        _alerts = alerts ?? createPhoneAlerts(),
        _phoneCalendar = phoneCalendar ?? createPhoneCalendar(),
        _summary = summary ?? createDailySummary(),
        _news = PushNews(push ?? createPushPhone()) {
    PushNews.current = _news;
  }
  final HttpEngineApi Function(String token)? engine;

  /// The orb over every page: it is given its ears and its way to ask here, once somebody is signed in.
  final PageScopeRegistry pages;
  SpeechInput? _speech;
  VoiceMode? _voice;

  /// Nothing is said, and nothing listened to, once another app is in front or the screen is locked.
  AppLifecycleListener? _front;
  final PhoneAlerts _alerts;
  final PhoneCalendar _phoneCalendar;
  final DailySummary _summary;
  final PushNews _news;
  String? _newsFor;
  StepUp? _stepUp;
  String? _stepUpToken;

  /// Where a fault is reported, while somebody is signed in.
  FaultsApi? faults;

  HttpEngineApi _engine(String base, String token) {
    if (_stepUpToken != token) {
      _stepUp = StepUp(base, token);
      _stepUpToken = token;
    }
    final api = HttpEngineApi(baseUrl: base, sessionToken: token, stepUpPass: _stepUp!.pass);
    ProblemReports.instance.api = api;   // what breaks can now be told
    return api;
  }

  Widget build(String token, VoidCallback onSignOut) {
    _speech ??= DeviceSpeechInput(host: Uri.tryParse(officeApiBase)?.host ?? '');
    final voice = _voice ??= VoiceMode(DeviceSpeechOutput(), awake: DeviceScreenAwake());
    _front ??= AppLifecycleListener(onHide: () { voice.away(true); unawaited(_speech?.stop()); }, onShow: () => voice.away(false));
    final api = engine?.call(token) ?? _engine(officeApiBase, token);
    if (_newsFor != token) {
      _newsFor = token;
      unawaited(_news.start(api));
    }
    final found = foundDoorFor(api);
    void leave() {
      if (voice.on) voice.flip();
      pages.house = null;
      faults = null;
      LastSteps.instance.clear();
      onSignOut();
    }

    final rooms = officeRooms(api, summary: _summary, news: _news, onSignOut: leave), go = pageDoor(api, rooms, found);
    faults = api is FaultsApi ? api as FaultsApi : null;
    pages.house = OrbHouse(
      ask: (page) => OrbAsker.at(api, page.scope).ask,
      speech: _speech,
      voice: voice,
      open: (context, row) => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => found(FoundRecord(kind: row.open!.kind, id: row.open!.id, title: row.label)))),
      print: (context, ask) => openPrinted(context, api, ask),
      go: go,
      send: (letter, message, by) => sendLetter(api, letter, message, by),
    );
    return WelcomeGate(
      api: api,
      card: (_) => CardScreen(api: api, details: (_) => _details(api)),
      child: LoopScreen(api: api, speech: _speech, voice: voice, alerts: _alerts, phoneCalendar: _phoneCalendar, news: _news, rooms: rooms, go: go, record: homeDoor(api), found: found, find: (_) => FindPage(api: api, door: found)),
    );
  }
}

/// What Home opens: a quote where its next step is, everything else on its record.
RecordDoor homeDoor(EngineApi api) => (kind, id) => switch (kind) {
      'quote' => api is QuoteReopenApi && api is QuoteDraftApi ? QuoteMakerPage(api: api, quotationId: id) : recordDoorFor(api)('document', id),
      'after_yes' => api is AfterYesApi ? AfterYesPage(api: api, quotationId: id) : recordDoorFor(api)('document', id),
      'short' => ShortPage(api: api),
      'show' => ShowWorkPage(api: api, jobId: id),
      'backup' => RoomPage(name: 'Your backup', from: 'Settings', tabs: [RoomTab('page', 'Your backup', (_) => BackupPage(api: api))]),
      'bank_accounts' => RoomPage(name: 'Where customers pay', from: 'Settings', tabs: [RoomTab('page', 'Where customers pay', (_) => PayAccountsPage(api: api))]),
      _ => recordDoorFor(api)(kind, id),
    };

Widget _details(EngineApi api) => Scaffold(appBar: AppBar(title: const Text('Your business details')), body: SafeArea(child: BusinessDetailsPage(api: api)));

/// How is business: the answers to questions about the business, with the older lists behind it for whoever wants to print them.
Widget _insight(EngineApi api, FoundDoor found, String from, {InsightAsk? start}) => InsightPage(api: api, door: found, from: from, start: start, lists: (_) => RoomPage(name: 'Lists to print', from: 'How is business', tabs: [RoomTab('insights', 'Lists to print', (_) => InsightsRoom(api: api))]));

/// The page the orb was asked to open, by its key (worker/src/engine/page-keys.ts OPENS; tools/engine-page.test.js fails when one is missing here), or the page of one record.
GoDoor pageDoor(EngineApi api, OfficeRooms rooms, FoundDoor found) => (OrbGo go) {
      final to = go.record, key = go.room, said = go.quote == null ? null : readSaid(go.quote);
      if (said != null) return QuoteMakerPage(api: api, said: said);
      if (go.insight case final InsightAsk asked) return _insight(api, found, 'Back', start: asked);
      if (to != null) return found(FoundRecord(kind: to.kind, id: to.id, title: go.title));
      void push(BuildContext c, Widget page) => Navigator.of(c).push(MaterialPageRoute<void>(builder: (_) => page));
      void record(BuildContext c, String kind, int id) {
        final page = recordDoorFor(api)(kind, id);
        if (page != null) push(c, page);
      }

      Widget find() => FindPage(api: api as FinderApi, door: found);
      Widget room(RoomBuilder make) => Builder(builder: (c) => make(api, RoomWays(find: () => api is FinderApi ? push(c, find()) : null, start: key == 'jobs' ? 'jobs_now' : key)));   // asked for by name, the jobs open on what needs somebody now
      Widget todo() => Builder(builder: (_) => TodoPage(api: api as RemindersApi));
      void entry(BuildContext c, CalendarEntry e) {
        final kind = e.refKind, id = e.refId;
        if (e.kind != CalendarKind.reminder && kind != null && id != null) {
          record(c, kind, id);
        } else if (api is RemindersApi) {
          push(c, todo());
        }
      }

      return switch (key) {
        'debtors' || 'creditors' => AgedPage(api: api, door: found, owe: key == 'creditors', from: 'Back'),
        'people' || 'customers' || 'suppliers' || 'leads' || 'cases' => room(rooms.people),
        'quotes' || 'path' => room(rooms.quotes),
        'marketing' => room(rooms.marketing),
        'jobs' || 'jobs_now' || 'week' || 'off' || 'assets' => room(rooms.jobs),
        'invoices' || 'bills' || 'expenses' || 'payments' || 'credits' => room(rooms.money),
        'the_bank' => RoomPage(name: 'The bank', from: 'Back', tabs: [RoomTab('the_bank', 'The bank', (_) => BankRoom(api: api))]),
        'the_books' => RoomPage(name: 'The books', from: 'Back', tabs: [RoomTab('the_books', 'The books', (_) => BooksRoom(api: api))]),
        'insights' => _insight(api, found, 'Back'),
        'weather' => Builder(builder: (c) => WeatherPage(api: api, onPlace: () => push(c, _details(api)), onWeek: () => push(c, rooms.jobs(api, RoomWays(find: () {}, start: 'week'))))),
        'same_sort' => SameSortPage(api: api),
        'stock_now' || 'items' || 'orders' || 'deliveries' => room(rooms.stock),
        'inbox' => room(rooms.inbox),
        'papers' => Builder(builder: (c) => PapersPage(api: api, onOpen: (kind, id) => record(c, kind, id))),
        'calendar' when api is CalendarApi => Builder(builder: (c) => CalendarPage(api: api as CalendarApi, onOpen: (e) => entry(c, e))),
        'to_do' when api is RemindersApi => todo(),
        'approve' => ApprovalsPage(api: api),
        'attention' => room(rooms.attention),
        'settings' => room(rooms.settings),
        'business_card' => CardScreen(api: api, details: (_) => _details(api)),
        'business_details' => _details(api),
        'links' => RoomPage(name: 'Links you sent', from: 'Back', tabs: [RoomTab('links', 'Links you sent', (_) => SharedLinks(api: api))]),
        'find' when api is FinderApi => find(),
        _ => null,
      };
    };

/// Every room behind Everything. There is no other list of the app's pages: what is not reached from here, from Find or from Home cannot be reached at all.
OfficeRooms officeRooms(EngineApi api, {required DailySummary summary, PushNews? news, required VoidCallback onSignOut}) {
  final door = foundDoorFor(api);
  Widget addList(BuildContext _) => RoomPage(name: 'Add a list', from: 'Back', tabs: [RoomTab('import', 'Add a list', (_) => ImportPage(api: api))]);
  void open(BuildContext c, WidgetBuilder page) => Navigator.of(c).push(MaterialPageRoute<void>(builder: page));
  return OfficeRooms(
    people: (a, ways) => PeoplePage(api: a, door: door, addList: addList, start: ways.start),
    quotes: (a, _) => QuotesPage(api: a, door: door, post: (id) => ShowWorkPage(api: a, jobId: id)),
    marketing: (a, _) => MarketingPage(api: a, post: (id) => ShowWorkPage(api: a, jobId: id)),
    jobs: (a, ways) => JobsPage(api: a, door: door, start: ways.start),
    money: (a, ways) => MoneyPage(api: a, door: door, onFind: ways.find, start: ways.start, insight: (_) => _insight(a, door, 'Money')),
    stock: (a, ways) => StockRoomPage(api: a, door: door, onCount: ways.count, start: ways.start),
    inbox: (a, _) => RoomPage(name: 'Inbox', tabs: [
      RoomTab('inbox', 'Inbox', (_) => InboxRoom(api: a), all: (_) => FoundScroll(api: a, door: door, kind: 'messages', box: 'A name or a word in the message', empty: 'No messages yet.'), allWords: 'Look through every message'),
    ]),
    attention: (a, _) => RoomPage(name: 'What needs attention', tabs: [
      RoomTab('attention', 'Now', (c) => AttentionRoom(api: a, onImport: () => open(c, addList), onCard: () => open(c, (_) => CardScreen(api: a, details: (_) => _details(a))), onOpen: (i) => open(c, (_) => i.kind == 'material_short' ? ShortPage(api: a) : i.kind == 'work_show' ? ShowWorkPage(api: a, jobId: i.refId!) : i.refKind == 'after_yes' ? homeDoor(a)('after_yes', i.refId!)! : door(FoundRecord(kind: i.refKind!, id: i.refId!, title: i.title))))),
      RoomTab('review', 'Review my business', (_) => ReviewRoom(api: a)),
    ]),
    settings: (a, _) => SettingsPage(api: a, summary: summary, news: news, baseUrl: officeApiBase, onSignOut: onSignOut, entries: [
      SettingsEntry('Your business details', (_) => BusinessDetailsPage(api: a), note: 'Name, address, where it is on the map, VAT'),
      SettingsEntry('Where customers pay', (_) => PayAccountsPage(api: a), note: 'Bank accounts, and which papers show them'),
      SettingsEntry('Logo and documents', (_) => StationeryRoom(api: a), note: 'How your quotes and invoices look'),
      SettingsEntry('Your business card', (_) => CardPage(api: a, details: (_) => _details(a)), note: 'A page to send instead of a paper card'),
      SettingsEntry('Links you sent', (_) => SharedLinks(api: a), note: 'Who opened them, and stopping one'),
      SettingsEntry('Your team', (_) => TeamPage(api: a)),
      SettingsEntry('Memory', (_) => MemoryRoom(api: a), note: 'What The Office remembers'),
      SettingsEntry('Your words', (_) => GlossaryPage(api: a)),
      if (a is FaultsApi) SettingsEntry('Reported faults', (_) => FaultsList(api: a as FaultsApi), note: 'What is wrong, and how far it is'),
      SettingsEntry('Your backup', (_) => BackupPage(api: a), note: 'Is everything copied and working'),
      SettingsEntry('What you can say', (_) => TryItPage(api: a)),
      SettingsEntry('Add a list', (_) => ImportPage(api: a), note: 'Customers, suppliers, products'),
    ]),
  );
}
