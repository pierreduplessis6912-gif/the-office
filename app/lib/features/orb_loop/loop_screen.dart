// The orb loop as one screen: home, speak, answer, and the way into approvals and the embers' lists. It composes the pieces and holds no logic of its own (that is loop_controller.dart); the engine is reached only through the EngineApi it is given.
import 'dart:async';

import 'package:flutter/material.dart';

import '../../core/motion.dart';
import '../../core/office_theme.dart';
import '../../core/orb_answer.dart' show GoDoor, OrbGo;
import '../../core/page_scope.dart';
import '../../core/ui/approval_here.dart';
import '../../core/ui/calendar_page.dart';
import '../../core/ui/count_page.dart';
import '../../core/ui/found_list.dart' show FoundDoor;
import '../../core/ui/office_rooms.dart';
import '../../core/ui/papers_page.dart';
import '../../core/ui/rooms_page.dart';
import '../../core/ui/stock_page.dart';
import '../../core/ui/todo_page.dart';
import '../../data/calendar.dart';
import '../../data/count_plan.dart';
import '../../data/finder.dart' show FoundRecord;
import '../../data/findings.dart' show parseFindings;
import '../../data/orb_asker.dart';
import '../../data/papers.dart';
import '../../data/phone_alerts.dart';
import '../../data/phone_calendar.dart';
import '../../data/push_news.dart';
import '../../data/reminders.dart';
import '../../data/stock.dart';
import '../../data/speech_input.dart';
import '../../core/voice_mode.dart';
import '../../engine/assistant_model.dart' show AttentionEntry, HeldAction, JobEntry, heldHeading, parseAttention, parseHeldList, parseJobList;
import '../../data/reminder_offer.dart';
import '../../engine/engine_api.dart';
import '../../engine/print_button.dart' show openPrinted, sendLetter;
import '../../data/weather.dart';
import 'answer_screen.dart';
import 'approvals_page.dart';
import 'embers.dart';
import 'home_view.dart';
import '../../core/ui/items_page.dart';
import 'loop_controller.dart';
import 'thinking_view.dart';
import 'yes_card.dart';

class LoopScreen extends StatefulWidget {
  const LoopScreen({super.key, required this.api, this.rooms, this.speech, this.voice, this.alerts, this.phoneCalendar, this.record, this.found, this.find, this.go, this.news});

  /// What the phone was told while this app was closed, or is told while it is open; null where there is none (tests, the web).
  final PushNews? news;

  /// The page the person asked to have opened, by its key or its record; given by the app's joining file.
  final GoDoor? go;
  final EngineApi api;

  /// The rooms behind Everything, handed in by the app (a feature may not import another feature). Null: only the ones this screen has itself.
  final OfficeRooms? rooms;

  /// Find, handed in the same way.
  final Widget Function(EngineApi api)? find;

  /// The page for one record (kind, id), or null when there is none; given by the app's joining file. Without it, a calendar entry's button goes to Everything.
  final Widget? Function(String kind, int id)? record;

  /// The page of anything an answer names; given by the app's joining file. Null: the lines of an answer are only read.
  final FoundDoor? found;

  /// Null where there is no microphone (the person types).
  final SpeechInput? speech;

  /// Voice mode; null where the phone has no voice.
  final VoiceMode? voice;

  /// The phone's alarm clock for reminders that have a time; null where there is none (tests, the web).
  final PhoneAlerts? alerts;

  /// The phone's own calendar app, for reminders with a time; null where there is none (tests, the web).
  final PhoneCalendar? phoneCalendar;

  @override
  State<LoopScreen> createState() => _LoopScreenState();
}

class _LoopScreenState extends State<LoopScreen> with WidgetsBindingObserver {
  List<StreamSubscription<News>> _news = const <StreamSubscription<News>>[];
  late final LoopController _c = LoopController(loadEmbers: _loadEmbers, ask: OrbAsker.forBusiness(widget.api).ask, speech: widget.speech, voice: widget.voice, onGo: _goTo);
  List<AttentionEntry> _attention = <AttentionEntry>[], _said = <AttentionEntry>[];
  TodayFacts _facts = const TodayFacts();
  final ValueNotifier<bool> _typing = ValueNotifier<bool>(false);
  PageScopeRegistry? _pages;

  /// The phone's alarms, THEN its calendar, one after the other: each may ask Android for a permission, and Android answers only one such question at a time (asked together, the second came back "not determined").
  Future<void> _phone(List<PlannedAlert> planned) async {
    await widget.phoneCalendar?.reconcile(planned);   // first: its box is answered and done before the alarms' own questions (notifications, then the exact-alarm settings page, which stays open)
    await widget.alerts?.reconcile(planned);
  }

  /// The first thing that stands out, for the line under How is business. Read behind everything else and at most twice an hour: Home never waits for it.
  String? _worth;
  DateTime? _worthAt;
  Future<void> _readWorth() async {
    final now = DateTime.now(), last = _worthAt;
    if (widget.go == null || last != null && now.difference(last) < const Duration(minutes: 30)) return;
    _worthAt = now;
    try {
      final r = await widget.api.read('/engine/insight/worth-knowing');
      _worth = parseFindings(r.status, r.body).firstOrNull?.says;
    } on Object {
      _worthAt = null;
    }
  }

  /// The weather for Today, the same way: behind everything else.
  final ValueNotifier<Weather?> _weather = ValueNotifier<Weather?>(null);
  Future<void> _readSky() async {
    if (widget.go == null) return;
    final w = await readWeather(widget.api);
    if (mounted && w != null) _weather.value = w;
  }

  Future<T?> _try<T>(Future<EngineResponse> Function() ask, T? Function(int status, Object? body) read) async {
    try {
      final r = await ask();
      return read(r.status, r.body);
    } catch (_) {
      return null;
    }
  }

  /// The jobs somebody works on today; null when this person may not see them.
  Future<List<DayJob>?> _jobsToday() async {
    final day = _today(), all = await _try(() => widget.api.read('/engine/jobs?from=$day&to=$day'), parseJobList);
    if (all == null) return null;
    final weekend = DateTime.now().weekday > 5;
    // the days between the first and the last are working days; a first or last day somebody chose always is
    return <DayJob>[
      for (final j in all)
        if (!j.workDone && j.scheduledOn.isNotEmpty && j.scheduledOn.compareTo(day) <= 0 && (j.endsOn.isEmpty ? j.scheduledOn : j.endsOn).compareTo(day) >= 0 && (!weekend || j.weekends || j.scheduledOn == day || j.endsOn == day)) (job: j, what: j.description, who: j.assignee),
      for (final j in all)
        for (final s in j.openSnagList)
          if (s.fixOn == day) (job: j, what: 'Snag: ${s.note}', who: s.fixer ?? j.assignee),   // somebody goes back to fix it
    ];
  }

  Future<List<EmberCount>> _loadEmbers() async {
    final api = widget.api;
    // all of it at once: Today waits for the slowest, not for the sum of them
    final heldLater = _try(api.pending, (s, b) => s == 200 ? parseHeldList(s, b) : null), attentionLater = _try(api.attention, parseAttention), jobsLater = _jobsToday();
    final todoLater = api is RemindersApi ? _try((api as RemindersApi).listReminders, parseReminders) : Future<RemindersData?>.value();
    final held = await heldLater, read = await attentionLater, jobs = await jobsLater, data = await todoLater, attention = read?.items ?? <AttentionEntry>[];
    if (data != null) unawaited(_phone(planAlerts(data.reminders, DateTime.now())));   // the phone's alarms follow the list: whatever was moved, ticked, dropped or added is made right here
    _attention = attention;
    _said = yesesFrom(attention, held);
    final todo = data?.reminders.where((r) => r.open).firstOrNull;
    _facts = TodayFacts(jobs: jobs, said: _said, read: true, unread: held == null || read == null, first: <EmberKind, String>{
      if (held != null && held.isNotEmpty) EmberKind.approve: heldHeading(held.first),
      for (final k in const <EmberKind>[EmberKind.jobs, EmberKind.money, EmberKind.inbox])
        if (itemsFor(k, attention).firstOrNull case final AttentionEntry a) k: a.title,
      if (todo != null) EmberKind.todo: todo.text,
    });
    unawaited(_readWorth());
    unawaited(_readSky());
    return embersFrom(held: held?.length ?? 0, attention: attention, todo: data?.open ?? 0);
  }

  /// Home gives the bar what it does: it is on every page while somebody is signed in, and gone with Home.
  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    _pages = PageScopeHost.of(context);
    _pages?.bar = BarWays(today: () => unawaited(_home()), rooms: _everything, find: widget.find == null ? null : _find, speak: _c.canSpeak ? _c.speak : _type, type: _type, resting: () => _c.phase == LoopPhase.resting);
  }

  void _type() => _typing.value = true;

  /// Back to Today, one page at a time, so a page that asks something first can still ask it.
  Future<void> _home() async {
    final nav = Navigator.of(context), pages = _pages;
    while (pages != null && !pages.atHome && mounted) {
      final before = pages.pagesOpen;
      await nav.maybePop();
      if (pages.pagesOpen >= before) return;
    }
    _c.rest();
  }

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _c.addListener(_barToo);
    _c.refresh();
    final news = widget.news, first = news?.takeFirst();
    if (news != null) _news = <StreamSubscription<News>>[news.tapped.listen(_openNews), news.arrived.listen(_showNews)];
    if (first != null) WidgetsBinding.instance.addPostFrameCallback((_) => _openNews(first));
  }

  void _barToo() => _pages?.barChanged();

  /// Back in the app after something else: a customer may have said yes meanwhile.
  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state != AppLifecycleState.resumed) return;
    _c.refresh();
    unawaited(widget.news?.back());
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    for (final s in _news) {
      unawaited(s.cancel());
    }
    _pages?.bar = null;
    _typing.dispose();
    _weather.dispose();
    _c.dispose();
    super.dispose();
  }

  /// A notification was tapped: the page it is about.
  void _openNews(News n) {
    if (n.open == 'approve') {
      if (mounted) _ember(EmberKind.approve);
      return;
    }
    final page = mounted ? widget.record?.call(n.open, n.id) : null;
    if (page != null) _open(page);
  }

  /// One came while the app is open, on whatever page: Android shows nothing then, so the app says it.
  void _showNews(News n) {
    if (!mounted) return;
    _c.refresh();
    ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(n.title), action: n.open == 'test' ? null : SnackBarAction(label: 'Open', onPressed: () => _openNews(n))));
  }

  Future<void> _open(Widget page) async {
    _c.quiet();
    await Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => page));
    if (mounted) _c.refresh();
  }

  /// The daily count: what to count today; a place's count goes as ONE held stock count, the engine works out the differences.
  void _count() {
    final api = widget.api;
    if (api is CountApi) {
      _open(CountPage(api: api as CountApi, onSend: (place, lines) async {
        final sent = await sendForm(context, widget.api, 'stock.count', <String, Object?>{'locationId': place, 'countedOn': _today(), 'lines': lines}, 'Counted from the Count page');
        return sent.waiting || sent.settled;
      }));
    }
  }

  /// The stock room: every item, what is held and where, and what happened to it.
  void _stock() {
    final api = widget.api;
    if (api is StockApi) _open(StockPage(api: api as StockApi, onCount: api is CountApi ? _count : null));
  }

  String _today() {
    final d = DateTime.now();
    return '${d.year.toString().padLeft(4, '0')}-${d.month.toString().padLeft(2, '0')}-${d.day.toString().padLeft(2, '0')}';
  }

  void _calendar() {
    final api = widget.api;
    if (api is CalendarApi) _open(CalendarPage(api: api as CalendarApi, onOpen: _openEntry));
  }

  /// A calendar entry's button: a reminder goes to To do, an invoice, bill or job to its own page when there is one, anything else to Everything.
  void _openEntry(CalendarEntry e) {
    if (e.kind == CalendarKind.reminder) return _ember(EmberKind.todo);
    final kind = e.refKind, id = e.refId;
    final page = kind == null || id == null ? null : widget.record?.call(kind, id);
    page == null ? _everything() : _open(page);
  }

  /// An attention item's button: the page of the record it is about when there is one, otherwise Everything.
  void _openItem(AttentionEntry i) {
    if (i.kind == 'payment_said' && i.refKind == 'document') return _ember(EmberKind.approve);   // an invoice that came from no quote is confirmed under Approve
    final about = i.kind == 'quote_chosen' ? 'quote' : i.kind == 'quote_won' || i.kind == 'balance_to_invoice' ? 'after_yes' : i.kind == 'material_short' ? 'short' : i.kind == 'work_show' ? 'show' : i.refKind;   // a quote opens where the next step is
    final id = i.refId, page = about == null || id == null ? null : widget.record?.call(about, id);
    page == null ? _everything() : _open(page);
  }

  void _openJob(JobEntry j) {
    final page = widget.record?.call('job', j.id);
    if (page != null) _open(page);
  }

  void _yeses() => _said.length == 1 ? _openItem(_said.single) : _open(ItemsPage(name: 'Quotes', items: _said, onEverything: _everything, onOpen: _openItem));

  /// "Open the debtors page": straight there. False when there is no such page here, and the words are shown instead.
  bool _goTo(OrbGo go) {
    final page = widget.go?.call(go);
    if (page == null || !mounted) return false;
    _open(page);
    return true;
  }

  void _papers() => _open(PapersPage(api: widget.api, onOpen: (kind, id) {
        final page = widget.record?.call(kind, id);
        page == null ? _everything() : _open(page);
      }));

  void _find() => _open(widget.find!(widget.api));

  void _room(RoomBuilder make) => _open(make(widget.api, RoomWays(find: _find, count: widget.api is CountApi ? _count : null)));

  /// Rooms: Find, the six rooms, and what comes in (papers, messages, dates).
  void _everything() {
    final api = widget.api, r = widget.rooms;
    _open(RoomsPage(onFind: widget.find == null ? null : _find, rooms: [
      if (r != null) ...[
        RoomEntry('Jobs', () => _room(r.jobs), icon: Icons.handyman_outlined, note: (_facts.jobs?.isEmpty ?? true) ? 'Now, all of them, who is off' : '${_facts.jobs!.length} today', waits: waitsIn('jobs', _attention)),
        RoomEntry('Quotes', () => _room(r.quotes), icon: Icons.description_outlined, note: 'From quote to paid', waits: waitsIn('quotes', _attention)),
        RoomEntry('Money', () => _room(r.money), icon: Icons.account_balance_wallet_outlined, note: 'Invoices, bills, bank, books', waits: waitsIn('money', _attention)),
        RoomEntry('Stock', () => _room(r.stock), icon: Icons.inventory_2_outlined, note: 'Items, orders, deliveries', waits: waitsIn('stock', _attention)),
        RoomEntry('People', () => _room(r.people), icon: Icons.people_outline, note: 'Customers, suppliers, leads'),
        RoomEntry('Marketing', () => _room(r.marketing), icon: Icons.campaign_outlined, note: 'Finished jobs, posts, who asked', waits: waitsIn('marketing', _attention)),
      ] else if (api is StockApi)
        RoomEntry('Stock', _stock, icon: Icons.inventory_2_outlined, note: 'Levels, history, counts'),
      if (api is PapersApi) RoomEntry('Papers', _papers, icon: Icons.photo_camera_outlined, note: 'A slip, a bill, a delivery note'),
      if (widget.go != null && r != null) RoomEntry('How is business', () => _goTo(const OrbGo.room('insights', 'How is business')), icon: Icons.show_chart, note: _worth ?? 'What you keep, and why'),
      if (r != null) RoomEntry('Inbox', () => _room(r.inbox), icon: Icons.mail_outline, note: 'Every message that came in', waits: waitsIn('inbox', _attention)),
      if (api is CalendarApi) RoomEntry('Calendar', _calendar),
      if (api is RemindersApi) RoomEntry('To do', () => _ember(EmberKind.todo)),
      RoomEntry('To approve', () => _ember(EmberKind.approve)),
      if (r != null) RoomEntry('What needs attention', () => _room(r.attention)),
      if (r != null) RoomEntry('Settings', () => _room(r.settings)),
    ]));
  }

  /// A reminder the engine offered for an item: added at once (direct, undoable on the To do page), then the count and the phone's alerts are read again.
  Future<bool> _remind(ReminderOffer offer) async {
    final api = widget.api as RemindersApi;
    final r = await api.addReminders(<Map<String, Object?>>[offer.item], said: offer.text);
    final ok = r.status == 200;
    if (ok) _c.refresh();
    return ok;
  }

  void _ember(EmberKind kind) {
    if (kind == EmberKind.approve) {
      _open(ApprovalsPage(api: widget.api));
    } else if (kind == EmberKind.todo) {
      final api = widget.api;
      if (api is RemindersApi) _open(TodoPage(api: api as RemindersApi, phoneNote: widget.phoneCalendar == null ? null : () => widget.phoneCalendar!.note, onCalendar: api is CalendarApi ? _calendar : null));
    } else {
      final api = widget.api;
      final r = widget.rooms, room = r == null ? null : switch (kind) { EmberKind.money => r.money, EmberKind.jobs => r.jobs, _ => r.inbox };
      _open(ItemsPage(name: emberNames[kind]!, items: itemsFor(kind, _attention), onEverything: room == null ? _everything : () => _room(room), everythingWords: room == null ? 'Open the rooms' : 'Open the whole ${emberNames[kind]} room', onRemind: api is RemindersApi ? _remind : null, onOpen: _openItem));
    }
  }

  Widget _screen() {
    switch (_c.phase) {
      case LoopPhase.resting:
        return HomeView(key: const ValueKey('home'), embers: _c.embers, facts: _facts, typing: _typing, onEmber: _ember, onType: _c.type, onRefresh: _c.refresh, onSaid: _yeses, onJob: _openJob, weather: _weather, onWeather: () => _goTo(const OrbGo.room('weather', 'the weather')));
      case LoopPhase.listening:
      case LoopPhase.thinking:
        return ListeningView(key: const ValueKey('listening'), thinking: _c.phase == LoopPhase.thinking, heard: _c.heard, onOrb: _c.speak, mic: _c.speech, voice: _c.voice);
      case LoopPhase.answer:
        return AnswerScreen(key: ValueKey(_c.answer), answer: _c.answer!, asked: _c.heard, voice: _c.voice, mic: _c.speech, listening: _c.again, onVoice: _c.sayIt, onPick: _c.pick, onAgain: _c.canSpeak ? _c.speak : _c.rest, onDone: _c.rest, onOpen: widget.found == null ? null : (row) => _open(widget.found!(FoundRecord(kind: row.open!.kind, id: row.open!.id, title: row.label))), onSee: widget.go == null ? null : _goTo, onPrint: (ask) => openPrinted(context, widget.api, ask), onSend: (letter, message, {required copy}) => sendLetter(widget.api, letter, message, copy: copy));
      case LoopPhase.unclear:
        return UnclearView(key: const ValueKey('unclear'), canSpeak: _c.canSpeak, onTryAgain: _c.speak, onBack: _c.rest, why: _c.why, kept: _c.lost ? _c.heard : null, onSendAgain: _c.sendAgain, onType: _c.deaf ? _c.type : null);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: OfficeColors.daylight,
      body: ListenableBuilder(
        listenable: _c,
        builder: (context, _) => AnimatedSwitcher(
          duration: OfficeMotion.of(context, OfficeMotion.fade),
          switchInCurve: OfficeMotion.curve,
          child: _screen(),
        ),
      ),
    );
  }
}
