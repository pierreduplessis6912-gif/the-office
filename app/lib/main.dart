import 'dart:async';
import 'dart:convert';
import 'dart:math' as math;
import 'dart:ui' as ui;

import 'package:file_picker/file_picker.dart';
import 'package:flutter/foundation.dart' show kIsWeb;
import 'package:flutter/material.dart';
import 'package:flutter/services.dart' show Clipboard, ClipboardData;
import 'package:flutter_animate/flutter_animate.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_web_auth_2/flutter_web_auth_2.dart';
import 'package:google_fonts/google_fonts.dart';
import 'package:http/http.dart' as http;
import 'package:flutter_native_calendar/native_calendar.dart';
import 'package:http_parser/http_parser.dart';
import 'package:image_picker/image_picker.dart';

import 'access_guard.dart';
import 'accessibility.dart';
import 'analysis_model.dart';
import 'workspace_context.dart';
import 'core/pkce.dart';
import 'history_model.dart';
import 'mcp_keys_model.dart';
import 'mcp_created_model.dart';
import 'customer_contact_model.dart';
import 'engine/engine_live_home.dart';
import 'engine/engine_mode.dart';
import 'engine/voice_recorder.dart';
import 'engine/voice_player.dart';
import 'engine/voice_player_device.dart';
import 'engine/voice_recorder_device.dart';
import 'plans_link.dart';
import 'refusal_view.dart';
import 'reply_envelope.dart';
import 'package:speech_to_text/speech_recognition_result.dart';
import 'package:speech_to_text/speech_to_text.dart' as stt;
import 'package:url_launcher/url_launcher.dart';

import 'runtime/office_clock.dart';
import 'features/orb/orb_overlay.dart';
import 'runtime/office_room.dart';
import 'runtime/office_state.dart';
import 'runtime/word_field.dart';

/// The one thing every future client (Flutter, PWA, desktop) points at.
/// Changing this one line is the entire cost of a future domain swap.
// A STAGING build may point somewhere else (--dart-define=OFFICE_API_BASE=...): the staging web view (staging.yml, mode web-preview) does. Every production build leaves it unset and gets the line above's address.
const officeApiBase = String.fromEnvironment('OFFICE_API_BASE', defaultValue: 'https://office.websitehub.co.za');

// A refusal the server has explained in its own words. A daily usage limit answers 429 with a plain-language "error" (and "capped": true), so the app shows THAT instead of "Something went wrong (429)".
// Returns null for every other status, so every other failure keeps exactly the wording it had.
String? _serverReason(http.Response response) {
  if (response.statusCode != 429) return null;
  try {
    final data = jsonDecode(response.body);
    if (data is Map<String, dynamic>) {
      final error = data['error'];
      if (error is String && error.trim().isNotEmpty) return error.trim();
    }
  } catch (_) {
    // not JSON: fall through to the plain wording below
  }
  return 'Too many requests right now. Please try again later.';
}

// Real, new, per direct instruction — stage 2. Every PDF link now
// requires a signature the server checks against its own exact path;
// launchUrl opens an external browser tab that carries no session at
// all, so a raw, unsigned path (what every call site used to build
// directly) would just get refused. This fetches a freshly signed one
// first, through the normal, already-authenticated API call, then
// opens that instead — the one real change every existing "View X"
// tap needed once the server side stopped trusting a bare path.
// Real, new, per direct instruction: a real, practical fix for a real
// gap -- the server has had a genuine idempotency mechanism since
// 2026-07-15, but no client anywhere ever sent the key, so it had been
// sitting completely dormant in production. The real design choice,
// matching how Stripe and most payment systems handle exactly this
// problem: content plus a short, rounded time window, not content
// alone and not a pure random value. The same words sent again within
// the same 30-second window are almost certainly an accidental resend
// (the user saw what looked like a failure and panicked); the same
// words sent again minutes later are almost certainly a second,
// genuine, intentional action -- a real second job for the same
// customer, say -- and correctly get a different key, so they are
// never silently swallowed as a duplicate. The one honest edge case:
// something sent right at the boundary of a window could straddle two
// buckets and slip through uncaught -- an accepted, deliberate
// tradeoff, since a real accidental resend happens within a couple of
// seconds, not exactly on an arbitrary boundary.
String _idempotencyKey(String content) {
  final bucket = DateTime.now().millisecondsSinceEpoch ~/ 30000;
  return '$content|$bucket';
}

Future<void> openSignedDocument(String rawPath, Map<String, String> authHeaders) async {
  try {
    final signUri = Uri.parse('$officeApiBase/documents/sign?path=${Uri.encodeQueryComponent(rawPath)}');
    final response = await http.get(signUri, headers: authHeaders);
    if (response.statusCode == 200) {
      final data = jsonDecode(response.body) as Map<String, dynamic>;
      final signedUrl = data['url'] as String?;
      if (signedUrl != null) {
        await launchUrl(Uri.parse(signedUrl), webOnlyWindowName: '_blank');
      }
    }
    // A non-200 here means the role genuinely may not open this
    // document — correctly nothing happens, rather than falling back
    // to the old, unsigned link.
  } catch (_) {
    // Best effort — if the sign call itself fails (offline, etc.),
    // there is no unsigned fallback to reach for; that would defeat
    // the point of requiring a signature at all.
  }
}


// Design tokens — real, decisive rebuild toward
// DESIGN_CONSTITUTION_V2.md, the most architecturally authoritative
// of the three real design documents. "Background: true black. Not
// dark grey. Not warm charcoal." The exact --void/--pulse/--breathe
// palette from ether-manifesto.html, not the earlier charcoal
// prototype's palette. Pulse red is now the dominant, primary color
// — "one large red circle... it is not a button. It is presence."
const _void = Color(0xFF0A0A0B);
// Real, deliberate alias — _charcoal was the background color in the
// old palette; kept as an alias to _void for the same reason as
// _paper above.
const _charcoal = _void;
const _pulse = Color(0xFFE63946);
const _pulseGlow = Color(0x4DE63946); // rgba(230,57,70,0.3)
const _breathe = Color(0xFF2A9D8F);
const _textPrimary = Color(0xFFF5F5F5);
// Real, deliberate alias — _paper was the main text color in the old
// palette; kept as an alias to _textPrimary rather than hunting down
// every one of its many existing usages throughout this file, which
// would risk introducing a mistake for no real benefit.
const _paper = _textPrimary;
const _textSecondary = Color(0xFF8A8A8F);
const _textTertiary = Color(0xFF5A5A5F);
// Kept for now, still used by confirm/reject stamps and the message
// line accents, which step 1 of this rebuild deliberately leaves
// untouched — the guard()'d confirm flow is the single most
// load-bearing piece of the whole app and isn't being touched
// alongside a visual rebuild.
const _muted = _textTertiary;
const _officeAccent = _breathe;
const _stampRed = _pulse;
const _confirmedGreen = _breathe;

// The five embers — real, deterministic magnitude, never urgency or
// judgment. Tasks folds in Snags (both a real, open "thing to do").
// Scheduler folds in Projects (a project is just grouped job scopes).
// Finance stays customer-side (receivables). Suppliers is Expenses,
// broadened to cover everything money-going-out (POs, GRN, supplier
// invoices/payments, Aged Creditors, Consumables Stock). Pending is
// new — the real, direct fulfillment of the original 2026-07-10
// "actions needed" ember concept, never actually wired into a UI
// until now.
const _emberAmber = Color(0xFFE8871E); // Tasks + Snags
const _emberBlue = Color(0xFF4A7FC1); // Scheduler + Projects
const _emberRed = Color(0xFFC4432B); // Finance
const _emberPurple = Color(0xFF7A5FB8); // Suppliers
const _emberSage = Color(0xFF5C7A5C); // Pending

// Real, honest status colors for Finance's badges, matching the
// agreed mockup exactly - distinct from the ember palette above,
// since these describe a record's state, not which module it's in.
const _statusPaid = Color(0xFF5C8A6B);
const _statusPending = Color(0xFFB8935A);

// Every request the app makes goes through ONE shared client that notices when the server says this business's access has ended (lib/access_guard.dart). It is installed with runWithClient, so none of the call sites changed.
final GlobalKey<NavigatorState> _rootNavigator = GlobalKey<NavigatorState>();

void main() {
  voicePlayerFactory = () => DeviceVoicePlayer();
  final shared = http.Client(); // the platform's own client, made once and kept for the life of the app
  accessSignal.onEnded = () {
    const FlutterSecureStorage().delete(key: 'session_token'); // the session the server has refused is not kept
  };
  http.runWithClient(() => runApp(const OfficeApp()), () => AccessAwareClient(shared, accessSignal));
}

class OfficeApp extends StatelessWidget {
  const OfficeApp({super.key});

  @override
  Widget build(BuildContext context) {
    final base = ThemeData.dark();
    return MaterialApp(
      title: 'The Office',
      // The persistent orb (features/orb): drawn only on a page that has told it what it is (an invoice, a customer, a job), so the sign-in and every other screen are unchanged.
      builder: (context, child) => OrbOverlay(child: child ?? const SizedBox.shrink()),
      theme: ThemeData(
        useMaterial3: true,
        scaffoldBackgroundColor: _void,
        colorScheme: ColorScheme.fromSeed(
          seedColor: _pulse,
          brightness: Brightness.dark,
        ).copyWith(surface: _void),
        textTheme: GoogleFonts.workSansTextTheme(base.textTheme).apply(
          bodyColor: _textPrimary,
          displayColor: _textPrimary,
        ),
        appBarTheme: AppBarTheme(
          backgroundColor: _void,
          foregroundColor: _textPrimary,
          elevation: 0,
          scrolledUnderElevation: 0,
          titleTextStyle: GoogleFonts.ibmPlexMono(
            color: _textPrimary,
            fontWeight: FontWeight.w600,
            fontSize: 19,
            letterSpacing: 1.8,
          ),
        ),
        drawerTheme: const DrawerThemeData(backgroundColor: _void),
        popupMenuTheme: PopupMenuThemeData(
          color: _charcoal,
          textStyle: GoogleFonts.workSans(color: _paper, fontSize: 14),
        ),
      ),
      navigatorKey: _rootNavigator,
      home: AccessGate(signal: accessSignal, navigatorKey: _rootNavigator, child: const OfficeHome()),
    );
  }
}

enum MessageRole { user, office, status }

enum PendingStatus { pending, confirmed, rejected }

// A single guard()-held item riding on a message — a payment, an
// invoice, a quotation, a structured fact. A message can carry more
// than one (e.g. a quotation AND an address, both awaiting separate
// confirmation), so this lives as a list, not a single flag.
// Real, new model, per direct instruction: the raw candidate list for
// a genuinely multi-candidate ambiguous_person hold — real data now,
// not names trapped inside a prose sentence.
class PendingCandidate {
  final int id;
  final String name;
  const PendingCandidate({required this.id, required this.name});
}

// Real, new model, per direct instruction: one real, changed field on
// a job_scope_amendment hold — a label a person recognizes and the
// actual typed value, not a raw id. This is what tap-to-edit operates
// on.
class PendingChange {
  final String field;
  final String label;
  final String displayValue;
  const PendingChange({required this.field, required this.label, required this.displayValue});
}

class PendingItem {
  final int id;
  PendingStatus status;
  bool busy;
  // Only set once confirmed, and only for invoice/quotation confirms
  // — the backend has always returned this, nothing on the client
  // ever did anything with it until now.
  String? pdfUrl;
  // Real, new field: populated only for a genuinely multi-candidate
  // ambiguous_person hold. Empty for every other pending item.
  final List<PendingCandidate> candidates;
  // Real, new field, per direct instruction: the real pending_actions
  // type string (e.g. "job_scope_amendment", "ambiguous_person",
  // "invoice"). Used to grade the confirm/reject gesture by real
  // stakes — see _requiresHold below.
  final String? type;
  // Real, new field: populated only for job_scope_amendment — the
  // real, human-readable changed fields, tappable to edit in place.
  final List<PendingChange> changes;
  PendingItem({
    required this.id,
    this.status = PendingStatus.pending,
    this.busy = false,
    this.pdfUrl,
    this.candidates = const [],
    this.type,
    this.changes = const [],
  });
}

class ChatMessage {
  final String id;
  MessageRole role;
  String text;
  List<PendingItem> pendingItems;
  List<EnvelopeRefusal> refusals; // front-end slice 12: what the server refused because of the person's role, in structure (empty for an ordinary reply)
  bool refusalWhole; // true when the WHOLE reply is a refusal (otherwise the refusals are parts withheld inside a real answer)
  ChatMessage({
    required this.id,
    required this.role,
    required this.text,
    List<PendingItem>? pendingItems,
    this.refusals = const <EnvelopeRefusal>[],
    this.refusalWhole = false,
  }) : pendingItems = pendingItems ?? [];
}

// The five real ember counts, plus the real, raw docket data behind
// each one — cached here so tapping an ember shows real detail
// without a separate round trip, since it was already fetched to
// compute the count in the first place.
class EmberCounts {
  int tasks;
  int scheduler;
  int finance;
  int suppliers;
  int pending;
  List<dynamic> tasksData = [];
  List<dynamic> snagsData = [];
  List<dynamic> schedulerData = [];
  List<dynamic> financeData = [];
  List<dynamic> expensesData = [];
  List<dynamic> creditorsData = [];
  List<dynamic> pendingData = [];
  EmberCounts({this.tasks = 0, this.scheduler = 0, this.finance = 0, this.suppliers = 0, this.pending = 0});

  // Real bug fix, found live: counts default to zero before the real
  // first fetch completes, which made the app briefly claim "all
  // clear" (the green sigh state) on every launch — a false positive
  // during a genuine loading gap, not a real answer. hasLoaded folds
  // directly into allClear itself so this can never be claimed until
  // the app has actually checked.
  bool hasLoaded = false;

  // Real feature 2026-07-27 — the sigh state (Ether manifesto, "the
  // sigh is the metric"). True only when every real count is
  // genuinely zero AND the app has actually loaded real data to know
  // that — never inferred, never a default-value false positive.
  bool get allClear => hasLoaded && tasks == 0 && scheduler == 0 && finance == 0 && suppliers == 0 && pending == 0;
}

class OfficeHome extends StatefulWidget {
  const OfficeHome({super.key});

  @override
  State<OfficeHome> createState() => _OfficeHomeState();
}

class _OfficeHomeState extends State<OfficeHome> with TickerProviderStateMixin {
  // Real feature 2026-08-06 — replaces the old record-audio-then-
  // upload-then-server-transcribe pipeline entirely. Android does not
  // support recording raw audio while on-device speech recognition is
  // active at the same time (confirmed against the plugin's own
  // documentation, not assumed) — so this is the actual, authoritative
  // transcript now, the same as typed text, not a preview layered on
  // top of a separate audio upload.
  final _speech = stt.SpeechToText();
  String _lastPartialTranscript = '';
  // Real fix for a real, confirmed bug, found live tonight through
  // direct testing: the on-device recognizer can revise an earlier
  // guess mid-utterance rather than extend it (see _onSpeechResult's
  // own comment on this below), silently replacing an already-correct,
  // complete transcript with a shorter one moments before it locks in
  // and sends — confirmed by three separate real messages tonight all
  // arriving at the server as just their trailing clause ("on Friday"
  // twice, identically, for the same sentence spoken twice). Tracked
  // separately from _lastPartialTranscript, which only ever reflects
  // the CURRENT guess, so the longest thing the recognizer actually
  // produced this utterance is never lost to a later, shorter revision.
  String _longestTranscript = '';
  bool _finalizedThisUtterance = false;
  final _textController = TextEditingController();
  final _scrollController = ScrollController();
  final _imagePicker = ImagePicker();

  // The Office Runtime - real, foundational pieces per
  // OFFICE_RUNTIME_V1.md. _officeState is the single source of truth
  // for what the app is doing; _clock is the single, shared timing
  // source real systems will migrate onto. Neither replaces existing
  // behavior yet on its own - this is the first, bounded wiring step,
  // not the full migration.
  final _officeState = OfficeStateMachine();
  late final OfficeClock _clock;
  // Front-end slice 7: the analysis workspace is a sheet on the home screen itself (not a modal room), so the orb stays on screen and usable.
  bool _analysisOpen = false;
  // Front-end slice 8: what the app can truthfully say is on screen right now (set by the analysis sheet only while it shows a loaded analysis).
  WorkspaceContext? _viewing;

  // Phase 1 of the Word Field System (see runtime/word_field.dart) —
  // built against _officeState.events, the real, first thing to
  // consume it. Doesn't replace _messages/the ledger below; a purely
  // additive animation layered on top of it.
  late final WordFieldController _wordField;

  bool _isRecording = false;
  // Real orb rebuild, Stage 0, 2026-08-07 — off by default. The
  // proven Container orb stays the real experience; this only shows
  // when explicitly toggled from the more-menu, purely to verify the
  // shader pipeline on the real device before Stage 1 begins.
  // Real orb rebuild, Stage 1, 2026-08-07 — the real material, still
  // off by default. Loaded once at app level (not per-widget-mount)
  // since it's a real, shared resource the orb needs for the whole
  // session, not a one-off test. Null until _loadStage1Shader()
  // finishes; _TalkArea falls back to the proven old orb whenever
  // it's null, toggle or not.
  ui.FragmentShader? _stage1Shader;
  bool _useShaderOrb = true;
  // The embers, rebuilt, 2026-08-08 — same feature-flag discipline,
  // one shared compiled program (five embers each derive their own
  // independent shader instance from it via .fragmentShader(), rather
  // than each loading and compiling the asset separately).
  ui.FragmentProgram? _emberTearProgram;
  bool _useTearEmbers = false;
  bool _isWriteMode = false;
  int _idCounter = 0;

  // Real feature 2026-07-26 — empty by default, no hardcoded seed
  // message. "Empty screen is relief" (Constitution Principle 25) —
  // the app should start genuinely empty, not with a pre-written
  // greeting standing in for it.
  final List<ChatMessage> _messages = [];
  // The void stays a void — at most one office message is ever
  // visible at a time, via _ActiveResponse below. _messages itself
  // keeps accumulating everything, unseen, purely as real
  // conversational memory for _recentHistory().
  String? _activeMessageId;

  final EmberCounts _embers = EmberCounts();

  // Real feature 2026-07-28 — the one-time entrance moment: "the
  // logo... animate it once. When the Office opens. Then let it
  // become still. Almost like opening the door to a quiet room."
  // Fades in, holds briefly, fades out — never seen again this
  // session.
  late final AnimationController _entranceController;
  late final Animation<double> _entranceOpacity;

  // Real feature 2026-07-28 — "the glow is almost there. I'd make it
  // breathe. Not pulse. Breathe. About a 7-10 second cycle. Almost
  // imperceptible. Like a sleeping person." A slow, continuous,
  // subtle intensity cycle on the primary circle's glow.
  // Runtime migration: the orb's breathe cycle no longer drives its
  // own, independent AnimationController - it reads from the shared
  // _clock instead, per OFFICE_RUNTIME_V1.md's "existing systems
  // migrated onto that foundation."

  // Real feature 2026-07-27 — real login, bearer-token based per the
  // deliberate architecture decision: cookies were never going to
  // work reliably for an app-based client (no cookie jar natively,
  // and the wildcard CORS origin blocks credentialed cookie requests
  // on web anyway). flutter_secure_storage uses the platform's real,
  // hardware-backed keystore rather than plain app storage.
  final _secureStorage = const FlutterSecureStorage();
  String? _sessionToken;
  String? _userEmail;
  String? _userRole;
  // Which kind of business the server says this is (engine or legacy), from GET /auth/me. Only an explicit engine answer opens the engine screen; unknown, an older server or a failed read keeps the existing app.
  BusinessMode _businessMode = BusinessMode.unknown;
  // The microphone for the engine screen's voice button: made only when the engine screen is first shown, so a legacy business never loads it.
  VoiceRecorder? _engineVoiceRecorder;
  bool get _isSignedIn => _sessionToken != null;

  @override
  void initState() {
    super.initState();
    _restoreSession();
    _loadEmberCounts();

    _clock = OfficeClock(vsync: this)..start();
    _wordField = WordFieldController(events: _officeState.events);
    _loadStage1Shader();
    _loadEmberTearShader();

    _entranceController = AnimationController(vsync: this, duration: const Duration(milliseconds: 4200));
    _entranceOpacity = TweenSequence<double>([
      TweenSequenceItem(tween: Tween(begin: 0.0, end: 1.0).chain(CurveTween(curve: Curves.easeIn)), weight: 30),
      TweenSequenceItem(tween: ConstantTween(1.0), weight: 25),
      TweenSequenceItem(tween: Tween(begin: 1.0, end: 0.0).chain(CurveTween(curve: Curves.easeOut)), weight: 45),
    ]).animate(_entranceController);
    _entranceController.forward();

    // Real migration: the orb's breathe cycle now reads _clock.elapsedSeconds
    // directly (see _TalkArea below) rather than driving its own,
    // independent AnimationController here.
  }

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    // Reduced motion: the opening fade is skipped (it ends at fully clear), now or if the setting is turned on while it runs.
    if (reducedMotion(context) && _entranceController.isAnimating) _entranceController.value = 1.0;
  }

  @override
  void dispose() {
    _speech.stop();
    _textController.dispose();
    _scrollController.dispose();
    _entranceController.dispose();
    _clock.dispose();
    _officeState.dispose();
    _wordField.dispose();
    super.dispose();
  }

  // Real feature 2026-07-26 — the five embers wired to real, live
  // backend data. Fetched on startup and refreshed after every real
  // action, mirroring the manifesto prototype's own proven pattern.
  // Each ember reports a real, deterministic magnitude — never
  // editorializes, never asserts urgency (DECISIONS.md — "Peter must
  // guide"). Failures are silently ignored per-route rather than
  // shown as an error; a stale or missing count is a minor cosmetic
  // gap, not something worth interrupting Peter over.
  // Real orb rebuild, Stage 1, 2026-08-07 — loads once at startup.
  // Deliberately does not touch _useShaderOrb here; the toggle stays
  // false until explicitly flipped from the more-menu, same
  // feature-flag discipline as Stage 0.
  Future<void> _loadStage1Shader() async {
    try {
      final program = await ui.FragmentProgram.fromAsset('shaders/stage1_orb.frag');
      if (!mounted) return;
      setState(() => _stage1Shader = program.fragmentShader());
    } catch (e, stack) {
      debugPrint('Stage 1 shader load failed: $e\n$stack');
    }
  }

  // The embers, rebuilt, 2026-08-08 — loads the compiled program
  // once; each _EmberTear instance calls .fragmentShader() on this
  // same program to get its own independent uniform state, rather
  // than five separate asset loads and compiles.
  Future<void> _loadEmberTearShader() async {
    try {
      final program = await ui.FragmentProgram.fromAsset('shaders/ember_tear.frag');
      if (!mounted) return;
      setState(() => _emberTearProgram = program);
    } catch (e, stack) {
      debugPrint('Ember tear shader load failed: $e\n$stack');
    }
  }

  Future<void> _loadEmberCounts() async {
    Future<void> safeFetch(String path, void Function(Map<String, dynamic>) onData) async {
      try {
        final response = await http.get(Uri.parse('$officeApiBase$path'), headers: _authHeaders());
        if (response.statusCode == 200) {
          onData(jsonDecode(response.body) as Map<String, dynamic>);
        }
      } catch (_) {
        // Real, deliberate no-op — a stale ember count is a minor
        // cosmetic gap, not worth interrupting Peter with an error.
      }
    }

    await Future.wait([
      safeFetch('/embers/tasks', (data) {
        final tasksList = data['tasks'] as List? ?? [];
        final snags = data['openSnagsCount'] as int? ?? 0;
        setState(() {
          _embers.tasksData = tasksList;
          _embers.tasks = tasksList.length + snags;
        });
      }),
      safeFetch('/embers/scheduler', (data) {
        final scheduledList = data['scheduledToday'] as List? ?? [];
        final projects = data['projectsCount'] as int? ?? 0;
        setState(() {
          _embers.schedulerData = scheduledList;
          _embers.scheduler = scheduledList.length + projects;
        });
      }),
      safeFetch('/embers/finance', (data) {
        final outstandingList = data['outstanding'] as List? ?? [];
        setState(() {
          _embers.financeData = outstandingList;
          _embers.finance = outstandingList.length;
        });
      }),
      safeFetch('/embers/suppliers', (data) {
        final expensesList = data['todaysExpenses'] as List? ?? [];
        final creditorsList = data['agedCreditors'] as List? ?? [];
        setState(() {
          _embers.expensesData = expensesList;
          _embers.creditorsData = creditorsList;
          _embers.suppliers = expensesList.length + creditorsList.length;
        });
      }),
      safeFetch('/embers/pending', (data) {
        final pendingList = data['pending'] as List? ?? [];
        setState(() {
          _embers.pendingData = pendingList;
          _embers.pending = pendingList.length;
        });
      }),
    ]);
    // Real bug fix: only now does the app actually know whether
    // things are clear or not — never claim "all clear" before this
    // point, even if every real count still happens to be zero.
    setState(() => _embers.hasLoaded = true);
  }

  // Real feature 2026-07-27 — checks for a real, previously-stored
  // token on startup and verifies it's still valid against /auth/me,
  // rather than trusting a stored token blindly (it could be expired
  // — real, signed tokens carry a real 30-day expiry).
  Future<void> _restoreSession() async {
    // A staging web build carries a short-lived login for the staging sample business (--dart-define=STAGING_SESSION_TOKEN=..., staging.yml mode web-preview). Empty in every production build, so nothing changes there.
    const stagingToken = String.fromEnvironment('STAGING_SESSION_TOKEN');
    final token = stagingToken.isNotEmpty ? stagingToken : await _secureStorage.read(key: 'session_token');
    if (token == null) return;
    try {
      final response = await http.get(
        Uri.parse('$officeApiBase/auth/me'),
        headers: {'Authorization': 'Bearer $token'},
      );
      if (response.statusCode == 200) {
        final data = jsonDecode(response.body) as Map<String, dynamic>;
        if (data['signedIn'] == true) {
          setState(() {
            _sessionToken = token;
            _userEmail = data['email'] as String?;
            _userRole = data['role'] as String?;
            _businessMode = businessModeFrom(data);
          });
          return;
        }
      }
    } catch (_) {
      // Real, deliberate no-op — treated the same as "not signed in"
      // below; a network hiccup on startup shouldn't be shown as an
      // error, it just means signed-out state until retried.
    }
    // Token was invalid, expired, or unreachable — real, honest
    // cleanup rather than holding onto something that doesn't work.
    await _secureStorage.delete(key: 'session_token');
  }

  // Real feature 2026-07-27 — the real, final-form login flow, now
  // platform-aware. flutter_web_auth_2's web implementation requires
  // landing on the exact same origin the app is running on (its own
  // postMessage security model) — genuinely different from native,
  // which uses the theoffice:// scheme the backend defaults to when
  // no platform/origin is given.
  Future<void> _signIn() async {
    try {
      // The server hands back a short-lived CODE; only this app, holding the secret it made here, can swap it for the session.
      final pkce = Pkce.create();
      var loginUrl = '$officeApiBase/auth/google/login?code_challenge=${pkce.challenge}';
      var callbackScheme = 'theoffice';
      if (kIsWeb) {
        final origin = Uri.base.origin;
        loginUrl += '&platform=web&redirect_origin=${Uri.encodeComponent(origin)}';
        // flutter_web_auth_2's own documented pattern for web: the
        // real redirect lands on an https page (the callback page
        // installed at web/auth-callback.html), not a custom scheme.
        callbackScheme = 'https';
      }
      final result = await FlutterWebAuth2.authenticate(
        url: loginUrl,
        callbackUrlScheme: callbackScheme,
      );
      final uri = Uri.parse(result);
      var token = uri.queryParameters['token'];   // only an older server still answers this way
      var email = uri.queryParameters['email'];
      var role = uri.queryParameters['role'];
      final code = uri.queryParameters['code'];
      if (token == null && code != null) {
        final res = await http.post(
          Uri.parse('$officeApiBase/auth/exchange'),
          headers: {'Content-Type': 'application/json'},
          body: jsonEncode({'code': code, 'code_verifier': pkce.verifier}),
        );
        if (res.statusCode == 200) {
          final body = jsonDecode(res.body) as Map<String, dynamic>;
          token = body['token'] as String?;
          email = (body['email'] as String?) ?? email;
          role = (body['role'] as String?) ?? role;
        }
      }
      if (token == null) {
        _addMessage(MessageRole.office, 'Sign-in did not return a real token — try again.');
        return;
      }
      await _secureStorage.write(key: 'session_token', value: token);
      setState(() {
        _sessionToken = token;
        _userEmail = email;
        _userRole = role;
      });
      _loadBusinessMode();
      _loadEmberCounts();
    } catch (_) {
      _addMessage(MessageRole.office, 'Sign-in was cancelled or failed.');
    }
  }

  // Real, honest note: session tokens are self-contained, signed
  // JWTs with no server-side session store to invalidate — "logout"
  // is genuinely just forgetting the local token, not a real server
  // call. The cookie-clearing /auth/logout route exists for the
  // cookie flow, which this app no longer uses.
  Future<void> _signOut() async {
    await _secureStorage.delete(key: 'session_token');
    setState(() {
      _sessionToken = null;
      _userEmail = null;
      _userRole = null;
      _businessMode = BusinessMode.unknown;
    });
  }

  // After a fresh sign-in the callback carries no mode, so it is asked of the server. Any failure leaves the mode unknown, which is the existing app.
  Future<void> _loadBusinessMode() async {
    final token = _sessionToken;
    if (token == null) return;
    try {
      final response = await http.get(Uri.parse('$officeApiBase/auth/me'), headers: {'Authorization': 'Bearer $token'});
      if (response.statusCode != 200) return;
      final mode = businessModeFrom(jsonDecode(response.body));
      if (mounted && _sessionToken == token) setState(() => _businessMode = mode);
    } catch (_) {
      // unknown mode: the existing app
    }
  }

  // Real feature 2026-07-27 — the one, shared helper every real HTTP
  // call site uses, so the actual bearer-token sending is never
  // duplicated or forgotten at a new call site.
  Map<String, String> _authHeaders([Map<String, String>? extra]) {
    return {if (_sessionToken != null) 'Authorization': 'Bearer $_sessionToken', ...?extra};
  }

  // The owner's subscription (2026-10-20): asks the server for a short-lived signed link to the plans page and opens it in the phone's browser. Every outcome is told to the person in plain words (lib/plans_link.dart).
  Future<void> _openPlans() async {
    final result = await requestPlansLink(apiBase: officeApiBase, headers: _authHeaders());
    if (!mounted) return;
    final url = result.url;
    var message = result.message;
    if (result.outcome == PlansLinkOutcome.ready && url != null) {
      try {
        if (await launchUrl(url, mode: LaunchMode.externalApplication, webOnlyWindowName: '_blank')) return;
      } catch (_) {
        // fall through to the message below
      }
      message = plansCouldNotOpenMessage;
    }
    if (!mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(message)));
  }

  String _newId() => 'msg-${_idCounter++}';

  String _addMessage(MessageRole role, String text) {
    final id = _newId();
    setState(() => _messages.add(ChatMessage(id: id, role: role, text: text)));
    _scrollToEnd();
    // Real state machine wiring, matching _updateMessage below - a
    // real office message just appeared here too, not only via the
    // status-placeholder flow.
    if (role == MessageRole.office) {
      _officeState.transitionTo(OfficeState.responding);
      _officeState.emit(ResponseReceived(text));
      _officeState.transitionTo(OfficeState.idle);
      // Real bug found on-device 2026-08-06: the response used to
      // activate immediately, independent of whatever WordField was
      // still doing — when the backend answered fast, the still-
      // dissolving input words visually collided with the answer
      // crystallizing in on top of them. Clearing here interrupts
      // them cleanly the instant the answer is ready, with one short,
      // deliberate beat before the answer appears — not the words'
      // full natural ~3-4s cycle, which would just add felt latency
      // for no reason.
      _wordField.clear();
      Timer(const Duration(milliseconds: 220), () {
        if (mounted) setState(() => _activeMessageId = id);
      });
    }
    return id;
  }

  void _updateMessage(String id, {MessageRole? role, required String text, List<PendingItem>? pendingItems, ReplyEnvelope? envelope}) {
    final index = _messages.indexWhere((m) => m.id == id);
    if (index == -1) return;
    setState(() {
      if (role != null) _messages[index].role = role;
      _messages[index].text = text;
      if (pendingItems != null) _messages[index].pendingItems = pendingItems;
      if (envelope != null) {
        _messages[index].refusals = envelope.refusals;
        _messages[index].refusalWhole = envelope.isRefusal;
      }
    });
    _scrollToEnd();
    // Real state machine wiring: every flow's actual response (success
    // or error text) passes through here, whichever of the three
    // real flows (text/voice/upload) produced it - the one, real
    // place to transition Responding rather than duplicating this at
    // six separate call sites. Transitions straight back to Idle,
    // since there's no real, ongoing "responding" animation yet to
    // occupy that state over time - honest about what's actually
    // happening rather than lingering in an unused state.
    if (role == MessageRole.office) {
      _officeState.transitionTo(OfficeState.responding);
      _officeState.emit(ResponseReceived(text));
      _officeState.transitionTo(OfficeState.idle);
      // Same real fix as _addMessage above — interrupt any still-
      // dissolving input words the instant the real answer is ready,
      // rather than letting them run their full course and collide
      // with it. This is the actual call site the real voice flow
      // hits, so this is the one that mattered for the reported bug.
      _wordField.clear();
      Timer(const Duration(milliseconds: 220), () {
        if (mounted) setState(() => _activeMessageId = id);
      });
    }
  }

  void _scrollToEnd() {
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!_scrollController.hasClients) return;
      _scrollController.animateTo(
        _scrollController.position.maxScrollExtent,
        duration: const Duration(milliseconds: 200),
        curve: Curves.easeOut,
      );
    });
  }

  // Real, direct feedback: "when Peter finishes talking, there should
  // be about half a second of complete stillness... then one ember
  // glows slightly brighter... no loading indicator, no AI typing,
  // just the fire is working." Replaces the earlier rotating
  // status-text mechanism entirely.
  String? _thinkingEmberId;

  Future<void> _startThinking() async {
    await Future.delayed(const Duration(milliseconds: 500));
    if (!mounted) return;
    const emberIds = ['tasks', 'scheduler', 'finance', 'suppliers', 'pending'];
    final chosen = emberIds[math.Random().nextInt(emberIds.length)];
    setState(() => _thinkingEmberId = chosen);
    _officeState.transitionTo(OfficeState.thinking);
    _officeState.emit(EmberThinkingChanged(chosen));
  }

  void _stopThinking() {
    if (!mounted) return;
    setState(() => _thinkingEmberId = null);
    _officeState.transitionTo(OfficeState.idle);
    _officeState.emit(const EmberThinkingChanged(null));
  }

  // Real, bounded milestone: "tap an Ember, the Orb visibly knows
  // which Ember was tapped and reacts to it." Deliberately just
  // Ember → Orb - no room/route involvement at all. _ignitionEmberId/
  // _ignitionAtSeconds drive both the tapped ember's own brief
  // brighten and the orb's shader-side reaction; _ignitionSeq exists
  // purely to give FilamentOrb's didUpdateWidget a real, reliable
  // change to detect (the color or timestamp alone could coincide
  // with a prior value).
  String? _ignitionEmberId;
  double _ignitionAtSeconds = -1000;
  int _ignitionSeq = 0;

  static const _emberColors = {
    'tasks': _emberAmber,
    'scheduler': _emberBlue,
    'finance': _emberRed,
    'suppliers': _emberPurple,
    'pending': _emberSage,
  };

  // Real, doorway-mechanism support for Finance's new ERP-mode room:
  // attached to both the _EmberTear and _Ember finance instances below
  // (only one is ever actually mounted at a time, per the
  // useTearEmbers toggle) so its real, current screen position can be
  // looked up at tap time regardless of which is active - the same
  // real origin mechanism already proven for People.
  final GlobalKey _financeEmberKey = GlobalKey();

  Offset? _financeEmberOrigin() {
    final box = _financeEmberKey.currentContext?.findRenderObject() as RenderBox?;
    if (box == null || !box.attached) return null;
    final topLeft = box.localToGlobal(Offset.zero);
    return topLeft + Offset(box.size.width / 2, box.size.height / 2);
  }

  // Real, same proven doorway-mechanism support, extended to the
  // remaining four embers - suppliers, scheduling, inventory,
  // pending. Same pattern exactly, no variation.
  final GlobalKey _suppliersEmberKey = GlobalKey();
  final GlobalKey _schedulerEmberKey = GlobalKey();
  final GlobalKey _inventoryEmberKey = GlobalKey();
  final GlobalKey _pendingEmberKey = GlobalKey();
  // Real, sixth ember, per direct instruction: People becomes a real
  // ember with its own room, the same pattern as everything else - no
  // more bubbles/orbs. Reuses _breathe (already established, distinct
  // from all 5 existing ember colors) rather than inventing a new one.
  final GlobalKey _peopleEmberKey = GlobalKey();

  Offset? _emberOrigin(GlobalKey key) {
    final box = key.currentContext?.findRenderObject() as RenderBox?;
    if (box == null || !box.attached) return null;
    final topLeft = box.localToGlobal(Offset.zero);
    return topLeft + Offset(box.size.width / 2, box.size.height / 2);
  }

  // Real, temporary isolation test - not a permanent module. Same
  // proven origin mechanism as Finance, reused on Tasks (which has no
  // real room of its own yet) to open a genuinely minimal, bare room
  // and settle, with certainty, whether the pervasive underline
  // artifact lives in showOfficeRoom itself or somewhere else
  // entirely.
  final GlobalKey _tasksTestEmberKey = GlobalKey();

  Offset? _tasksTestEmberOrigin() {
    final box = _tasksTestEmberKey.currentContext?.findRenderObject() as RenderBox?;
    if (box == null || !box.attached) return null;
    final topLeft = box.localToGlobal(Offset.zero);
    return topLeft + Offset(box.size.width / 2, box.size.height / 2);
  }

  void _reactToEmberTap(String emberId) {
    setState(() {
      _ignitionEmberId = emberId;
      _ignitionAtSeconds = _clock.elapsedSeconds;
      _ignitionSeq++;
    });
  }

  // Real, eased decay (not linear) from the shared clock - 0 the
  // instant it's tapped's sibling, 1 for a brief moment, then a
  // natural ease back down. Matches the shader's own quick-rise,
  // slower-decay curve so the ember and orb settle together.
  double _tapPulseFor(String emberId) {
    if (_ignitionEmberId != emberId) return 0.0;
    final dt = _clock.elapsedSeconds - _ignitionAtSeconds;
    if (dt < 0 || dt > 0.75) return 0.0;
    final rise = Curves.easeOut.transform((dt / 0.15).clamp(0.0, 1.0));
    final decay = 1.0 - Curves.easeIn.transform(((dt - 0.15) / 0.6).clamp(0.0, 1.0));
    return (rise * decay).clamp(0.0, 1.0);
  }

  // The actual fix for the query-rewriting gap: the backend has been
  // able to resolve "her" -> "Jenny" using history since yesterday,
  // but nothing in the app ever sent any history to use. Last 3
  // exchanges (6 messages), skipping status lines — those were never
  // really said by anyone, just narration of waiting.
  List<Map<String, String>> _recentHistory() {
    final real = _messages.where((m) => m.role != MessageRole.status).toList();
    final recent = real.length > 6 ? real.sublist(real.length - 6) : real;
    return recent
        .map((m) => {'role': m.role == MessageRole.user ? 'user' : 'office', 'text': m.text})
        .toList();
  }

  // Front-end slice 4: the reply envelope (ENVELOPE.md) is read, but only to fill a gap. The fields the app has always read decide what is
  // shown; the envelope's held actions are used ONLY when those fields gave nothing (or had a shape the app could not read), so a held action
  // is never silently dropped. It never replaces or adds to what the fields gave, and it grants nothing: confirming and rejecting still go
  // through the pending-action routes, which re-check on every call.
  List<PendingItem> _extractPendingItems(Map<String, dynamic> data) {
    var items = <PendingItem>[];
    try {
      items = _pendingItemsFromFields(data);
    } catch (_) {
      items = <PendingItem>[];
    }
    if (items.isEmpty) {
      final held = ReplyEnvelope.fromReply(data)?.confirmable ?? const <HeldAction>[];
      items = [for (final h in held) PendingItem(id: h.id, type: h.type)];
      if (items.isNotEmpty) _reactToEmberTap('pending');
    }
    return items;
  }

  List<PendingItem> _pendingItemsFromFields(Map<String, dynamic> data) {
    final items = <PendingItem>[];
    final pendingActionId = data['pendingActionId'];
    if (pendingActionId is int) {
      // Real, new parsing, per direct instruction: pendingCandidates
      // only ever applies to the primary pendingActionId, never to
      // factPendingActionId — an ambiguous_person hold is never the
      // fact-note item.
      final rawCandidates = data['pendingCandidates'];
      final candidates = rawCandidates is List
          ? rawCandidates
              .whereType<Map>()
              .map((c) => PendingCandidate(id: c['id'] as int, name: c['name'] as String))
              .toList()
          : const <PendingCandidate>[];
      // Real, new parsing, per direct instruction: same "primary
      // pendingActionId only" rule as candidates above.
      final rawType = data['pendingActionType'];
      final rawChanges = data['pendingChanges'];
      final changes = rawChanges is List
          ? rawChanges
              .whereType<Map>()
              .map((c) => PendingChange(field: c['field'] as String, label: c['label'] as String, displayValue: c['displayValue'] as String))
              .toList()
          : const <PendingChange>[];
      items.add(PendingItem(
        id: pendingActionId,
        candidates: candidates,
        type: rawType is String ? rawType : null,
        changes: changes,
      ));
    }
    final factPendingActionId = data['factPendingActionId'];
    if (factPendingActionId is int) items.add(PendingItem(id: factPendingActionId));
    // Decided by Pierre 2026-10-04: every action waiting for an answer gets its own Confirm and Reject, not only the primary
    // one. The server lists them all, in order and with their types (pendingActions); the primary and the fact note are
    // already added above, so only the others are added here. Before this, an invoice held alongside a job-change question
    // was waiting but could not be answered from the message. A project question and a near-match question are left out:
    // they need a chosen project or person, so a plain Confirm would only be refused, exactly as before.
    final rawPendingActions = data['pendingActions'];
    if (rawPendingActions is List) {
      for (final entry in rawPendingActions) {
        if (entry is! Map) continue;
        final entryId = entry['id'];
        if (entryId is! int) continue;
        if (items.any((i) => i.id == entryId)) continue;
        final entryType = entry['type'];
        if (entryType == 'project_ambiguity' || entryType == 'ambiguous_person') continue;
        items.add(PendingItem(id: entryId, type: entryType is String ? entryType : null));
      }
    }
    // Real, new step, per direct instruction: a genuine pending
    // confirmation now reacts the Orb itself, using the exact same
    // real, proven ignition mechanism already used for ember taps —
    // the 'pending' ember's own sage color (already defined in
    // _emberColors, nothing new to invent) — so the scene itself
    // visibly changes when something needs attention, rather than a
    // box appearing on top of it.
    if (items.isNotEmpty) _reactToEmberTap('pending');
    return items;
  }

  // --- Type mode ---------------------------------------------------

  Future<void> _sendText() async {
    final text = _textController.text.trim();
    if (text.isEmpty) return;
    _textController.clear();

    final history = _recentHistory();
    _addMessage(MessageRole.user, text);
    final statusId = _addMessage(MessageRole.status, '');
    _startThinking();

    try {
      final uri = Uri.parse('$officeApiBase/messages/text');
      final response = await http.post(
        uri,
        headers: _authHeaders({'Content-Type': 'application/json'}),
        body: jsonEncode({'text': text, 'history': history, 'idempotency_key': _idempotencyKey(text), ..._contextEntry()}),
      );
      _stopThinking();

      if (response.statusCode == 200) {
        final data = jsonDecode(response.body) as Map<String, dynamic>;
        final rawMessage = data['message'] as String? ?? 'Done.';
        _updateMessage(
          statusId,
          role: MessageRole.office,
          text: _handlePossibleDashboardMarker(rawMessage, envelope: ReplyEnvelope.fromReply(data)),
          pendingItems: _extractPendingItems(data),
          envelope: ReplyEnvelope.fromReply(data),
        );
        _loadEmberCounts();
      } else {
        _updateMessage(statusId, role: MessageRole.office, text: _serverReason(response) ?? 'Something went wrong (${response.statusCode}).');
      }
    } catch (_) {
      _stopThinking();
      _updateMessage(statusId, role: MessageRole.office, text: 'Could not reach the Office — check connection.');
    }
  }

  // --- Talk mode -----------------------------------------------------

  Future<void> _toggleRecording() async {
    try {
      if (_isRecording) {
        await _speech.stop();
        setState(() => _isRecording = false);
        _officeState.transitionTo(OfficeState.idle);
        // Real robustness, not just the happy path: send whatever was
        // actually heard the moment Peter explicitly taps to stop,
        // rather than depending entirely on the plugin's own stop()
        // call reliably delivering one more onResult callback first.
        // _finalizedThisUtterance still guards against a genuine
        // double-send if that callback does also arrive.
        if (!_finalizedThisUtterance && _lastPartialTranscript.trim().isNotEmpty) {
          _finalizedThisUtterance = true;
          // Same real fix as _onSpeechResult's final-result path above
          // — see _longestTranscript's declaration comment. A manual
          // stop-tap can land right after a late, shorter revision too.
          final best = _longestTranscript.trim().length > _lastPartialTranscript.trim().length
              ? _longestTranscript.trim()
              : _lastPartialTranscript.trim();
          _sendRecognizedText(best);
        }
        return;
      }

      // initialize() only needs to run once per real session per the
      // plugin's own docs, and repeat calls are safe no-ops — calling
      // it every tap avoids needing a second piece of state just to
      // track whether it already ran once this session.
      final available = await _speech.initialize(
        onStatus: _onSpeechStatus,
        onError: _onSpeechError,
      );
      if (!available) {
        _addMessage(MessageRole.office, 'Speech recognition permission denied or unavailable.');
        return;
      }

      _lastPartialTranscript = '';
      _longestTranscript = '';
      _finalizedThisUtterance = false;
      _wordField.clear();
      setState(() => _isRecording = true);
      _officeState.transitionTo(OfficeState.listening);
      await _speech.listen(
        onResult: _onSpeechResult,
        listenFor: const Duration(seconds: 30),
        pauseFor: const Duration(seconds: 5),
      );
    } catch (e, stack) {
      // Surface the real error instead of failing silently — this is
      // a diagnostic addition specifically to find out what's actually
      // breaking on web, not a permanent behavior.
      setState(() => _isRecording = false);
      _officeState.transitionTo(OfficeState.idle);
      _addMessage(MessageRole.office, 'Mic error: $e');
      debugPrint('Mic error: $e\n$stack');
    }
  }

  // Real feature 2026-08-06 — words reach the void the instant the
  // on-device recognizer produces them, not after a full record-then-
  // upload-then-transcribe round trip. Only the delta since the last
  // callback gets emitted as a new WordSpoken event, so each new word
  // gets its own real appear-and-dissolve cycle as it's actually
  // recognized, rather than re-spawning the whole growing sentence
  // from scratch on every callback.
  void _onSpeechResult(SpeechRecognitionResult result) {
    final full = result.recognizedWords;
    // Real fix, tracked unconditionally on every callback, not just
    // ones that differ from the last — see _longestTranscript's own
    // declaration comment for the confirmed real bug this defends
    // against.
    if (full.length > _longestTranscript.length) _longestTranscript = full;
    if (full.isNotEmpty && full != _lastPartialTranscript) {
      if (full.length > _lastPartialTranscript.length && full.startsWith(_lastPartialTranscript)) {
        final delta = full.substring(_lastPartialTranscript.length).trim();
        if (delta.isNotEmpty) _officeState.emit(WordSpoken(delta));
      } else {
        // The recognizer revised an earlier guess rather than simply
        // extending it — real and common with live STT. Simplest
        // honest response: clear and show the current best guess
        // fresh, rather than trying to diff a changed prefix.
        _wordField.clear();
        _officeState.emit(WordSpoken(full));
      }
      _lastPartialTranscript = full;
    }

    if (result.finalResult && !_finalizedThisUtterance && full.trim().isNotEmpty) {
      _finalizedThisUtterance = true;
      setState(() => _isRecording = false);
      _officeState.transitionTo(OfficeState.idle);
      // Real fix: send whichever is genuinely longer — the final
      // result the recognizer just settled on, or the longest guess
      // it produced at any point this utterance. A late revision
      // that's SHORTER than something already seen is exactly the
      // confirmed real bug this defends against; a final result
      // that's genuinely longer (the recognizer correctly extending
      // right at the end, the normal happy path) still wins as before.
      final best = _longestTranscript.trim().length > full.trim().length ? _longestTranscript.trim() : full.trim();
      _sendRecognizedText(best);
    }
  }

  void _onSpeechStatus(String status) {
    // Real fix for a real gap: Android's own short pause timeout can
    // end a listen session with no explicit second tap and no final
    // result at all (genuine silence, or speech too quiet to catch) —
    // without this, _isRecording would stay stuck true and the mic
    // would look permanently "on" with nothing to show for it.
    if ((status == 'done' || status == 'notListening') && _isRecording) {
      setState(() => _isRecording = false);
      _officeState.transitionTo(OfficeState.idle);
    }
  }

  void _onSpeechError(dynamic error) {
    setState(() => _isRecording = false);
    _officeState.transitionTo(OfficeState.idle);
    debugPrint('Speech recognition error: $error');
  }

  // Real feature 2026-08-06 — the actual real answer, mirroring
  // _sendText() exactly, since a finalized on-device transcript is now
  // authoritative the same way typed text already is — not a preview
  // waiting on a separate server-side transcription step that no
  // longer exists in this flow.
  Future<void> _sendRecognizedText(String text) async {
    final history = _recentHistory();
    _addMessage(MessageRole.user, text);
    final statusId = _addMessage(MessageRole.status, '');
    _startThinking();

    try {
      final uri = Uri.parse('$officeApiBase/messages/text');
      final response = await http.post(
        uri,
        headers: _authHeaders({'Content-Type': 'application/json'}),
        body: jsonEncode({'text': text, 'history': history, 'idempotency_key': _idempotencyKey(text), ..._contextEntry()}),
      );
      _stopThinking();

      if (response.statusCode == 200) {
        final data = jsonDecode(response.body) as Map<String, dynamic>;
        final rawMessage = data['message'] as String? ?? 'Done.';
        _updateMessage(
          statusId,
          role: MessageRole.office,
          text: _handlePossibleDashboardMarker(rawMessage, envelope: ReplyEnvelope.fromReply(data)),
          pendingItems: _extractPendingItems(data),
          envelope: ReplyEnvelope.fromReply(data),
        );
        _loadEmberCounts();
      } else {
        _updateMessage(statusId, role: MessageRole.office, text: _serverReason(response) ?? 'Something went wrong (${response.statusCode}).');
      }
    } catch (_) {
      _stopThinking();
      _updateMessage(statusId, role: MessageRole.office, text: 'Could not reach the Office — check connection.');
    }
  }

  // --- Photo & document upload (real feature 2026-07-26) --------------
  //
  // The single most significant gap named in UI_MAP.md: every other
  // real ingestion path (GRN reconciliation, supplier invoices,
  // supplier statements, the logo capture built earlier tonight)
  // depended on this, and until now nothing in the app could reach
  // it at all. Mirrors the exact real request shape already proven
  // live tonight via curl — a multipart "photo"/"document" field —
  // never a new backend contract, just the first real client for one
  // that already existed.

  Future<void> _pickAndSendPhoto() async {
    final XFile? picked = await _imagePicker.pickImage(source: ImageSource.camera, imageQuality: 85);
    if (picked == null) return;
    await _uploadFile(path: picked.path, endpoint: 'photo', fieldName: 'photo', label: '📷 Photo');
  }

  Future<void> _pickAndSendDocument() async {
    final result = await FilePicker.platform.pickFiles(type: FileType.custom, allowedExtensions: ['pdf', 'jpg', 'jpeg', 'png']);
    final path = result?.files.single.path;
    if (path == null) return;
    await _uploadFile(path: path, endpoint: 'document', fieldName: 'document', label: '📄 Document');
  }

  Future<void> _uploadFile({
    required String path,
    required String endpoint,
    required String fieldName,
    required String label,
  }) async {
    _addMessage(MessageRole.user, label);
    final statusId = _addMessage(MessageRole.status, '');
    _startThinking();

    try {
      final uri = Uri.parse('$officeApiBase/files/$endpoint');
      final request = http.MultipartRequest('POST', uri);
      request.headers.addAll(_authHeaders());
      // Real fix, per direct instruction, for a real, confirmed bug:
      // MultipartFile.fromPath's own automatic MIME-type guessing
      // silently fell back to application/octet-stream for a real
      // uploaded PDF — the server only runs real PDF text extraction
      // when the content type is exactly application/pdf, so the
      // invoice's real content was never read at all. Never trust the
      // implicit guess again; determine it explicitly from the file's
      // own real extension instead.
      final extension = path.split('.').last.toLowerCase();
      final contentType = switch (extension) {
        'pdf' => MediaType('application', 'pdf'),
        'png' => MediaType('image', 'png'),
        'jpg' || 'jpeg' => MediaType('image', 'jpeg'),
        _ => MediaType('application', 'octet-stream'),
      };
      request.files.add(await http.MultipartFile.fromPath(fieldName, path, contentType: contentType));
      // Real, per direct instruction: same real protection as text,
      // using the local file path as the content signal. Deliberately
      // not the file's byte size or contents -- dart:io's File class
      // is unavailable on web, and this app supports web (kIsWeb is
      // already in use elsewhere). The same already-picked file,
      // retried, has the same path; a weaker signal than hashing the
      // real bytes, but a genuine, honest, cross-platform-safe
      // improvement over nothing.
      request.fields['idempotency_key'] = _idempotencyKey(path);
      final streamed = await request.send();
      final response = await http.Response.fromStream(streamed);
      _stopThinking();

      if (response.statusCode == 200) {
        final data = jsonDecode(response.body) as Map<String, dynamic>;
        // Real, honest surfacing of whichever real action the
        // ingestion pipeline actually produced — a supplier invoice
        // held for confirmation, a GRN recorded directly, a real
        // statement comparison, or none of those if there's genuinely
        // nothing real to reconcile against yet.
        final supplierInvoiceAction = data['supplierInvoiceAction'] as Map<String, dynamic>?;
        final goodsReceivedAction = data['goodsReceivedAction'] as Map<String, dynamic>?;
        final supplierStatementAction = data['supplierStatementAction'] as Map<String, dynamic>?;
        // The server now says, in its own words, what happened to an
        // upload (document-first identification, 2026-10-03): what it read,
        // what it held for confirmation, or why nothing was recorded. Shown
        // exactly as sent whenever present; the older fixed wording below
        // stays as the fallback for any response that carries none.
        final serverMessage = data['message'];
        final heldActionId = data['pendingActionId'];
        String message;
        List<PendingItem> pendingItems = [];
        if (serverMessage is String && serverMessage.isNotEmpty) {
          message = serverMessage;
          if (heldActionId is int) pendingItems = [PendingItem(id: heldActionId)];
        } else if (supplierInvoiceAction != null) {
          final id = supplierInvoiceAction['pendingActionId'];
          message = 'Supplier invoice noted — needs your confirmation.';
          if (id is int) pendingItems = [PendingItem(id: id)];
        } else if (goodsReceivedAction != null) {
          message = 'Delivery recorded (GRN #${goodsReceivedAction['grnId']}).';
        } else if (supplierStatementAction != null) {
          final claimed = supplierStatementAction['claimedBalance'];
          final real = supplierStatementAction['realBalance'];
          message = 'Statement compared — they claim R$claimed, our records show R$real.';
        } else {
          message = 'Stored — nothing real to reconcile it against yet.';
        }
        _updateMessage(statusId, role: MessageRole.office, text: message, pendingItems: pendingItems);
        _loadEmberCounts();
      } else {
        _updateMessage(statusId, role: MessageRole.office, text: _serverReason(response) ?? 'Upload failed (${response.statusCode}).');
      }
    } catch (_) {
      _stopThinking();
      _updateMessage(statusId, role: MessageRole.office, text: 'Upload failed — check connection.');
    }
  }

  // --- Guard() actions — the actual point of today's build ----------

  Future<void> _resolvePendingItem(String? messageId, int itemId, bool confirm, {int? personId}) async {
    // Real fix for a real, confirmed bug: this used to look up the
    // message and item in the local list FIRST, and return silently —
    // no error, no effect — if either lookup failed, even though
    // itemId (used to build the real URL below) was already correct.
    // If _activeMessageId ever drifts out of sync with what's actually
    // on screen, that gate meant tapping Confirm/Reject did nothing at
    // all. The real, working pending-room path never had this problem
    // — it calls the server directly with the real id, no local-list
    // lookup gating it. Same discipline adopted here now: the network
    // call always fires; the local lookup only decides how feedback
    // gets shown afterward, never whether the action happens.
    //
    // Real, second fix, per direct instruction after the first one
    // still didn't work on a real device: the actual crash was one
    // level up from here. The call site used to force-unwrap
    // _activeMessageId! before ever calling this function — if it was
    // null at tap-time, that threw immediately, before this rewritten
    // body ever got a chance to run at all. messageId is nullable now,
    // matching the call site's own nullable _activeMessageId directly,
    // so a missing value degrades into "not found locally" instead of
    // crashing before the network call can happen.
    final msgIndex = messageId == null ? -1 : _messages.indexWhere((m) => m.id == messageId);
    final itemIndex = msgIndex == -1 ? -1 : _messages[msgIndex].pendingItems.indexWhere((p) => p.id == itemId);
    final foundLocally = msgIndex != -1 && itemIndex != -1;

    if (foundLocally) {
      setState(() => _messages[msgIndex].pendingItems[itemIndex].busy = true);
    }
    _officeState.transitionTo(OfficeState.executing);

    try {
      final uri = Uri.parse('$officeApiBase/actions/$itemId/${confirm ? "confirm" : "reject"}');
      // Real, new branch, per direct instruction: a real picker choice
      // sends the actual chosen personId in the request body — the
      // exact same mechanism the backend has already had since the
      // ambiguous_person CONFIRM extension, previously only reachable
      // via a direct curl. A plain tap (personId null) behaves exactly
      // as before, unchanged.
      final response = personId != null
          ? await http.post(
              uri,
              headers: _authHeaders({'Content-Type': 'application/json'}),
              body: jsonEncode({'personId': personId}),
            )
          : await http.post(uri, headers: _authHeaders());
      // Only invoice/quotation confirms carry a real pdfUrl — every
      // other confirm type (payment, customer_fact) simply won't have
      // one, which is fine, this stays null for those.
      //
      // Real, new, per direct instruction, after a real, live gap: a
      // confirm that replays the original request (identity_collision
      // confirming into a new customer, then re-running the original
      // "generate an invoice" ask) can genuinely create a brand-new
      // pending action of its own — the server already says so
      // plainly in its own real message field ("needs your
      // confirmation (action #X)"), but nothing here ever read or
      // showed it, only pdfUrl. The person doing the confirming had no
      // way to know anything further was waiting, and reasonably
      // assumed something had broken instead.
      String? pdfUrl;
      String? realMessage;
      Map<String, dynamic>? confirmData;
      // Decided by Pierre 2026-10-04: read the server's message after a REJECT too (it was only ever read after a confirm), so
      // that "nothing was recorded, say it again" after rejecting an identity question actually reaches the person.
      if (response.statusCode == 200) {
        try {
          final data = jsonDecode(response.body) as Map<String, dynamic>;
          confirmData = data;
          pdfUrl = data['pdfUrl'] as String?;
          realMessage = data['message'] as String?;
        } catch (_) {
          // Body wasn't valid JSON or didn't have the fields — fine,
          // both just stay null, nothing to surface.
        }
      }
      if (foundLocally) {
        setState(() {
          _messages[msgIndex].pendingItems[itemIndex].busy = false;
          _messages[msgIndex].pendingItems[itemIndex].status =
              response.statusCode == 200
                  ? (confirm ? PendingStatus.confirmed : PendingStatus.rejected)
                  : PendingStatus.pending;
          _messages[msgIndex].pendingItems[itemIndex].pdfUrl = pdfUrl;
        });
      } else if (response.statusCode == 200 && (realMessage == null || realMessage.isEmpty)) {
        // Real fallback for exactly the case that used to fail
        // silently: the local item couldn't be found to update in
        // place, but the real, server-side action still succeeded —
        // say so, rather than leaving the box looking unchanged. Only
        // when there's no real message to show instead — that already
        // implies success on its own, saying "Confirmed." first would
        // just be redundant.
        _addMessage(MessageRole.office, confirm ? 'Confirmed.' : 'Rejected.');
      }
      // Shown either way the item was found, in addition to whatever
      // happened above — the real, substantive guidance the server
      // provided (a new pending action now waiting, a job scope also
      // recorded, an installer conflict) is never just cosmetic
      // feedback, so it's surfaced regardless of whether the tapped
      // item was found locally.
      if (response.statusCode == 200 && realMessage != null && realMessage.isNotEmpty) {
        final followUpId = _addMessage(MessageRole.office, realMessage);
        // A confirm can leave a question of its own waiting (a replayed invoice needing confirmation,
        // "add this delivery to stock?"). The server names it in the same response; until now only its
        // words were shown, so the person had to go and find it. It now gets its own Confirm/Reject.
        final followUpData = confirmData;
        final followUp = followUpData == null ? <PendingItem>[] : _extractPendingItems(followUpData);
        if (followUp.isNotEmpty) {
          _updateMessage(followUpId, text: realMessage, pendingItems: followUp);
        }
      }
      if (response.statusCode == 200) {
        _loadEmberCounts();
      } else {
        _addMessage(MessageRole.office, 'Could not ${confirm ? "confirm" : "reject"} that — try again.');
      }
    } catch (_) {
      if (foundLocally) {
        setState(() => _messages[msgIndex].pendingItems[itemIndex].busy = false);
      }
      _addMessage(MessageRole.office, 'Could not reach the Office to ${confirm ? "confirm" : "reject"} that.');
    }
    _officeState.transitionTo(OfficeState.idle);
  }

  // Real, new method, per direct instruction: "tap and edit," not
  // "send a new message." Calls the real, confirm-loop-safe endpoint
  // directly — never touches confirm/reject, never risks creating a
  // second pending action. Returns the raw decoded response so the
  // calling widget can update its own local display (a corrected
  // value, or a bounded set of candidates to pick from) without this
  // method needing to know anything about how that gets shown.
  Future<Map<String, dynamic>?> _editPendingField(int itemId, String field, {String? value, int? personId}) async {
    try {
      final uri = Uri.parse('$officeApiBase/actions/$itemId/edit-field');
      final response = await http.post(
        uri,
        headers: _authHeaders({'Content-Type': 'application/json'}),
        body: jsonEncode({
          'field': field,
          if (value != null) 'value': value,
          if (personId != null) 'personId': personId,
        }),
      );
      if (response.statusCode == 200) {
        return jsonDecode(response.body) as Map<String, dynamic>;
      }
      return null;
    } catch (_) {
      return null;
    }
  }

  @override
  Widget build(BuildContext context) {
    if (_isSignedIn && showsEngineShell(_businessMode)) {
      _engineVoiceRecorder ??= DeviceVoiceRecorder();
      return EngineLiveHome(baseUrl: officeApiBase, sessionToken: _sessionToken!, onSignOut: _signOut, voiceRecorder: _engineVoiceRecorder);
    }
    return Scaffold(
      // Real, direct fix: the persistent "THE OFFICE" title and a
      // full-opacity menu icon were still saying "here's the
      // interface." Removed entirely from the ongoing chrome — a
      // real, one-time entrance moment replaces it (see initState),
      // then genuine stillness. Both navigation icons explicitly
      // overridden to the same low-opacity treatment as the
      // secondary intake icons below, rather than Flutter's default,
      // full-opacity auto-generated drawer icon.
      appBar: AppBar(
        backgroundColor: _void,
        elevation: 0,
        leading: Builder(
          builder: (context) => IconButton(
            tooltip: 'Open menu',
            icon: const Icon(Icons.menu),
            color: _textTertiary.withOpacity(0.15),
            onPressed: () => Scaffold.of(context).openDrawer(),
          ),
        ),
        actions: [
          IconButton(
            tooltip: 'More options',
            icon: const Icon(Icons.more_vert),
            color: _textTertiary.withOpacity(0.15),
            onPressed: () => _showMoreMenu(context),
          ),
        ],
      ),
      drawer: _OfficeDrawer(
        onReportsTap: (_) => _showReportsSheet(),
        onPeopleTap: _showPeopleSheet,
        onHistoryTap: (_) => _showHistorySheet(),
        onActivityTap: _showActivitySheet,
        onAnalysisTap: _openAnalysis,
        onAssistantsTap: _showAssistantsSheet,
        onBusinessProfileTap: (_) => _showBusinessProfileSheet(),
        onSnagsTap: _showSnagsSheet,
        onLeadsTap: _showLeadsSheet,
        onProjectsTap: _showProjectsSheet,
        onStockTap: _showStockSheet,
        onCustomersTap: _showCustomersSheet,
        onPermissionsTap: _showPermissionsSheet,
        onTeamTap: _showTeamSheet,
        isOwner: _userRole == 'owner',
        onSubscriptionTap: _openPlans,
      ),
      body: SafeArea(
        child: Stack(
          children: [
            // The void itself, now alive - see VoidLake. Painted
            // first, beneath everything else.
            const Positioned.fill(child: VoidLake()),
            // Real feature 2026-07-28 — the decorative, wide-field
            // spark layer from the reference image. Deliberately
            // separate from the 5 real, functional embers: purely
            // ambient, non-interactive, not tied to any real data —
            // atmosphere, not information.
            if (!reducedMotion(context)) Positioned.fill(child: _AmbientSparkField(clock: _clock)),
            Column(
              children: [
                Expanded(
                  child: _embers.allClear && _messages.isEmpty
                      ? const _SighState()
                      : _messages.isEmpty
                          ? _Greeting(userEmail: _userEmail)
                          // The void stays a void — no permanent ledger.
                          // _messages keeps accumulating underneath
                          // (real conversational context, e.g.
                          // _recentHistory() for pronoun resolution,
                          // and Constitution Principle 3 doesn't apply
                          // here anyway since the real capture already
                          // lives server-side). But nothing renders as
                          // a scrolling list of bubbles anymore. At
                          // most one office response is ever visible,
                          // and even that one dissolves once read.
                          : Padding(
                              padding: const EdgeInsets.symmetric(horizontal: 0, vertical: 8),
                              child: _ActiveResponse(
                                message: _activeMessageId == null
                                    ? null
                                    : _messages.firstWhere(
                                        (m) => m.id == _activeMessageId,
                                        orElse: () => _messages.last,
                                      ),
                                onConfirm: (itemId, {personId}) =>
                                    _resolvePendingItem(_activeMessageId, itemId, true, personId: personId),
                                onReject: (itemId) => _resolvePendingItem(_activeMessageId, itemId, false),
                                onEditField: (itemId, field, {value, personId}) =>
                                    _editPendingField(itemId, field, value: value, personId: personId),
                                onDismissed: () {
                                  if (mounted) setState(() => _activeMessageId = null);
                                },
                              ),
                            ),
                ),
                if (_analysisOpen) ...[
                  _compactTalk(),
                  SizedBox(height: _analysisSheetHeight(context)),
                ] else
                _TalkArea(
                  embers: _embers,
                  onEmberTap: _showEmberSheet,
                  controller: _textController,
                  isRecording: _isRecording,
                  isWriteMode: _isWriteMode,
                  isAllClear: _embers.allClear && _messages.isEmpty,
                  clock: _clock,
                  thinkingEmberId: _thinkingEmberId,
                  tapPulseFor: _tapPulseFor,
                  ignitionSeq: _ignitionSeq,
                  reactColor: _ignitionEmberId != null ? _emberColors[_ignitionEmberId] : null,
                  financeEmberKey: _financeEmberKey,
                  tasksTestEmberKey: _tasksTestEmberKey,
                  suppliersEmberKey: _suppliersEmberKey,
                  schedulerEmberKey: _schedulerEmberKey,
                  pendingEmberKey: _pendingEmberKey,
                  peopleEmberKey: _peopleEmberKey,
                  useShaderOrb: _useShaderOrb,
                  stage1Shader: _stage1Shader,
                  useTearEmbers: _useTearEmbers,
                  emberTearProgram: _emberTearProgram,
                  onSend: () {
                    _sendText();
                    setState(() => _isWriteMode = false);
                  },
                  onMicTap: _toggleRecording,
                  onCameraTap: _pickAndSendPhoto,
                  onDocumentTap: _pickAndSendDocument,
                  onToggleWriteMode: () => setState(() => _isWriteMode = !_isWriteMode),
                  onDiscard: () {
                    _textController.clear();
                    setState(() => _isWriteMode = false);
                  },
                ),
              ],
            ),
            // Phase 1 of the Word Field System — real transcript words
            // appear, drift, and dissolve in the upper band, per Rule 3
            // and the Speech Visualisation spec. Painted AFTER Column
            // so it renders on top of the ledger, not underneath it —
            // real bug found on-device 2026-08-06: it originally sat
            // before Column in this Stack, so the permanent ledger
            // (which fills with the same content almost simultaneously)
            // completely buried it for its whole lifetime. IgnorePointer
            // inside WordField means it never blocks real interaction
            // with the ledger or talk area beneath it.
            //
            // Additive only, still: the ledger below still shows the
            // same transcript permanently at the same time — Rule 3's
            // larger "no permanent ledger at all" question is
            // deliberately not decided in this pass.
            if (_analysisOpen)
              Positioned(
                left: 0,
                right: 0,
                bottom: 0,
                height: _analysisSheetHeight(context),
                child: _AnalysisSheet(authHeaders: _authHeaders(), onClose: _closeAnalysis, onViewing: (c) => _viewing = c),
              ),
            Positioned.fill(child: WordField(controller: _wordField, clock: _clock)),
            // Real feature 2026-07-28 — the one-time entrance moment.
            // Positioned above everything else, but ignoring pointer
            // events entirely once it starts fading, so it never
            // blocks real interaction with the screen underneath.
            IgnorePointer(
              child: FadeTransition(
                opacity: _entranceOpacity,
                child: Center(
                  child: Text(
                    'THE OFFICE',
                    style: GoogleFonts.ibmPlexMono(
                      color: _textPrimary,
                      fontWeight: FontWeight.w600,
                      fontSize: 22,
                      letterSpacing: 3,
                    ),
                  ),
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }

  // The three-dot menu — real, meta, account-level actions, not
  // business data. Mirrors this very interface's own convention
  // rather than inventing a new one. Account is now wired to the
  // real sign-in flow; Settings and Help remain named destinations
  // in UI_MAP.md, not yet built.
  // The `context` part of a message body (CONTEXT.md): only while something is really on screen, and only parts the server would keep.
  Map<String, Object?> _contextEntry() {
    final json = _viewing?.toJson();
    return json == null ? const <String, Object?>{} : <String, Object?>{'context': json};
  }

  double _analysisSheetHeight(BuildContext context) => MediaQuery.of(context).size.height * 0.52;

  void _openAnalysis() => setState(() {
        _analysisOpen = true;
        _isWriteMode = false;
      });

  void _closeAnalysis() => setState(() => _analysisOpen = false);

  // While the analysis sheet is open the talk area (embers, hint, write mode) gives way to just the orb, smaller, above the sheet: it still
  // listens when tapped, and replies still appear above it. Closing the sheet brings the ordinary talk area back exactly as it was.
  Widget _compactTalk() {
    return SizedBox(
      height: 110,
      child: Center(
        child: A11yButton(
          label: _isRecording ? 'Stop listening' : 'Talk to The Office',
          onTap: _toggleRecording,
          child: GestureDetector(
            onTap: _toggleRecording,
            child: SizedBox(
              width: 72,
              height: 72,
              child: _useShaderOrb
                  ? FilamentOrb(isRecording: _isRecording, size: 72, ignitionSeq: _ignitionSeq, reactColor: _ignitionEmberId != null ? _emberColors[_ignitionEmberId] : null)
                  : Container(decoration: BoxDecoration(shape: BoxShape.circle, color: _pulse)),
            ),
          ),
        ),
      ),
    );
  }

  Future<void> _showMoreMenu(BuildContext context) async {
    final selected = await showMenu<String>(
      context: context,
      position: const RelativeRect.fromLTRB(1000, 60, 0, 0),
      color: _charcoal,
      items: [
        PopupMenuItem(value: 'account', child: Text(_isSignedIn ? (_userEmail ?? 'Account') : 'Sign in')),
        const PopupMenuItem(value: 'settings', child: Text('Settings')),
        const PopupMenuItem(value: 'help', child: Text('Help & tutorials')),
        // Real, temporary, 2026-08-07 — Stage 1 of the orb rebuild.
        // Stage 0's own toggle is gone now that it's confirmed and
        // superseded. This one swaps the real orb itself in place —
        // same feature-flag discipline, higher stakes. Remove once
        // Stage 1 is accepted and Stage 2 begins.
        PopupMenuItem(
          value: 'shader_orb',
          child: Text(_useShaderOrb ? 'Use old orb' : 'Use shader orb (Stage 1)'),
        ),
        // Real, temporary, 2026-08-08 — the embers rebuilt as tears
        // in the void rather than blob clusters. Remove once accepted.
        PopupMenuItem(
          value: 'tear_embers',
          child: Text(_useTearEmbers ? 'Use old embers' : 'Use tear embers'),
        ),
      ],
    );
    if (selected == 'account') _showAccountSheet();
    if (selected == 'shader_orb') setState(() => _useShaderOrb = !_useShaderOrb);
    if (selected == 'tear_embers') setState(() => _useTearEmbers = !_useTearEmbers);
  }

  // Real feature 2026-07-27 — the real account sheet: sign-in for a
  // signed-out state, real, signed-in identity plus sign-out for a
  // signed-in one.
  void _showAccountSheet() {
    showModalBottomSheet(
      context: context,
      backgroundColor: _charcoal,
      builder: (context) => SafeArea(
        child: Padding(
          padding: const EdgeInsets.all(20),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text('ACCOUNT', style: GoogleFonts.ibmPlexMono(color: _paper, fontSize: 14, fontWeight: FontWeight.w700, letterSpacing: 1.6)),
              const SizedBox(height: 16),
              if (_isSignedIn) ...[
                Text(_userEmail ?? '', style: GoogleFonts.workSans(color: _paper, fontSize: 15)),
                const SizedBox(height: 4),
                Text((_userRole ?? '').toUpperCase(), style: GoogleFonts.ibmPlexMono(color: _muted, fontSize: 11, letterSpacing: 1)),
                const SizedBox(height: 20),
                TextButton(
                  onPressed: () {
                    Navigator.pop(context);
                    _signOut();
                  },
                  child: Text('SIGN OUT', style: GoogleFonts.ibmPlexMono(color: _stampRed, fontSize: 12, fontWeight: FontWeight.w700, letterSpacing: 1)),
                ),
              ] else ...[
                Text('Not signed in.', style: GoogleFonts.workSans(color: _muted, fontStyle: FontStyle.italic)),
                const SizedBox(height: 16),
                TextButton(
                  onPressed: () {
                    Navigator.pop(context);
                    _signIn();
                  },
                  child: Text('SIGN IN WITH GOOGLE', style: GoogleFonts.ibmPlexMono(color: _officeAccent, fontSize: 12, fontWeight: FontWeight.w700, letterSpacing: 1)),
                ),
              ],
            ],
          ),
        ),
      ),
    );
  }

  // Real feature 2026-07-26 — the ember detail sheet, found missing
  // live when Pierre tapped an ember and nothing happened. Shows the
  // real, already-cached docket data for that domain — no separate
  // fetch, since it was already retrieved to compute the count.
  void _showEmberSheet(String emberId) {
    // Real, bounded milestone: "the Orb visibly knows which Ember was
    // tapped and reacts to it." A real, additional side-effect only -
    // everything below this line is the exact, existing, untouched
    // behavior.
    _reactToEmberTap(emberId);

    // Real, first ERP-mode module. Finance now opens the new, real
    // room (search + flat, blended, honest list) instead of the old
    // showModalBottomSheet - every other ember's behavior stays
    // exactly as it was until it has a real room of its own.
    if (emberId == 'finance') {
      final origin = _financeEmberOrigin();
      if (origin != null) {
        _showFinanceRoom(origin);
        return;
      }
      // Real, honest fallback - if the real position genuinely can't
      // be found (e.g. mid-layout-change), fall through to the old
      // behavior rather than silently do nothing.
    }

    // Real, honest placeholder - Tasks falls under the Scheduling
    // domain, deliberately held back per the real, evidence-based
    // sequencing decision (known, unresolved extraction bugs found
    // the same night this was scoped). This replaces the earlier,
    // temporary isolation-test room - its diagnostic purpose
    // (confirming the underline bug's real cause) is fulfilled.
    if (emberId == 'tasks') {
      final origin = _emberOrigin(_tasksTestEmberKey);
      if (origin != null) {
        _showTasksRoom(origin);
        return;
      }
    }

    if (emberId == 'scheduler') {
      final origin = _emberOrigin(_schedulerEmberKey);
      if (origin != null) {
        _showSchedulerRoom(origin);
        return;
      }
    }

    if (emberId == 'suppliers') {
      final origin = _emberOrigin(_suppliersEmberKey);
      if (origin != null) {
        _showSuppliersRoom(origin);
        return;
      }
    }

    if (emberId == 'pending') {
      final origin = _emberOrigin(_pendingEmberKey);
      if (origin != null) {
        _showPendingRoom(origin);
        return;
      }
    }

    if (emberId == 'people') {
      final origin = _emberOrigin(_peopleEmberKey);
      if (origin != null) {
        _showPeopleSheet(origin);
        return;
      }
    }

    late String title;
    late List<Widget> cards;

    switch (emberId) {
      case 'tasks':
        title = 'TASKS';
        cards = _embers.tasksData
            .map((t) => _docketCard((t as Map<String, dynamic>)['description']?.toString() ?? 'Task'))
            .toList();
        break;
      case 'scheduler':
        title = 'SCHEDULER';
        cards = _embers.schedulerData.map((j) {
          final job = j as Map<String, dynamic>;
          return _docketCard('${job['customer_name'] ?? ''} — ${job['description'] ?? ''}');
        }).toList();
        break;
      case 'finance':
        title = 'FINANCE';
        cards = _embers.financeData.map((c) {
          final row = c as Map<String, dynamic>;
          final outstanding = (row['invoiced'] as num? ?? 0) - (row['paid'] as num? ?? 0);
          return _docketCard('${row['name']} — R$outstanding outstanding');
        }).toList();
        break;
      case 'suppliers':
        title = 'SUPPLIERS';
        cards = [
          ..._embers.expensesData.map((e) {
            final row = e as Map<String, dynamic>;
            return _docketCard('${row['description'] ?? 'Expense'} — R${row['amount']}');
          }),
          ..._embers.creditorsData.map((c) {
            final row = c as Map<String, dynamic>;
            return _docketCard('${row['supplierName'] ?? row['name'] ?? 'Supplier'} — R${row['total']} owed');
          }),
        ];
        break;
      case 'pending':
        title = 'PENDING';
        cards = _embers.pendingData.map((p) {
          final row = p as Map<String, dynamic>;
          return _docketCard('#${row['id']} — ${row['type'] ?? 'action'}');
        }).toList();
        break;
      default:
        title = '';
        cards = [];
    }

    showModalBottomSheet(
      context: context,
      backgroundColor: _charcoal,
      builder: (context) => SafeArea(
        child: Padding(
          padding: const EdgeInsets.all(16),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                title,
                style: GoogleFonts.ibmPlexMono(color: _paper, fontSize: 14, fontWeight: FontWeight.w700, letterSpacing: 1.6),
              ),
              const SizedBox(height: 12),
              if (cards.isEmpty)
                Text('Nothing real here right now.', style: GoogleFonts.workSans(color: _muted, fontStyle: FontStyle.italic))
              else
                ConstrainedBox(
                  constraints: BoxConstraints(maxHeight: MediaQuery.of(context).size.height * 0.5),
                  child: ListView(shrinkWrap: true, children: cards),
                ),
            ],
          ),
        ),
      ),
    );
  }

  // Real, first ERP-mode module, per ERP_MODE_ARCHITECTURE.md. Same
  // proven doorway - ignition at the real, tapped origin, then the
  // room grows from that same point and color - as People. Content
  // is a real, separate StatefulWidget since it needs its own local
  // state for search-as-you-type, not something the inline builder
  // callback can hold.
  Future<void> _showFinanceRoom(Offset origin) async {
    await _igniteEmber(origin, _emberRed);
    if (!mounted) return;
    await showOfficeRoom(
      context: context,
      officeState: _officeState,
      origin: origin,
      accentColor: _emberRed,
      builder: (context) => _FinanceRoomContent(authHeaders: _authHeaders()),
    );
  }

  // Real, generic, reusable - honest "not built yet" content, per
  // direct instruction: use placeholders where real data or a real
  // endpoint doesn't exist, rather than build something that implies
  // capability that isn't real. Same proven doorway as every other
  // room.
  Future<void> _showPlaceholderRoom(Offset origin, Color accentColor, String title, String message) async {
    await _igniteEmber(origin, accentColor);
    if (!mounted) return;
    await showOfficeRoom(
      context: context,
      officeState: _officeState,
      origin: origin,
      accentColor: accentColor,
      builder: (context) => Container(
        width: double.infinity,
        height: double.infinity,
        color: _void,
        child: SafeArea(
          child: Padding(
            padding: const EdgeInsets.all(20),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    Text(title, style: GoogleFonts.ibmPlexMono(color: _paper, fontSize: 14, fontWeight: FontWeight.w700, letterSpacing: 1.6)),
                    IconButton(
                      tooltip: 'Close',
                      icon: const Icon(Icons.close, size: 18),
                      color: _muted,
                      onPressed: () => Navigator.of(context).pop(),
                    ),
                  ],
                ),
                const SizedBox(height: 40),
                Text(message, style: GoogleFonts.workSans(color: _muted, fontSize: 14, fontStyle: FontStyle.italic, height: 1.5)),
              ],
            ),
          ),
        ),
      ),
    );
  }

  // Real, functional room, per direct instruction: pending actions
  // already have real, working confirm/reject endpoints - a genuine
  // fit for this space, not a placeholder. This is exactly what the
  // pinned voice-is-the-hero principle describes: reviewing what
  // voice already created, the real human checkpoint guard() exists
  // for.
  Future<void> _showPendingRoom(Offset origin) async {
    await _igniteEmber(origin, _emberSage);
    if (!mounted) return;
    await showOfficeRoom(
      context: context,
      officeState: _officeState,
      origin: origin,
      accentColor: _emberSage,
      builder: (context) => _PendingRoomContent(authHeaders: _authHeaders()),
    );
  }

  // Real, second ERP-mode module, per direct instruction to keep
  // pushing through the list. Same proven doorway as Finance and
  // Pending. Purchase orders are the real hub here - each one
  // already carries its own real, computed document-completeness
  // status and line items, verified working before this was built.
  Future<void> _showSuppliersRoom(Offset origin) async {
    await _igniteEmber(origin, _emberPurple);
    if (!mounted) return;
    await showOfficeRoom(
      context: context,
      officeState: _officeState,
      origin: origin,
      accentColor: _emberPurple,
      builder: (context) => _SuppliersRoomContent(authHeaders: _authHeaders()),
    );
  }

  // Real, genuinely new interaction pattern, per LOOKUP_ROUTING_
  // ARCHITECTURE.md: the first room in the whole app that opens from
  // a spoken question rather than a tap. No real tap origin exists to
  // anchor the ignition to, so screen center is used as an honest,
  // reasonable default - not pretending this came from a real ember.
  String _handlePossibleDashboardMarker(String rawMessage, {ReplyEnvelope? envelope}) {
    const marker = '__OPEN_DASHBOARD__:';
    // Envelope version 2 names the screen in structure; the in-band marker in `message` says the same and is still sent, so either opens it.
    final namedRoom = envelope != null && envelope.mode == EnvelopeMode.openRoom ? envelope.room : null;
    if (namedRoom != null && !rawMessage.startsWith(marker)) rawMessage = '$marker$namedRoom';
    if (!rawMessage.startsWith(marker)) return rawMessage;
    final route = rawMessage.substring(marker.length);
    final size = MediaQuery.of(context).size;
    final origin = Offset(size.width / 2, size.height / 2);
    if (route == 'financial_snapshot') {
      _showFinancialSnapshotRoom(origin);
      return 'Opening your financial snapshot…';
    } else if (route == 'aged_debtors') {
      _showAgedDebtorsRoom(origin);
      return 'Opening aged debtors…';
    }
    // Real, honest fallback - an unrecognized route name shows the
    // raw marker rather than silently hiding a real, new bug.
    return rawMessage;
  }

  Future<void> _showFinancialSnapshotRoom(Offset origin) async {
    await _igniteEmber(origin, _emberRed);
    if (!mounted) return;
    await showOfficeRoom(
      context: context,
      officeState: _officeState,
      origin: origin,
      accentColor: _emberRed,
      builder: (context) => _FinancialSnapshotRoomContent(authHeaders: _authHeaders()),
    );
  }

  Future<void> _showAgedDebtorsRoom(Offset origin) async {
    await _igniteEmber(origin, _emberRed);
    if (!mounted) return;
    await showOfficeRoom(
      context: context,
      officeState: _officeState,
      origin: origin,
      accentColor: _emberRed,
      builder: (context) => _AgedDebtorsRoomContent(authHeaders: _authHeaders()),
    );
  }

  // Real, fourth and fifth ERP-mode modules, per direct instruction
  // to finish building out the shell. Same proven doorway. The two
  // named extraction bugs that held these back were checked directly
  // against the live code and found already fixed in a prior session
  // - this shows real, current data honestly, whatever state it's
  // actually in, rather than stay a placeholder indefinitely.
  Future<void> _showTasksRoom(Offset origin) async {
    await _igniteEmber(origin, _emberAmber);
    if (!mounted) return;
    await showOfficeRoom(
      context: context,
      officeState: _officeState,
      origin: origin,
      accentColor: _emberAmber,
      builder: (context) => _TasksRoomContent(authHeaders: _authHeaders()),
    );
  }

  Future<void> _showSchedulerRoom(Offset origin) async {
    await _igniteEmber(origin, _emberBlue);
    if (!mounted) return;
    await showOfficeRoom(
      context: context,
      officeState: _officeState,
      origin: origin,
      accentColor: _emberBlue,
      builder: (context) => _SchedulerRoomContent(authHeaders: _authHeaders()),
    );
  }

  Widget _docketCard(String text) {
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 6),
      child: Text(text, style: GoogleFonts.workSans(color: _paper, fontSize: 14.5)),
    );
  }

  // Real feature 2026-07-27 — wiring the drawer, working down the
  // agreed dev-URL build list. Reports opens the real, already-proven
  // PDF endpoints directly, exact real routes confirmed against the
  // manifesto's own tested implementation.
  // Real, new sheet, per direct instruction: the actual, discoverable
  // home for uploading the business's real logo — same real bottom-
  // sheet pattern as _showReportsSheet right above, not a new
  // mechanism. Picks from the gallery, not the camera, since a real
  // logo is almost always already a saved image file (exported from a
  // design tool, emailed over), not something to photograph live the
  // way a supplier invoice or delivery note is.
  void _showBusinessProfileSheet() {
    showModalBottomSheet(
      context: context,
      backgroundColor: _charcoal,
      builder: (context) => SafeArea(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            ListTile(
              leading: const Icon(Icons.image_outlined, color: _muted),
              title: Text('Upload Logo', style: GoogleFonts.workSans(color: _paper)),
              subtitle: Text(
                'Appears on invoices, quotations, statements, and reports',
                style: GoogleFonts.workSans(color: _muted, fontSize: 12),
              ),
              onTap: () {
                Navigator.pop(context);
                _pickAndUploadLogo();
              },
            ),
          ],
        ),
      ),
    );
  }

  Future<void> _pickAndUploadLogo() async {
    final XFile? picked = await _imagePicker.pickImage(source: ImageSource.gallery, imageQuality: 90);
    if (picked == null) return;
    try {
      final uri = Uri.parse('$officeApiBase/business-profile/logo');
      final request = http.MultipartRequest('POST', uri);
      request.headers.addAll(_authHeaders());
      // Real fix, same real bug as _uploadFile: never trust
      // MultipartFile.fromPath's implicit MIME-type guessing, which
      // silently fell back to application/octet-stream for a real
      // uploaded document tonight.
      final extension = picked.path.split('.').last.toLowerCase();
      final contentType = extension == 'png' ? MediaType('image', 'png') : MediaType('image', 'jpeg');
      request.files.add(await http.MultipartFile.fromPath('logo', picked.path, contentType: contentType));
      final streamed = await request.send();
      final response = await http.Response.fromStream(streamed);
      if (response.statusCode == 200) {
        _addMessage(MessageRole.office, 'Logo saved — it will appear on documents from now on.');
      } else {
        _addMessage(MessageRole.office, 'Could not save the logo — try again.');
      }
    } catch (_) {
      _addMessage(MessageRole.office, 'Could not reach the Office to save the logo.');
    }
  }

  void _showReportsSheet() {
    showModalBottomSheet(
      context: context,
      backgroundColor: _charcoal,
      builder: (context) => SafeArea(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            ListTile(
              leading: const Icon(Icons.description_outlined, color: _muted),
              title: Text('Profit & Loss', style: GoogleFonts.workSans(color: _paper)),
              onTap: () {
                Navigator.pop(context);
                openSignedDocument('/reports/profit-and-loss/pdf', _authHeaders());
              },
            ),
            ListTile(
              leading: const Icon(Icons.description_outlined, color: _muted),
              title: Text('Aged Debtors', style: GoogleFonts.workSans(color: _paper)),
              onTap: () {
                Navigator.pop(context);
                openSignedDocument('/reports/aged-debtors/pdf', _authHeaders());
              },
            ),
            // Real, new item, per direct instruction, part of the real
            // discoverability-plus-audit pass — the fourth real
            // domain, Aged Creditors, the direct mirror of the item
            // right above.
            ListTile(
              leading: const Icon(Icons.description_outlined, color: _muted),
              title: Text('Aged Creditors', style: GoogleFonts.workSans(color: _paper)),
              onTap: () {
                Navigator.pop(context);
                openSignedDocument('/reports/aged-creditors/pdf', _authHeaders());
              },
            ),
          ],
        ),
      ),
    );
  }

  // Real feature 2026-07-27 — People, fetched fresh on open rather
  // than cached like the embers, since this is a rarely-opened,
  // on-demand list rather than something needing constant refresh.
  // Real, sixth ERP-mode module, per direct instruction: People
  // becomes a real, searchable/indexed room, the same pattern as
  // everything else - no more bubbles/orbs. Same proven doorway as
  // every other room.
  // Front-end slice 6: the activity record (GET /history). A separate room beside History, which still shows the older captures list:
  // history here is a record of turns (heard, generated, held, decided, written), not the main experience.
  Future<void> _showActivitySheet(Offset origin) async {
    await _igniteEmber(origin, _emberBlue);
    if (!mounted) return;
    await showOfficeRoom(
      context: context,
      officeState: _officeState,
      origin: origin,
      accentColor: _emberBlue,
      builder: (context) => _ActivityRoomContent(authHeaders: _authHeaders(), isOwner: _userRole == 'owner'),
    );
  }

  // Front-end slice 10: the owner's keys for outside assistants (create, see once, revoke). A key lets an assistant READ the figures; it can change nothing.
  Future<void> _showAssistantsSheet(Offset origin) async {
    await _igniteEmber(origin, _emberBlue);
    if (!mounted) return;
    await showOfficeRoom(
      context: context,
      officeState: _officeState,
      origin: origin,
      accentColor: _emberBlue,
      builder: (context) => _AssistantsRoomContent(authHeaders: _authHeaders()),
    );
  }

  Future<void> _showPeopleSheet(Offset origin) async {
    await _igniteEmber(origin, _breathe);
    if (!mounted) return;
    await showOfficeRoom(
      context: context,
      officeState: _officeState,
      origin: origin,
      accentColor: _breathe,
      builder: (context) => _PeopleRoomContent(authHeaders: _authHeaders()),
    );
  }

  // Real, new room, per direct instruction, part of the real
  // discoverability-plus-audit pass — same real "born from the ember"
  // opening as People, right above.
  Future<void> _showSnagsSheet(Offset origin) async {
    await _igniteEmber(origin, _stampRed);
    if (!mounted) return;
    await showOfficeRoom(
      context: context,
      officeState: _officeState,
      origin: origin,
      accentColor: _stampRed,
      builder: (context) => _SnagsRoomContent(authHeaders: _authHeaders()),
    );
  }

  // Real, new room, per direct instruction, part of the real
  // discoverability-plus-audit pass — same real pattern as Snags,
  // right above.
  Future<void> _showLeadsSheet(Offset origin) async {
    await _igniteEmber(origin, _emberAmber);
    if (!mounted) return;
    await showOfficeRoom(
      context: context,
      officeState: _officeState,
      origin: origin,
      accentColor: _emberAmber,
      builder: (context) => _LeadsRoomContent(authHeaders: _authHeaders()),
    );
  }

  // The permission grid (2026-10-04): the owner switches each role's capabilities on and off. Opened like every other room.
  Future<void> _showPermissionsSheet(Offset origin) async {
    await _igniteEmber(origin, _stampRed);
    if (!mounted) return;
    await showOfficeRoom(
      context: context,
      officeState: _officeState,
      origin: origin,
      accentColor: _stampRed,
      builder: (context) => _PermissionsRoomContent(authHeaders: _authHeaders()),
    );
  }

  // The team (2026-10-18): the owner's own people. Opened like every other room.
  Future<void> _showTeamSheet(Offset origin) async {
    await _igniteEmber(origin, _emberBlue);
    if (!mounted) return;
    await showOfficeRoom(
      context: context,
      officeState: _officeState,
      origin: origin,
      accentColor: _emberBlue,
      builder: (context) => _TeamRoomContent(authHeaders: _authHeaders()),
    );
  }

  // Real, new room, per direct instruction, part of the real
  // discoverability-plus-audit pass, third and final domain — same
  // real pattern as Snags and Leads, above.
  Future<void> _showProjectsSheet(Offset origin) async {
    await _igniteEmber(origin, _emberBlue);
    if (!mounted) return;
    await showOfficeRoom(
      context: context,
      officeState: _officeState,
      origin: origin,
      accentColor: _emberBlue,
      builder: (context) => _ProjectsRoomContent(authHeaders: _authHeaders()),
    );
  }

  // Real, new room, per direct instruction, part of the real
  // discoverability-plus-audit pass, fifth real domain — same real
  // pattern as everything else above. _emberPurple matches the
  // existing comment grouping "Consumables Stock" under the
  // Suppliers/purple concept, the same real, already-established
  // association, not a new one invented here.
  Future<void> _showStockSheet(Offset origin) async {
    await _igniteEmber(origin, _emberPurple);
    if (!mounted) return;
    await showOfficeRoom(
      context: context,
      officeState: _officeState,
      origin: origin,
      accentColor: _emberPurple,
      builder: (context) => _StockRoomContent(authHeaders: _authHeaders()),
    );
  }

  // Real, new room, per direct instruction — the real, unexpected
  // sixth domain found while trying to place Job Profitability:
  // customers had no real, discoverable list anywhere in the app.
  // _emberRed matches the existing comment establishing "Finance
  // stays customer-side (receivables)" — the same real,
  // already-established association, not a new one invented here.
  Future<void> _showCustomersSheet(Offset origin) async {
    await _igniteEmber(origin, _emberRed);
    if (!mounted) return;
    await showOfficeRoom(
      context: context,
      officeState: _officeState,
      origin: origin,
      accentColor: _emberRed,
      builder: (context) => _CustomersRoomContent(authHeaders: _authHeaders()),
    );
  }

  // Real, direct feedback: "when I tap an ember, does my brain
  // perceive that ember as the thing opening the room? Not tap →
  // ember animation → dialog → room animation. One event propagating
  // through the world." Deliberately not new architecture - uses
  // Flutter's own, existing Overlay mechanism to play a real, timed
  // brighten-then-propagate sequence at the exact tapped origin,
  // awaited before the existing, unmodified showOfficeRoom transform
  // takes over from the same point - one continuous handoff, not two
  // separate animations stitched together.
  Future<void> _igniteEmber(Offset origin, Color color) async {
    final overlayState = Overlay.of(context);
    final completer = Completer<void>();
    late OverlayEntry entry;
    entry = OverlayEntry(
      builder: (context) => IgnorePointer(
        child: Stack(
          children: [
            // The glow - real, declarative sequencing via flutter_animate
            // rather than hand-computed opacity/radius math. Scales
            // continuously across the full duration while opacity rises
            // quickly then recedes, matching a real pulse of light
            // spreading and dissipating rather than a solid disc
            // growing. onComplete signals the real end of the whole
            // sequence, since this is the longer-running of the two.
            Positioned(
              left: origin.dx - 210,
              top: origin.dy - 210,
              child: Container(
                width: 420,
                height: 420,
                decoration: BoxDecoration(
                  shape: BoxShape.circle,
                  gradient: RadialGradient(colors: [color, color.withOpacity(0.0)]),
                ),
              )
                  .animate(onComplete: (_) => completer.complete())
                  .scaleXY(begin: 0.02, end: 1.0, duration: 380.ms, curve: Curves.easeOut)
                  .fadeIn(duration: 60.ms, curve: Curves.easeOut, begin: 0.0)
                  .then(delay: 40.ms)
                  .fadeOut(duration: 280.ms, curve: Curves.easeIn),
            ),
            // The dot - real, direct acknowledgement of touch. Fades
            // and scales up together, quickly, then holds at full
            // brightness for the remainder of the sequence.
            Positioned(
              left: origin.dx - 16,
              top: origin.dy - 16,
              child: Container(
                width: 32,
                height: 32,
                decoration: BoxDecoration(
                  shape: BoxShape.circle,
                  color: color,
                  boxShadow: [BoxShadow(color: color.withOpacity(0.8), blurRadius: 16, spreadRadius: 2)],
                ),
              )
                  .animate()
                  .fadeIn(duration: 120.ms, curve: Curves.easeOut)
                  .scaleXY(begin: 0.3, end: 1.0, duration: 120.ms, curve: Curves.easeOut),
            ),
          ],
        ),
      ),
    );
    overlayState.insert(entry);
    await completer.future;
    entry.remove();
  }

  // Real feature 2026-07-27 — History, the real, deliberately simple
  // input/output ledger. Currently shows only the real input side
  // (raw_text) from /debug/captures — whether a companion route
  // carries the paired output is a real, open question named in
  // BUILD_SEQUENCE.md, not yet resolved, so this is honestly partial
  // for now rather than pretending completeness.
  Future<void> _showHistorySheet() async {
    List<dynamic> captures = [];
    try {
      final response = await http.get(Uri.parse('$officeApiBase/debug/captures'), headers: _authHeaders());
      if (response.statusCode == 200) {
        final data = jsonDecode(response.body) as Map<String, dynamic>;
        captures = data['captures'] as List? ?? [];
      }
    } catch (_) {
      // Real, deliberate no-op — matches the same honest-empty
      // pattern as People above.
    }
    if (!mounted) return;
    showModalBottomSheet(
      context: context,
      backgroundColor: _charcoal,
      builder: (context) => SafeArea(
        child: Padding(
          padding: const EdgeInsets.all(16),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text('HISTORY', style: GoogleFonts.ibmPlexMono(color: _paper, fontSize: 14, fontWeight: FontWeight.w700, letterSpacing: 1.6)),
              const SizedBox(height: 12),
              if (captures.isEmpty)
                Text('Nothing real here yet.', style: GoogleFonts.workSans(color: _muted, fontStyle: FontStyle.italic))
              else
                ConstrainedBox(
                  constraints: BoxConstraints(maxHeight: MediaQuery.of(context).size.height * 0.5),
                  child: ListView(
                    shrinkWrap: true,
                    children: captures.map((c) {
                      final row = c as Map<String, dynamic>;
                      return _docketCard(row['raw_text']?.toString() ?? '');
                    }).toList(),
                  ),
                ),
            ],
          ),
        ),
      ),
    );
  }
}

// The hamburger drawer — real navigation into existing data, mirroring
// this very interface's own sidebar. All three items now wired to
// real backend data — Reports opens real, already-proven PDFs;
// People and History fetch real, live lists on open.
class _OfficeDrawer extends StatelessWidget {
  final void Function(Offset) onReportsTap;
  final void Function(Offset) onPeopleTap;
  final void Function(Offset) onHistoryTap;
  final void Function(Offset) onActivityTap;
  final VoidCallback onAnalysisTap;
  final void Function(Offset) onAssistantsTap;
  final void Function(Offset) onBusinessProfileTap;
  final void Function(Offset) onSnagsTap;
  final void Function(Offset) onLeadsTap;
  final void Function(Offset) onProjectsTap;
  final void Function(Offset) onStockTap;
  final void Function(Offset) onCustomersTap;
  final void Function(Offset) onPermissionsTap;
  final void Function(Offset) onTeamTap;
  final bool isOwner;
  final VoidCallback onSubscriptionTap;
  const _OfficeDrawer({
    required this.onReportsTap,
    required this.onPeopleTap,
    required this.onHistoryTap,
    required this.onActivityTap,
    required this.onAnalysisTap,
    required this.onAssistantsTap,
    required this.onBusinessProfileTap,
    required this.onSnagsTap,
    required this.onLeadsTap,
    required this.onProjectsTap,
    required this.onStockTap,
    required this.onCustomersTap,
    required this.onPermissionsTap,
    required this.onTeamTap,
    required this.isOwner,
    required this.onSubscriptionTap,
  });

  @override
  Widget build(BuildContext context) {
    return Drawer(
      backgroundColor: _charcoal,
      child: SafeArea(
        child: ListView(
          padding: EdgeInsets.zero,
          children: [
            Padding(
              padding: const EdgeInsets.all(20),
              child: Text(
                'THE OFFICE',
                style: GoogleFonts.ibmPlexMono(color: _paper, fontSize: 16, letterSpacing: 1.6, fontWeight: FontWeight.w600),
              ),
            ),
            _drawerItem(Icons.description_outlined, 'Reports & Documents', onReportsTap, context),
            _drawerItem(Icons.history, 'History', onHistoryTap, context),
            _drawerItem(Icons.receipt_long_outlined, 'Activity', onActivityTap, context),
            // Real, new item, per direct instruction after a real,
            // confirmed gap: the logo could be stored and served back
            // correctly, but there was never a real, discoverable way
            // to actually upload one — the tiny placeholder found on
            // file almost certainly came from a raw test call in an
            // earlier session, not a real feature. Same real drawer
            // pattern as everything else here, not a new mechanism.
            _drawerItem(Icons.storefront_outlined, 'Business Profile', onBusinessProfileTap, context),
            // Real, new item, per direct instruction, part of the
            // discoverability-plus-audit pass: snags has been a real,
            // working feature since 2026-07-25 — voice-only, no
            // discoverable surface anywhere in the app until now.
            _drawerItem(Icons.report_problem_outlined, 'Snags', onSnagsTap, context),
            _drawerItem(Icons.trending_up_outlined, 'Leads', onLeadsTap, context),
            _drawerItem(Icons.account_tree_outlined, 'Projects', onProjectsTap, context),
            _drawerItem(Icons.inventory_2_outlined, 'Stock', onStockTap, context),
            // Real, new item, per direct instruction — the real,
            // unexpected sixth domain: customers had no real,
            // discoverable list anywhere in the app at all until now.
            _drawerItem(Icons.people_alt_outlined, 'Customers', onCustomersTap, context),
            // The permission grid. Owner only: the server refuses anyone else, and the room says so.
            _drawerItem(Icons.lock_outline, 'Permissions', onPermissionsTap, context),
            // The team (2026-10-18): the owner adds people, invites them, changes roles and deactivates. Owner only: the server refuses anyone else and the room says so.
            _drawerItem(Icons.group_add_outlined, 'Team', onTeamTap, context),
            // The owner's subscription (2026-10-20): opens the plans page in the browser through a short-lived signed link (lib/plans_link.dart). Shown to the owner only; the server refuses anyone else as well.
            // Why a profit and loss figure changed (2026-10-20). Owner only for now: the server allows anyone with the profit capability, and refuses the rest.
            // Read-only keys for outside assistants such as Claude or Cursor (2026-10-21). Owner only: the server refuses anyone else.
            if (isOwner) _drawerItem(Icons.vpn_key_outlined, 'Assistants', onAssistantsTap, context),
            if (isOwner) _drawerItem(Icons.insights_outlined, 'Analysis', (_) => onAnalysisTap(), context),
            if (isOwner) _drawerItem(Icons.credit_card_outlined, 'Subscription', (_) => onSubscriptionTap(), context),
          ],
        ),
      ),
    );
  }

  Widget _drawerItem(IconData icon, String label, void Function(Offset) onTap, BuildContext context) {
    return GestureDetector(
      behavior: HitTestBehavior.opaque,
      onTapDown: (details) {
        // Real, direct feedback: "the room should be born from the
        // ember." Captures the real, on-screen tap position before
        // the drawer closes - the drawer's own pop-then-callback
        // ordering would otherwise lose it entirely.
        final origin = details.globalPosition;
        Navigator.pop(context);
        onTap(origin);
      },
      child: ListTile(
        leading: Icon(icon, color: _muted),
        title: Text(label, style: GoogleFonts.workSans(color: _paper, fontSize: 15)),
      ),
    );
  }
}

// The five real embers — small, peripheral dots in the masthead, never
// competing for attention (Constitution Principle 25). Wired to real,
// live backend data; tapping one opens a real detail sheet. Real,
// tested values carried forward from the manifesto's own actual
// refinement history (found via its real commit log, not guessed):
// a 20x44 tap target (height matters most for touch targets in a row
// like this, width stays narrow so the dots still cluster close), and
// an elongated 4x15 slit rather than a round dot — "the tiger's-eye
// look."
const _emberUnlit = Color(0xFF2A2620);

// Real, direct feedback: "crackling flickering... not orb looking
// floating balls." The real difference between an orb and an ember
// isn't just shape - it's how the light behaves over time. A smooth
// sine wave, however irregular the outline, still reads as a solid,
// continuous surface. Real embers/sparks crackle: intensity holds
// briefly then jumps abruptly to a new, unrelated level, never a
// smooth oscillation. This returns a real, seeded pseudo-random
// value in roughly [0, 1] that steps and holds rather than glides.
double _crackleValue(double t, double speed, int seed) {
  double hashToUnit(int n) {
    final x = math.sin(n * 12.9898 + seed * 78.233) * 43758.5453;
    return x - x.floorToDouble();
  }

  final stepped = t * speed;
  final stepIndex = stepped.floor();
  final frac = stepped - stepIndex;
  final current = hashToUnit(stepIndex);
  final next = hashToUnit(stepIndex + 1);
  // Cubic ease - holds near the current value, then snaps quickly
  // toward the next one near the end of each step, mimicking a real
  // crackle rather than a smooth, even glide.
  final eased = frac * frac * frac;
  return current + (next - current) * eased;
}

// The embers, rebuilt, 2026-08-08 — "tears in the veil of the void."
// Reuses _Ember's own proven drift timing, per-instance
// randomization, and isThinking treatment wholesale rather than
// reinventing motion that already works; only the shape and paint
// technique are new. One shared FragmentProgram (loaded once at app
// level) is turned into an independent FragmentShader instance per
// ember here, so five embers never share or fight over uniform state.
class _EmberTear extends StatefulWidget {
  final ui.FragmentProgram program;
  final Color color;
  final int count;
  final VoidCallback onTap;
  final bool isThinking;
  final OfficeClock clock;
  final double seedOffset;
  const _EmberTear({
    super.key,
    required this.program,
    required this.color,
    required this.count,
    required this.onTap,
    required this.clock,
    required this.seedOffset,
    this.isThinking = false,
  });

  @override
  State<_EmberTear> createState() => _EmberTearState();
}

class _EmberTearState extends State<_EmberTear> {
  late final ui.FragmentShader _shader;
  // Real, deliberate reuse of _Ember's own proven per-instance
  // randomization — same real reasoning, same values, so the tears
  // drift with the same tuned, already-accepted "gently floating"
  // quality rather than a fresh, untested motion feel.
  late final double _driftDurationSeconds;
  late final double _driftRadiusX;
  late final double _driftRadiusY;
  late final double _phaseOffset;

  @override
  void initState() {
    super.initState();
    _shader = widget.program.fragmentShader();
    final seed = widget.color.value + widget.count;
    final random = math.Random(seed);
    _driftDurationSeconds = 20 + random.nextDouble() * 10;
    _driftRadiusX = 4 + random.nextDouble() * 5;
    _driftRadiusY = 5 + random.nextDouble() * 6;
    _phaseOffset = random.nextDouble() * 2 * math.pi;
  }

  @override
  void dispose() {
    _shader.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    // Same real, tested tiers as the old embers — never a flat
    // lit/unlit, real magnitude shown as real brightness and size.
    final double brightness;
    final double size;
    if (widget.count >= 6) {
      brightness = 1.0;
      size = 34;
    } else if (widget.count >= 3) {
      brightness = 0.85;
      size = 28;
    } else if (widget.count >= 1) {
      brightness = 0.65;
      size = 22;
    } else {
      brightness = 0.4;
      size = 16;
    }
    final effectiveColor = widget.isThinking ? widget.color : Color.lerp(_emberUnlit, widget.color, brightness)!;

    return RepaintBoundary(
      child: AnimatedBuilder(
        animation: widget.clock,
        builder: (context, child) {
          final progress = (motionSeconds(context, widget.clock.elapsedSeconds) / _driftDurationSeconds) % 1.0;
          final t = progress * 2 * math.pi + _phaseOffset;
          final dx = math.sin(t) * _driftRadiusX;
          final dy = math.cos(t * 0.8) * _driftRadiusY;
          return Transform.translate(
            offset: Offset(dx, dy),
            child: GestureDetector(
              onTap: widget.onTap,
              child: SizedBox(
                width: size,
                height: size * 1.7,
                child: CustomPaint(
                  painter: _EmberTearPainter(
                    shader: _shader,
                    time: motionSeconds(context, widget.clock.elapsedSeconds),
                    seed: widget.seedOffset,
                    color: effectiveColor,
                  ),
                ),
              ),
            ),
          );
        },
      ),
    );
  }
}

class _EmberTearPainter extends CustomPainter {
  final ui.FragmentShader shader;
  final double time;
  final double seed;
  final Color color;
  _EmberTearPainter({required this.shader, required this.time, required this.seed, required this.color});

  @override
  void paint(Canvas canvas, Size size) {
    // Uniform order must match ember_tear.frag exactly: uSize (vec2),
    // uTime (float), uSeed (float), uColor (vec3).
    shader
      ..setFloat(0, size.width)
      ..setFloat(1, size.height)
      ..setFloat(2, time)
      ..setFloat(3, seed)
      ..setFloat(4, color.red / 255.0)
      ..setFloat(5, color.green / 255.0)
      ..setFloat(6, color.blue / 255.0);
    canvas.drawRect(Offset.zero & size, Paint()..shader = shader);
  }

  @override
  bool shouldRepaint(covariant _EmberTearPainter old) =>
      old.time != time || old.color != color;
}

double _zeroPulse() => 0.0;

class _Ember extends StatefulWidget {
  final Color color;
  final int count;
  final VoidCallback onTap;
  final bool isThinking;
  final OfficeClock clock;
  // Real, bounded milestone: "the tapped Ember becomes the source -
  // brighten, slightly intensify its glow." A function, not a static
  // value - _TalkArea is a StatelessWidget that only rebuilds on the
  // parent's setState, so a pre-computed double would freeze at
  // whatever it was at that instant rather than actually animate.
  // Re-invoked fresh on every clock tick, inside the existing
  // AnimatedBuilder below.
  final double Function() tapPulse;
  const _Ember({
    super.key,
    required this.color,
    required this.count,
    required this.onTap,
    required this.clock,
    this.isThinking = false,
    this.tapPulse = _zeroPulse,
  });

  @override
  State<_Ember> createState() => _EmberState();
}

// A single offset sub-shape - 2-3 of these together form one ember's
// genuinely irregular silhouette, rather than one perfect circle.
class _EmberBlob {
  final double dx;
  final double dy;
  final double sizeRatio;
  final double driftPhase;
  const _EmberBlob({required this.dx, required this.dy, required this.sizeRatio, required this.driftPhase});
}

class _EmberState extends State<_Ember> {
  // Runtime migration: no longer owns an independent
  // AnimationController - reads phase from the shared widget.clock
  // instead. _driftDurationSeconds is now just a plain, randomized
  // number (still per-instance, so no two embers share a period) used
  // to compute where in its own cycle this ember currently is.
  late final double _driftDurationSeconds;
  // Real, deliberate randomization per ember instance — duration and
  // phase both vary, so no two embers ever drift in sync. "Their
  // movement should be random enough to feel alive" (Design
  // Constitution v2). Direct feedback: "on a 20-30 second cycle. Not
  // enough that anyone consciously notices."
  late final double _driftRadiusX;
  late final double _driftRadiusY;
  late final double _phaseOffset;
  // Direct feedback: "real embers aren't circles... different
  // brightness, different sizes, almost organic." A small, fixed
  // per-instance variation rather than a perfectly uniform tier size.
  late final double _sizeVariation;
  // Direct feedback: "an ember isn't an orb at all... embers, sparks,
  // heavier but fluid." Each ember's silhouette is genuinely
  // irregular, built from 2-3 offset sub-blobs rather than one
  // perfect circle, seeded per instance so no two look identical.
  late final List<_EmberBlob> _blobs;
  // Real, direct feedback: "crackling flickering... not orb looking
  // floating balls." Every ember crackles now, each with its own
  // speed and seed so none are ever in sync or identical.
  late final double _crackleSpeed;
  late final int _crackleSeed;

  @override
  void initState() {
    super.initState();
    final seed = widget.color.value + widget.count;
    final random = math.Random(seed);
    _driftDurationSeconds = 20 + random.nextDouble() * 10;
    _driftRadiusX = 5 + random.nextDouble() * 6;
    _driftRadiusY = 4 + random.nextDouble() * 5;
    _phaseOffset = random.nextDouble() * 2 * math.pi;
    _sizeVariation = 0.85 + random.nextDouble() * 0.3;
    _blobs = List.generate(2 + random.nextInt(2), (i) {
      return _EmberBlob(
        dx: (random.nextDouble() - 0.5) * 0.55,
        dy: (random.nextDouble() - 0.5) * 0.55,
        sizeRatio: 0.55 + random.nextDouble() * 0.4,
        driftPhase: random.nextDouble() * 2 * math.pi,
      );
    });
    _crackleSpeed = 8 + random.nextDouble() * 8;
    _crackleSeed = random.nextInt(100000);
  }

  @override
  Widget build(BuildContext context) {
    // Real, tested tiers, exact thresholds carried forward from the
    // manifesto's own real JS logic — never a flat lit/unlit, real
    // magnitude shown as real brightness. Size now scales with the
    // same real count too — "weight," not just glow.
    final double brightness;
    final Color core;
    final double diameter;
    if (widget.count >= 6) {
      brightness = 1.35;
      core = widget.color;
      diameter = 18;
    } else if (widget.count >= 3) {
      brightness = 1.0;
      core = widget.color;
      diameter = 14;
    } else if (widget.count >= 1) {
      brightness = 0.7;
      core = widget.color;
      diameter = 10;
    } else {
      brightness = 0.5;
      core = _emberUnlit;
      diameter = 6;
    }
    // Real, Flutter-specific equivalent of the general "isolate
    // expensive, glowing, continuously-animating elements" concern -
    // RepaintBoundary ensures this ember's own repaint (every tick,
    // for its whole lifetime) stays on its own layer rather than
    // forcing a repaint of whatever it's embedded in.
    return RepaintBoundary(
      child: AnimatedBuilder(
        animation: widget.clock,
        builder: (context, child) {
          // Real migration: reads phase from the shared clock instead
          // of an independent AnimationController - the per-instance
          // _driftDurationSeconds still gives this ember its own,
          // randomized period, exactly as the controller's own
          // duration did.
          final progress = (motionSeconds(context, widget.clock.elapsedSeconds) / _driftDurationSeconds) % 1.0;
          final t = progress * 2 * math.pi + _phaseOffset;
          final dx = math.sin(t) * _driftRadiusX;
          final dy = math.cos(t * 0.8) * _driftRadiusY;
          // Direct feedback: "they should slowly brighten, dim, drift,
          // wobble on a 20-30 second cycle... enough that the screen
          // never feels frozen." Same slow cycle also modulates real
          // glow intensity, not just position.
          final glowPulse = 0.85 + (math.sin(t) * 0.15);
          final actualDiameter = diameter * _sizeVariation;
          // Real, direct feedback: "crackling flickering... not orb
          // looking floating balls." Replaces the smooth, sine-based
          // flicker with the real crackle function - genuinely erratic,
          // not a smooth oscillation, applied to every ember now
          // (not just a subset), since a smooth pulse was the actual
          // cause of the "orb" read regardless of shape. Combines the
          // slow breathe cycle (gentle baseline) with the fast,
          // unpredictable crackle (the sharp component that actually
          // reads as ember rather than orb).
          final crackle = _crackleValue(t, _crackleSpeed, _crackleSeed);
          final flickerValue = 0.55 + crackle * 0.75;
          // Real, direct feedback: "one ember glows slightly brighter...
          // no loading indicator... just the fire is working." This
          // specific ember lights up regardless of its real, current
          // count while chosen as the thinking signal.
          final effectiveCore = widget.isThinking ? widget.color : core;
          final effectiveGlow = (widget.isThinking ? glowPulse * 1.8 : glowPulse * flickerValue) * (1.0 + widget.tapPulse() * 0.6);
          final showGlow = widget.count > 0 || widget.isThinking;
          return Transform.translate(
            offset: Offset(dx, dy),
            child: GestureDetector(
              onTap: widget.onTap,
              child: SizedBox(
                width: 32,
                height: 32,
                // Real, genuine performance fix: replaces the previous
                // BoxShadow blur (which forces an expensive rasterized
                // blur mask every single frame) with a CustomPainter
                // drawing RadialGradient shaders directly - the soft
                // "glow" comes entirely from gradient opacity falloff,
                // cheap GPU shader math, no blur kernel recalculated
                // per tick.
                //
                // Real bug, found live: the glow radius at higher
                // brightness tiers actually exceeds this 32x32 layout
                // size, so Flutter was clipping the paint at that
                // boundary — the visible hard rectangular edge around
                // each ember. OverflowBox lets the glow paint into a
                // real, larger area without changing the tap target or
                // affecting the positioning calculations elsewhere.
                child: OverflowBox(
                  maxWidth: 96,
                  maxHeight: 96,
                  child: CustomPaint(
                    size: const Size(96, 96),
                    painter: _EmberGlowPainter(
                      color: widget.color,
                      core: effectiveCore,
                      brightness: brightness,
                      diameter: actualDiameter,
                      glowIntensity: showGlow ? effectiveGlow : 0,
                      blobs: _blobs,
                      driftTime: t,
                    ),
                  ),
                ),
              ),
            ),
          );
        },
      ),
    );
  }
}

// Real, deliberate CustomPainter replacing BoxShadow blur entirely -
// see the RepaintBoundary comment above for the full rationale. Draws
// a soft glow halo via RadialGradient opacity falloff (no blur), then
// the solid core circle on top.
class _EmberGlowPainter extends CustomPainter {
  final Color color;
  final Color core;
  final double brightness;
  final double diameter;
  final double glowIntensity;
  final List<_EmberBlob> blobs;
  final double driftTime;

  _EmberGlowPainter({
    required this.color,
    required this.core,
    required this.brightness,
    required this.diameter,
    required this.glowIntensity,
    required this.blobs,
    required this.driftTime,
  });

  @override
  void paint(Canvas canvas, Size size) {
    final center = Offset(size.width / 2, size.height / 2);
    if (glowIntensity > 0) {
      final glowRadius = diameter * 1.4 * brightness;
      final glowPaint = Paint()
        ..shader = RadialGradient(
          colors: [color.withOpacity(0.55 * glowIntensity), color.withOpacity(0.0)],
        ).createShader(Rect.fromCircle(center: center, radius: glowRadius));
      canvas.drawCircle(center, glowRadius, glowPaint);
    }
    // Real bug fix, found live: BlendMode.plus without layer isolation
    // doesn't just merge the sub-blobs with each other - it interacts
    // with whatever is already painted on the canvas beneath it,
    // which contributed to the box artifact around each ember.
    // saveLayer bounds this additive blending to its own, isolated
    // layer before compositing back. Bounds enlarged to safely match
    // the same size as the OverflowBox above it - Flutter's own docs
    // describe saveLayer's bounds as a hint to the compositor rather
    // than a strictly enforced clip, but a generous size here costs
    // nothing and removes it as a possible contributing factor.
    final layerBounds = Rect.fromCircle(center: center, radius: diameter * 2.8);
    canvas.saveLayer(layerBounds, Paint());
    final coreColor = Color.lerp(core, Colors.white, (brightness - 1).clamp(0, 1) * 0.5) ?? core;
    for (final blob in blobs) {
      final wobble = 0.06;
      final blobDx = (blob.dx + math.sin(driftTime * 0.6 + blob.driftPhase) * wobble) * diameter;
      final blobDy = (blob.dy + math.cos(driftTime * 0.5 + blob.driftPhase) * wobble) * diameter;
      final blobCenter = center + Offset(blobDx, blobDy);
      final blobRadius = (diameter / 2) * blob.sizeRatio;
      final blobPaint = Paint()
        ..blendMode = BlendMode.plus
        ..shader = RadialGradient(
          // Real, direct feedback: a sharp, high-contrast core rather
          // than one smooth, gradual falloff across the whole radius -
          // staying bright through most of its size, then falling off
          // quickly right at the edge, reading as a small, intense
          // point of light rather than a large, soft, glowing area.
          stops: const [0.0, 0.55, 1.0],
          colors: [coreColor, coreColor, core.withOpacity(0.0)],
        ).createShader(Rect.fromCircle(center: blobCenter, radius: blobRadius));
      canvas.drawCircle(blobCenter, blobRadius, blobPaint);
    }
    canvas.restore();
  }

  @override
  bool shouldRepaint(covariant _EmberGlowPainter oldPainter) {
    return oldPainter.color != color ||
        oldPainter.core != core ||
        oldPainter.brightness != brightness ||
        oldPainter.diameter != diameter ||
        oldPainter.glowIntensity != glowIntensity ||
        oldPainter.driftTime != driftTime;
  }
}

// Real, deliberate CustomPainter for the primary circle's glow -
// same rationale as _EmberGlowPainter, applied to the one, dominant
// object rather than the embers.
// Real orb rebuild, Stage 1, 2026-08-07 — the real material, painted.
// Deliberately minimal: only uSize and uTime reach the shader, per
// Stage 1's own explicit constraint that it must not know the Office
// has states. _CircleGlowPainter's existing halo still renders behind
// this untouched, so the shader orb inherits the same ambient glow
// the old one had, rather than needing its own second glow system.
class _Stage1OrbPainter extends CustomPainter {
  final ui.FragmentShader shader;
  final double time;
  _Stage1OrbPainter({required this.shader, required this.time});

  @override
  void paint(Canvas canvas, Size size) {
    // Uniform order must match stage1_orb.frag exactly: uSize (vec2 =
    // 2 floats), then uTime (float = 1 float).
    shader
      ..setFloat(0, size.width)
      ..setFloat(1, size.height)
      ..setFloat(2, time);
    canvas.drawRect(Offset.zero & size, Paint()..shader = shader);
  }

  @override
  bool shouldRepaint(covariant _Stage1OrbPainter old) => old.time != time;
}

// A/B experiment, brought to main: FilamentOrb, using filament_orb.frag -
// perfect sphere geometry (no SDF deformation), all "life" in emissive,
// domain-warped color rather than a lit, shaded surface - confirmed
// working, real motion, and genuinely rich detail, offline-verified
// before ever reaching a device. A single, flowing ribbon (per direct
// feedback: "notice the flow"), palette shifted toward red per direct
// instruction. Ripple trigger reuses the isRecording-transition pattern.
class _FinanceRoomContent extends StatefulWidget {
  final Map<String, String> authHeaders;
  const _FinanceRoomContent({required this.authHeaders});

  @override
  State<_FinanceRoomContent> createState() => _FinanceRoomContentState();
}

class _FinanceRoomContentState extends State<_FinanceRoomContent> {
  final _searchController = TextEditingController();
  Timer? _debounce;
  List<dynamic> _items = [];
  bool _loading = true;
  String? _error;
  bool _importingCsv = false;
  bool _importingInvoicesCsv = false;
  // Real, honest filter: All / Overdue, not All/Outstanding/Paid.
  // due_date is the one real, per-invoice fact that exists - there is
  // no per-invoice paid status in the backend (only a customer-level
  // balance), so a "Paid" tab would imply precision the data doesn't
  // actually have.
  String _filter = 'all';

  // Real, separate, deliberately narrow bulk-onboarding path, per
  // direct reasoning: a CSV has real, structured columns, no AI
  // inference needed, unlike a PDF. Does not touch the existing
  // voice-first pipeline at all - a genuinely different, new upload
  // target (/files/customers-csv-import), not a variant of the
  // existing document upload.
  Future<void> _importCustomersCsv(BuildContext context) async {
    // Real bug fix, confirmed via direct research: allowedExtensions
    // filtering is a well-documented, long-standing file_picker
    // limitation on Android - CSV files, especially Excel-saved ones,
    // don't reliably resolve to a MIME type the OS picker recognizes,
    // greying out everything. FileType.any avoids the OS-level filter
    // entirely; the real extension check happens here instead, in
    // code, with an honest error if the wrong file was picked.
    final result = await FilePicker.platform.pickFiles(type: FileType.any);
    final path = result?.files.single.path;
    if (path == null) return;
    if (!path.toLowerCase().endsWith('.csv')) {
      if (!mounted) return;
      _showCsvImportError(context, 'That doesn\'t look like a .csv file. Please pick a real CSV export.');
      return;
    }

    setState(() => _importingCsv = true);
    try {
      final uri = Uri.parse('$officeApiBase/files/customers-csv-import');
      final request = http.MultipartRequest('POST', uri);
      request.headers.addAll(widget.authHeaders);
      // Real fix, same real bug as elsewhere: never trust
      // MultipartFile.fromPath's implicit MIME-type guessing.
      request.files.add(await http.MultipartFile.fromPath('csv', path, contentType: MediaType('text', 'csv')));
      final streamed = await request.send();
      final response = await http.Response.fromStream(streamed);
      if (!mounted) return;
      setState(() => _importingCsv = false);

      if (response.statusCode == 200) {
        final data = jsonDecode(response.body) as Map<String, dynamic>;
        _showCsvImportSummary(context, data);
      } else {
        final data = jsonDecode(response.body) as Map<String, dynamic>?;
        _showCsvImportError(context, data?['error'] as String? ?? 'Could not import this file.');
      }
    } catch (_) {
      if (!mounted) return;
      setState(() => _importingCsv = false);
      _showCsvImportError(context, 'Could not import this file.');
    }
  }

  void _showCsvImportSummary(BuildContext context, Map<String, dynamic> data) {
    final created = data['created'] as int? ?? 0;
    final matched = data['matched'] as int? ?? 0;
    final skipped = data['skipped'] as int? ?? 0;
    showDialog(
      context: context,
      builder: (context) => Dialog(
        backgroundColor: _void,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16), side: BorderSide(color: _textTertiary.withOpacity(0.2))),
        child: Padding(
          padding: const EdgeInsets.all(20),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text('IMPORT COMPLETE', style: GoogleFonts.ibmPlexMono(color: _paper, fontSize: 13, fontWeight: FontWeight.w700, letterSpacing: 1.2)),
              const SizedBox(height: 16),
              Text('$created new customer${created == 1 ? '' : 's'} created', style: GoogleFonts.workSans(color: _paper, fontSize: 14)),
              const SizedBox(height: 6),
              Text('$matched already existed, matched by name', style: GoogleFonts.workSans(color: _paper, fontSize: 14)),
              if (skipped > 0) ...[
                const SizedBox(height: 6),
                Text('$skipped row${skipped == 1 ? '' : 's'} skipped - no usable name', style: GoogleFonts.workSans(color: _muted, fontSize: 14)),
              ],
              const SizedBox(height: 16),
              Align(
                alignment: Alignment.centerRight,
                child: TextButton(
                  onPressed: () => Navigator.of(context).pop(),
                  child: Text('Close', style: GoogleFonts.workSans(color: _emberRed, fontWeight: FontWeight.w600)),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  void _showCsvImportError(BuildContext context, String message) {
    showDialog(
      context: context,
      builder: (context) => Dialog(
        backgroundColor: _void,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16), side: BorderSide(color: _textTertiary.withOpacity(0.2))),
        child: Padding(
          padding: const EdgeInsets.all(20),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text('IMPORT FAILED', style: GoogleFonts.ibmPlexMono(color: _paper, fontSize: 13, fontWeight: FontWeight.w700, letterSpacing: 1.2)),
              const SizedBox(height: 16),
              Text(message, style: GoogleFonts.workSans(color: _muted, fontSize: 14)),
              const SizedBox(height: 16),
              Align(
                alignment: Alignment.centerRight,
                child: TextButton(
                  onPressed: () => Navigator.of(context).pop(),
                  child: Text('Close', style: GoogleFonts.workSans(color: _emberRed, fontWeight: FontWeight.w600)),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  // Real, second bulk-onboarding action, per direct reasoning worked
  // through with the real, uploaded Invoice Simple export. Same
  // proven upload pattern as the customer import.
  Future<void> _importInvoicesCsv(BuildContext context) async {
    final result = await FilePicker.platform.pickFiles(type: FileType.any);
    final path = result?.files.single.path;
    if (path == null) return;
    if (!path.toLowerCase().endsWith('.csv')) {
      if (!mounted) return;
      _showCsvImportError(context, 'That doesn\'t look like a .csv file. Please pick a real CSV export.');
      return;
    }

    setState(() => _importingInvoicesCsv = true);
    try {
      final uri = Uri.parse('$officeApiBase/files/invoices-csv-import');
      final request = http.MultipartRequest('POST', uri);
      request.headers.addAll(widget.authHeaders);
      // Real fix, same real bug as elsewhere: never trust
      // MultipartFile.fromPath's implicit MIME-type guessing.
      request.files.add(await http.MultipartFile.fromPath('csv', path, contentType: MediaType('text', 'csv')));
      final streamed = await request.send();
      final response = await http.Response.fromStream(streamed);
      if (!mounted) return;
      setState(() => _importingInvoicesCsv = false);

      if (response.statusCode == 200) {
        final data = jsonDecode(response.body) as Map<String, dynamic>;
        _showInvoicesImportSummary(context, data);
        _fetch(search: _searchController.text);
      } else {
        final data = jsonDecode(response.body) as Map<String, dynamic>?;
        _showCsvImportError(context, data?['error'] as String? ?? 'Could not import this file.');
      }
    } catch (_) {
      if (!mounted) return;
      setState(() => _importingInvoicesCsv = false);
      _showCsvImportError(context, 'Could not import this file.');
    }
  }

  void _showInvoicesImportSummary(BuildContext context, Map<String, dynamic> data) {
    final imported = data['imported'] as int? ?? 0;
    final held = data['heldForConfirmation'] as int? ?? 0;
    final skipped = data['skipped'] as int? ?? 0;
    showDialog(
      context: context,
      builder: (context) => Dialog(
        backgroundColor: _void,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16), side: BorderSide(color: _textTertiary.withOpacity(0.2))),
        child: Padding(
          padding: const EdgeInsets.all(20),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text('IMPORT COMPLETE', style: GoogleFonts.ibmPlexMono(color: _paper, fontSize: 13, fontWeight: FontWeight.w700, letterSpacing: 1.2)),
              const SizedBox(height: 16),
              Text('$imported invoice${imported == 1 ? '' : 's'} imported - fully settled, no balance change', style: GoogleFonts.workSans(color: _paper, fontSize: 14)),
              const SizedBox(height: 6),
              Text('$held still-outstanding invoice${held == 1 ? '' : 's'} held in Pending for your review', style: GoogleFonts.workSans(color: _paper, fontSize: 14)),
              if (skipped > 0) ...[
                const SizedBox(height: 6),
                Text('$skipped row${skipped == 1 ? '' : 's'} skipped - missing invoice, client, or amount', style: GoogleFonts.workSans(color: _muted, fontSize: 14)),
              ],
              const SizedBox(height: 16),
              Align(
                alignment: Alignment.centerRight,
                child: TextButton(
                  onPressed: () => Navigator.of(context).pop(),
                  child: Text('Close', style: GoogleFonts.workSans(color: _emberRed, fontWeight: FontWeight.w600)),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  List<dynamic> get _filteredItems {
    if (_filter == 'all') return _items;
    return _items.where((row) {
      final map = row as Map<String, dynamic>;
      if (map['type'] != 'invoice') return false;
      final dueIso = map['due_date'] as String?;
      final due = dueIso != null ? DateTime.tryParse(dueIso) : null;
      return due != null && due.isBefore(DateTime.now());
    }).toList();
  }

  @override
  void initState() {
    super.initState();
    _fetch();
  }

  Future<void> _fetch({String? search}) async {
    setState(() => _loading = true);
    try {
      final queryParams = <String, String>{};
      if (search != null && search.trim().isNotEmpty) {
        queryParams['search'] = search.trim();
      }
      final uri = Uri.parse('$officeApiBase/debug/finance-list').replace(
        queryParameters: queryParams.isEmpty ? null : queryParams,
      );
      final response = await http.get(uri, headers: widget.authHeaders);
      if (response.statusCode == 200) {
        final data = jsonDecode(response.body) as Map<String, dynamic>;
        if (!mounted) return;
        setState(() {
          _items = data['items'] as List? ?? [];
          _loading = false;
          _error = null;
        });
      } else {
        if (!mounted) return;
        setState(() {
          _loading = false;
          _error = 'Could not load Finance right now.';
        });
      }
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _loading = false;
        _error = 'Could not load Finance right now.';
      });
    }
  }

  void _onSearchChanged(String value) {
    _debounce?.cancel();
    _debounce = Timer(const Duration(milliseconds: 350), () => _fetch(search: value));
  }

  // Real, honest per-invoice fact - due_date, now real (see
  // worker/src/finance.ts) - rather than a fabricated paid/overdue
  // badge the backend genuinely can't support yet.
  String _dueLabel(String? dueDateIso) {
    if (dueDateIso == null) return '';
    final due = DateTime.tryParse(dueDateIso);
    if (due == null) return '';
    final days = due.difference(DateTime.now()).inDays;
    if (days < 0) return 'Overdue ${-days}d';
    if (days == 0) return 'Due today';
    return 'Due ${due.day} ${_monthAbbr(due.month)}';
  }

  String _monthAbbr(int month) {
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    return months[month - 1];
  }

  // Real, simple thousand-separator formatting - no new dependency
  // needed for something this straightforward.
  String _formatAmount(num? amount) {
    if (amount == null) return '0';
    final whole = amount.round().toString();
    final buffer = StringBuffer();
    for (var i = 0; i < whole.length; i++) {
      if (i > 0 && (whole.length - i) % 3 == 0) buffer.write(',');
      buffer.write(whole[i]);
    }
    return buffer.toString();
  }

  @override
  Widget build(BuildContext context) {
    return Container(
      width: double.infinity,
      height: double.infinity,
      color: _void,
      child: Stack(
        children: [
          // Real, deliberate signature element, per the agreed
          // mockup - a quiet, warm bleed at the very top, a small
          // echo of the ember this room grew from. Was designed but
          // never actually carried into this real build until now.
          Positioned(
            top: -120,
            left: 0,
            right: 0,
            child: Center(
              child: Container(
                width: 560,
                height: 380,
                decoration: BoxDecoration(
                  shape: BoxShape.circle,
                  gradient: RadialGradient(
                    colors: [_emberRed.withOpacity(0.42), _emberRed.withOpacity(0.16), _emberRed.withOpacity(0.0)],
                    stops: const [0.0, 0.4, 0.72],
                  ),
                ),
              ),
            ),
          ),
          SafeArea(
            child: Padding(
              padding: const EdgeInsets.all(20),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      Text('FINANCE', style: GoogleFonts.ibmPlexMono(color: _paper, fontSize: 14, fontWeight: FontWeight.w700, letterSpacing: 1.6)),
                      Row(
                        children: [
                          // Real, separate, deliberately narrow bulk-
                          // onboarding path, distinct from voice
                          // capture entirely - a CSV has real,
                          // structured columns, no AI inference
                          // needed. Placed here since customers are
                          // already conceptually relevant to Finance,
                          // given no dedicated customer-list room
                          // exists yet.
                          IconButton(
                            icon: _importingCsv
                                ? const SizedBox(width: 16, height: 16, child: CircularProgressIndicator(strokeWidth: 2))
                                : const Icon(Icons.upload_file_outlined, size: 18),
                            color: _muted,
                            tooltip: 'Import customers from CSV',
                            onPressed: _importingCsv ? null : () => _importCustomersCsv(context),
                          ),
                          // Real, second, separate bulk-onboarding
                          // action, per direct reasoning worked
                          // through with the real, uploaded Invoice
                          // Simple export. Fully settled historical
                          // invoices import unconditionally; genuinely
                          // still-outstanding ones are held via the
                          // existing, proven guard()/Pending
                          // mechanism, never silently changing a
                          // customer's live balance.
                          IconButton(
                            icon: _importingInvoicesCsv
                                ? const SizedBox(width: 16, height: 16, child: CircularProgressIndicator(strokeWidth: 2))
                                : const Icon(Icons.receipt_long_outlined, size: 18),
                            color: _muted,
                            tooltip: 'Import invoices from CSV',
                            onPressed: _importingInvoicesCsv ? null : () => _importInvoicesCsv(context),
                          ),
                          IconButton(
                            tooltip: 'Close',
                            icon: const Icon(Icons.close, size: 18),
                            color: _muted,
                            onPressed: () => Navigator.of(context).pop(),
                          ),
                        ],
                      ),
                    ],
                  ),
                  const SizedBox(height: 16),
                  // Real, primary way to narrow the list, per
                  // ERP_MODE_ARCHITECTURE.md's depth principle -
                  // search does the real work, not a menu of filters.
                  TextField(
                    controller: _searchController,
                    onChanged: _onSearchChanged,
                    style: GoogleFonts.workSans(color: _paper, fontSize: 14),
                    cursorColor: _emberRed,
                    decoration: InputDecoration(
                      prefixIcon: Icon(Icons.search, size: 17, color: _textTertiary),
                      prefixIconConstraints: const BoxConstraints(minWidth: 30),
                      hintText: 'Search invoices, quotations, customers…',
                      hintStyle: GoogleFonts.workSans(color: _textTertiary, fontSize: 14),
                      isDense: true,
                      border: UnderlineInputBorder(borderSide: BorderSide(color: _textTertiary.withOpacity(0.25))),
                      enabledBorder: UnderlineInputBorder(borderSide: BorderSide(color: _textTertiary.withOpacity(0.25))),
                      focusedBorder: UnderlineInputBorder(borderSide: BorderSide(color: _emberRed.withOpacity(0.6))),
                    ),
                  ),
                  if (!_loading && _error == null && _items.isNotEmpty) ...[
                    const SizedBox(height: 14),
                    Row(
                      children: [
                        Text('${_filteredItems.length} ${_filteredItems.length == 1 ? 'item' : 'items'}', style: GoogleFonts.ibmPlexMono(color: _textTertiary, fontSize: 10.5, letterSpacing: 1)),
                        const Spacer(),
                        // Real, honest filter - All / Overdue, not
                        // All/Outstanding/Paid. due_date is the one
                        // real, per-invoice fact that exists; there
                        // is no per-invoice paid status in the
                        // backend, only a customer-level balance.
                        _FilterChip(label: 'All', selected: _filter == 'all', onTap: () => setState(() => _filter = 'all')),
                        const SizedBox(width: 10),
                        _FilterChip(label: 'Overdue', selected: _filter == 'overdue', onTap: () => setState(() => _filter = 'overdue')),
                      ],
                    ),
                  ],
                  const SizedBox(height: 8),
                  if (_loading)
                    const Padding(padding: EdgeInsets.only(top: 24), child: Center(child: CircularProgressIndicator(strokeWidth: 2)))
                  else if (_error != null)
                    Padding(
                      padding: const EdgeInsets.only(top: 24),
                      child: Text(_error!, style: GoogleFonts.workSans(color: _muted, fontStyle: FontStyle.italic)),
                    )
                  else if (_filteredItems.isEmpty)
                    Padding(
                      padding: const EdgeInsets.only(top: 24),
                      child: Text(
                        _items.isEmpty ? 'Nothing real here yet.' : 'Nothing overdue right now.',
                        style: GoogleFonts.workSans(color: _muted, fontStyle: FontStyle.italic),
                      ),
                    )
                  else
                    Expanded(
                      child: ListView.separated(
                        padding: const EdgeInsets.only(top: 8),
                        itemCount: _filteredItems.length,
                        separatorBuilder: (_, __) => Divider(height: 1, color: _textTertiary.withOpacity(0.1)),
                        itemBuilder: (context, index) {
                          final row = _filteredItems[index] as Map<String, dynamic>;
                          final type = row['type'] as String? ?? '';
                          final isInvoice = type == 'invoice';
                          final amount = _formatAmount(row['amount'] as num?);
                          final statusText = isInvoice
                              ? _dueLabel(row['due_date'] as String?)
                              : (row['quotation_status'] as String? ?? '').toUpperCase();
                          final isOverdue = statusText.startsWith('Overdue');
                          // Real, tinted-background pill badge, per
                          // the agreed mockup and the invoice-status
                          // research - not plain, unshaped text.
                          final statusColor = isOverdue ? _emberRed : (isInvoice ? _statusPaid : _statusPending);
                          final statusBg = statusColor.withOpacity(0.14);

                          final documentId = row['id'];
                          final pdfUrl = '/${isInvoice ? 'invoices' : 'quotations'}/$documentId/pdf';

                          return InkWell(
                            onTap: () => openSignedDocument(pdfUrl, widget.authHeaders),
                            child: Padding(
                            padding: const EdgeInsets.symmetric(vertical: 14),
                            child: Row(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              mainAxisAlignment: MainAxisAlignment.spaceBetween,
                              children: [
                                Expanded(
                                  child: Column(
                                    crossAxisAlignment: CrossAxisAlignment.start,
                                    children: [
                                      Text(row['customer_name'] as String? ?? '', style: GoogleFonts.workSans(color: _paper, fontSize: 15, fontWeight: FontWeight.w500)),
                                      const SizedBox(height: 4),
                                      Text(
                                        '${isInvoice ? 'Invoice' : 'Quotation'} · ${row['description'] ?? ''}',
                                        style: GoogleFonts.ibmPlexMono(color: _textTertiary, fontSize: 11),
                                        maxLines: 1,
                                        overflow: TextOverflow.ellipsis,
                                      ),
                                    ],
                                  ),
                                ),
                                const SizedBox(width: 8),
                                // Real, separate, sibling tap target -
                                // not nested inside the view-PDF
                                // InkWell, avoiding any gesture-arena
                                // ambiguity. Per the real, agreed
                                // scope: editing an existing record
                                // only, description/amount/due_date,
                                // no line items.
                                GestureDetector(
                                  onTap: () async {
                                    final saved = await showDialog<bool>(
                                      context: context,
                                      builder: (context) => _EditDocumentDialog(
                                        authHeaders: widget.authHeaders,
                                        documentId: (documentId as num).toInt(),
                                        isInvoice: isInvoice,
                                        initialDescription: row['description'] as String? ?? '',
                                        initialAmount: (row['amount'] as num?)?.toDouble() ?? 0,
                                        initialDueDate: row['due_date'] as String?,
                                      ),
                                    );
                                    if (saved == true) _fetch(search: _searchController.text);
                                  },
                                  child: Padding(
                                    padding: const EdgeInsets.symmetric(horizontal: 4, vertical: 2),
                                    child: Icon(Icons.edit_outlined, size: 16, color: _textTertiary),
                                  ),
                                ),
                                const SizedBox(width: 12),
                                Column(
                                  crossAxisAlignment: CrossAxisAlignment.end,
                                  children: [
                                    Text('R$amount', style: GoogleFonts.workSans(color: _paper, fontSize: 15, fontWeight: FontWeight.w600)),
                                    const SizedBox(height: 6),
                                    if (statusText.isNotEmpty)
                                      Container(
                                        padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                                        decoration: BoxDecoration(color: statusBg, borderRadius: BorderRadius.circular(20)),
                                        child: Text(
                                          statusText.toUpperCase(),
                                          style: GoogleFonts.ibmPlexMono(color: statusColor, fontSize: 9.5, fontWeight: FontWeight.w600, letterSpacing: 0.6),
                                        ),
                                      ),
                                  ],
                                ),
                              ],
                            ),
                            ),
                          );
                        },
                      ),
                    ),
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }

  @override
  void dispose() {
    _debounce?.cancel();
    _searchController.dispose();
    super.dispose();
  }
}

// Real, small, quiet filter control - matches the app's established
// status-badge visual language rather than inventing a new one.
// Real, scoped edit form, per the real, agreed decision: voice
// remains the only way a document is born; this exists purely to
// edit a record that already exists. Description, amount, and
// due_date (invoices only) - no line items, a genuinely separate,
// later piece of work. The deliberate "Save" tap here is itself the
// guard() checkpoint, the same real discipline already governing
// recordPayment/recordInvoice.
class _EditDocumentDialog extends StatefulWidget {
  final Map<String, String> authHeaders;
  final int documentId;
  final bool isInvoice;
  final String initialDescription;
  final double initialAmount;
  final String? initialDueDate;

  const _EditDocumentDialog({
    required this.authHeaders,
    required this.documentId,
    required this.isInvoice,
    required this.initialDescription,
    required this.initialAmount,
    required this.initialDueDate,
  });

  @override
  State<_EditDocumentDialog> createState() => _EditDocumentDialogState();
}

class _EditDocumentDialogState extends State<_EditDocumentDialog> {
  late final TextEditingController _descriptionController;
  late final TextEditingController _amountController;
  DateTime? _dueDate;
  bool _saving = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    _descriptionController = TextEditingController(text: widget.initialDescription);
    _amountController = TextEditingController(text: widget.initialAmount.toStringAsFixed(2));
    _dueDate = widget.initialDueDate != null ? DateTime.tryParse(widget.initialDueDate!) : null;
  }

  Future<void> _save() async {
    final amount = double.tryParse(_amountController.text.trim());
    if (amount == null) {
      setState(() => _error = 'Amount must be a real number.');
      return;
    }
    setState(() {
      _saving = true;
      _error = null;
    });
    try {
      final path = widget.isInvoice ? 'invoices' : 'quotations';
      final body = <String, dynamic>{
        'description': _descriptionController.text.trim(),
        'amount': amount,
        if (widget.isInvoice && _dueDate != null) 'due_date': _dueDate!.toIso8601String(),
      };
      final response = await http.patch(
        Uri.parse('$officeApiBase/$path/${widget.documentId}'),
        headers: {...widget.authHeaders, 'Content-Type': 'application/json'},
        body: jsonEncode(body),
      );
      if (!mounted) return;
      if (response.statusCode == 200) {
        Navigator.of(context).pop(true);
      } else {
        setState(() {
          _saving = false;
          _error = 'Could not save. Try again.';
        });
      }
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _saving = false;
        _error = 'Could not save. Try again.';
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    return Dialog(
      backgroundColor: _void,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16), side: BorderSide(color: _textTertiary.withOpacity(0.2))),
      child: Padding(
        padding: const EdgeInsets.all(20),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              'EDIT ${widget.isInvoice ? 'INVOICE' : 'QUOTATION'}',
              style: GoogleFonts.ibmPlexMono(color: _paper, fontSize: 13, fontWeight: FontWeight.w700, letterSpacing: 1.4),
            ),
            const SizedBox(height: 18),
            Text('Description', style: GoogleFonts.ibmPlexMono(color: _textTertiary, fontSize: 10.5, letterSpacing: 0.8)),
            const SizedBox(height: 6),
            TextField(
              controller: _descriptionController,
              style: GoogleFonts.workSans(color: _paper, fontSize: 14),
              cursorColor: _emberRed,
              maxLines: 2,
              decoration: InputDecoration(
                isDense: true,
                border: UnderlineInputBorder(borderSide: BorderSide(color: _textTertiary.withOpacity(0.25))),
                enabledBorder: UnderlineInputBorder(borderSide: BorderSide(color: _textTertiary.withOpacity(0.25))),
                focusedBorder: UnderlineInputBorder(borderSide: BorderSide(color: _emberRed.withOpacity(0.6))),
              ),
            ),
            const SizedBox(height: 16),
            Text('Amount (R)', style: GoogleFonts.ibmPlexMono(color: _textTertiary, fontSize: 10.5, letterSpacing: 0.8)),
            const SizedBox(height: 6),
            TextField(
              controller: _amountController,
              style: GoogleFonts.workSans(color: _paper, fontSize: 14),
              cursorColor: _emberRed,
              keyboardType: const TextInputType.numberWithOptions(decimal: true),
              decoration: InputDecoration(
                isDense: true,
                border: UnderlineInputBorder(borderSide: BorderSide(color: _textTertiary.withOpacity(0.25))),
                enabledBorder: UnderlineInputBorder(borderSide: BorderSide(color: _textTertiary.withOpacity(0.25))),
                focusedBorder: UnderlineInputBorder(borderSide: BorderSide(color: _emberRed.withOpacity(0.6))),
              ),
            ),
            if (widget.isInvoice) ...[
              const SizedBox(height: 16),
              Text('Due date', style: GoogleFonts.ibmPlexMono(color: _textTertiary, fontSize: 10.5, letterSpacing: 0.8)),
              const SizedBox(height: 6),
              GestureDetector(
                onTap: () async {
                  final picked = await showDatePicker(
                    context: context,
                    initialDate: _dueDate ?? DateTime.now(),
                    firstDate: DateTime(2020),
                    lastDate: DateTime(2035),
                  );
                  if (picked != null) setState(() => _dueDate = picked);
                },
                child: Padding(
                  padding: const EdgeInsets.symmetric(vertical: 8),
                  child: Text(
                    _dueDate != null ? '${_dueDate!.day} ${_dueDate!.month}/${_dueDate!.year}' : 'Not set',
                    style: GoogleFonts.workSans(color: _paper, fontSize: 14),
                  ),
                ),
              ),
            ],
            if (_error != null) ...[
              const SizedBox(height: 12),
              Text(_error!, style: GoogleFonts.workSans(color: _emberRed, fontSize: 12)),
            ],
            const SizedBox(height: 20),
            Row(
              mainAxisAlignment: MainAxisAlignment.end,
              children: [
                TextButton(
                  onPressed: _saving ? null : () => Navigator.of(context).pop(false),
                  child: Text('Cancel', style: GoogleFonts.workSans(color: _muted)),
                ),
                const SizedBox(width: 8),
                TextButton(
                  onPressed: _saving ? null : _save,
                  child: _saving
                      ? const SizedBox(width: 16, height: 16, child: CircularProgressIndicator(strokeWidth: 2))
                      : Text('Save', style: GoogleFonts.workSans(color: _emberRed, fontWeight: FontWeight.w600)),
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }

  @override
  void dispose() {
    _descriptionController.dispose();
    _amountController.dispose();
    super.dispose();
  }
}

// Real, functional room, per direct instruction: pending actions
// already have real, working confirm/reject endpoints - genuinely
// reviewing what voice already created, the real human checkpoint
// guard() exists for. Not a placeholder, not search/list/detail like
// Finance - a real, different, simpler shape: a queue to work
// through.
class _PendingRoomContent extends StatefulWidget {
  final Map<String, String> authHeaders;
  const _PendingRoomContent({required this.authHeaders});

  @override
  State<_PendingRoomContent> createState() => _PendingRoomContentState();
}

class _PendingRoomContentState extends State<_PendingRoomContent> {
  List<dynamic> _items = [];
  bool _loading = true;
  String? _error;
  final Set<int> _busyIds = {};

  @override
  void initState() {
    super.initState();
    _fetch();
  }

  Future<void> _fetch() async {
    setState(() => _loading = true);
    try {
      final response = await http.get(Uri.parse('$officeApiBase/actions/pending'), headers: widget.authHeaders);
      if (response.statusCode == 200) {
        final data = jsonDecode(response.body) as Map<String, dynamic>;
        if (!mounted) return;
        setState(() {
          _items = data['pending'] as List? ?? [];
          _loading = false;
          _error = null;
        });
      } else {
        if (!mounted) return;
        setState(() {
          _loading = false;
          _error = 'Could not load Pending right now.';
        });
      }
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _loading = false;
        _error = 'Could not load Pending right now.';
      });
    }
  }

  Future<void> _resolve(int id, String action) async {
    setState(() => _busyIds.add(id));
    try {
      final response = await http.post(Uri.parse('$officeApiBase/actions/$id/$action'), headers: widget.authHeaders);
      if (!mounted) return;
      if (response.statusCode == 200) {
        setState(() {
          _items = _items.where((item) => (item as Map<String, dynamic>)['id'] != id).toList();
          _busyIds.remove(id);
        });
      } else {
        setState(() => _busyIds.remove(id));
      }
    } catch (_) {
      if (!mounted) return;
      setState(() => _busyIds.remove(id));
    }
  }

  @override
  Widget build(BuildContext context) {
    return Container(
      width: double.infinity,
      height: double.infinity,
      color: _void,
      child: SafeArea(
        child: Padding(
          padding: const EdgeInsets.all(20),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  Text('PENDING', style: GoogleFonts.ibmPlexMono(color: _paper, fontSize: 14, fontWeight: FontWeight.w700, letterSpacing: 1.6)),
                  IconButton(
                    tooltip: 'Close',
                    icon: const Icon(Icons.close, size: 18),
                    color: _muted,
                    onPressed: () => Navigator.of(context).pop(),
                  ),
                ],
              ),
              const SizedBox(height: 20),
              if (_loading)
                const Padding(padding: EdgeInsets.only(top: 24), child: Center(child: CircularProgressIndicator(strokeWidth: 2)))
              else if (_error != null)
                Padding(padding: const EdgeInsets.only(top: 24), child: Text(_error!, style: GoogleFonts.workSans(color: _muted, fontStyle: FontStyle.italic)))
              else if (_items.isEmpty)
                Padding(padding: const EdgeInsets.only(top: 24), child: Text('Nothing waiting on you right now.', style: GoogleFonts.workSans(color: _muted, fontStyle: FontStyle.italic)))
              else
                Expanded(
                  child: ListView.separated(
                    itemCount: _items.length,
                    separatorBuilder: (_, __) => Divider(height: 1, color: _textTertiary.withOpacity(0.1)),
                    itemBuilder: (context, index) {
                      final item = _items[index] as Map<String, dynamic>;
                      final id = item['id'] as int;
                      final type = item['type'] as String? ?? '';
                      final transcript = item['source_transcript'] as String? ?? '';
                      final busy = _busyIds.contains(id);
                      return Padding(
                        padding: const EdgeInsets.symmetric(vertical: 14),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(type.toUpperCase(), style: GoogleFonts.ibmPlexMono(color: _emberSage, fontSize: 10.5, fontWeight: FontWeight.w600, letterSpacing: 0.8)),
                            const SizedBox(height: 6),
                            Text(transcript, style: GoogleFonts.workSans(color: _paper, fontSize: 14)),
                            const SizedBox(height: 12),
                            if (busy)
                              const SizedBox(width: 16, height: 16, child: CircularProgressIndicator(strokeWidth: 2))
                            else
                              Row(
                                children: [
                                  TextButton(
                                    onPressed: () => _resolve(id, 'confirm'),
                                    child: Text(_confirmLabel(type), style: GoogleFonts.workSans(color: _emberSage, fontWeight: FontWeight.w600)),
                                  ),
                                  const SizedBox(width: 8),
                                  TextButton(
                                    onPressed: () => _resolve(id, 'reject'),
                                    child: Text(_rejectLabel(type), style: GoogleFonts.workSans(color: _muted)),
                                  ),
                                ],
                              ),
                          ],
                        ),
                      );
                    },
                  ),
                ),
            ],
          ),
        ),
      ),
    );
  }
}

// Real, second ERP-mode module. Purchase orders are the real hub -
// each one already carries a real, computed document-completeness
// status and its own line items, verified working before this was
// built. No PDF exists for purchase orders (confirmed directly) -
// tapping a row shows real line items in a dialog instead, an
// honest difference from Finance's tap-to-view-PDF, not a gap.
class _SuppliersRoomContent extends StatefulWidget {
  final Map<String, String> authHeaders;
  const _SuppliersRoomContent({required this.authHeaders});

  @override
  State<_SuppliersRoomContent> createState() => _SuppliersRoomContentState();
}

class _SuppliersRoomContentState extends State<_SuppliersRoomContent> {
  final _searchController = TextEditingController();
  Timer? _debounce;
  List<dynamic> _items = [];
  bool _loading = true;
  String? _error;

  @override
  void initState() {
    super.initState();
    _fetch();
  }

  Future<void> _fetch({String? search}) async {
    setState(() => _loading = true);
    try {
      final queryParams = <String, String>{};
      if (search != null && search.trim().isNotEmpty) {
        queryParams['search'] = search.trim();
      }
      final uri = Uri.parse('$officeApiBase/debug/suppliers-list').replace(
        queryParameters: queryParams.isEmpty ? null : queryParams,
      );
      final response = await http.get(uri, headers: widget.authHeaders);
      if (response.statusCode == 200) {
        final data = jsonDecode(response.body) as Map<String, dynamic>;
        if (!mounted) return;
        setState(() {
          _items = data['items'] as List? ?? [];
          _loading = false;
          _error = null;
        });
      } else {
        if (!mounted) return;
        setState(() {
          _loading = false;
          _error = 'Could not load Suppliers right now.';
        });
      }
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _loading = false;
        _error = 'Could not load Suppliers right now.';
      });
    }
  }

  void _onSearchChanged(String value) {
    _debounce?.cancel();
    _debounce = Timer(const Duration(milliseconds: 350), () => _fetch(search: value));
  }

  // Real, honest status colors - matching the already-computed,
  // real document-completeness status, not inventing a new scheme.
  Color _statusColor(String status) {
    if (status == 'closed') return _statusPaid;
    if (status.contains('awaiting invoice')) return _statusPending;
    return _textTertiary;
  }

  void _showLineItems(Map<String, dynamic> order) {
    final lineItems = order['lineItems'] as List? ?? [];
    showDialog(
      context: context,
      builder: (context) => Dialog(
        backgroundColor: _void,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16), side: BorderSide(color: _textTertiary.withOpacity(0.2))),
        child: Padding(
          padding: const EdgeInsets.all(20),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                (order['supplier_name'] as String? ?? 'SUPPLIER').toUpperCase(),
                style: GoogleFonts.ibmPlexMono(color: _paper, fontSize: 13, fontWeight: FontWeight.w700, letterSpacing: 1.2),
              ),
              const SizedBox(height: 16),
              if (lineItems.isEmpty)
                Text('No line items recorded.', style: GoogleFonts.workSans(color: _muted, fontStyle: FontStyle.italic))
              else
                ConstrainedBox(
                  constraints: BoxConstraints(maxHeight: MediaQuery.of(context).size.height * 0.4),
                  child: ListView.separated(
                    shrinkWrap: true,
                    itemCount: lineItems.length,
                    separatorBuilder: (_, __) => Divider(height: 1, color: _textTertiary.withOpacity(0.1)),
                    itemBuilder: (context, index) {
                      final item = lineItems[index] as Map<String, dynamic>;
                      final qty = item['quantity_ordered'];
                      final unit = item['unit'] as String? ?? '';
                      final price = (item['unit_price_expected'] as num?)?.toDouble();
                      return Padding(
                        padding: const EdgeInsets.symmetric(vertical: 10),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(item['description'] as String? ?? '', style: GoogleFonts.workSans(color: _paper, fontSize: 14)),
                            const SizedBox(height: 3),
                            Text(
                              '$qty $unit${price != null ? ' · R${price.toStringAsFixed(2)}' : ''}',
                              style: GoogleFonts.ibmPlexMono(color: _textTertiary, fontSize: 11),
                            ),
                          ],
                        ),
                      );
                    },
                  ),
                ),
              const SizedBox(height: 16),
              // Real, second phase, per direct instruction: the
              // stock-discrepancy piece deliberately deferred out of
              // the new Stock room — naturally per-supplier, so it
              // lives here instead, reusing this same real dialog
              // rather than a new top-level screen.
              Align(
                alignment: Alignment.centerLeft,
                child: InkWell(
                  onTap: () {
                    final supplierId = order['supplier_id'];
                    if (supplierId is int) {
                      showDialog(
                        context: context,
                        builder: (context) => _DiscrepanciesDialog(supplierId: supplierId, authHeaders: widget.authHeaders),
                      );
                    }
                  },
                  child: Text(
                    'View Discrepancies',
                    style: GoogleFonts.workSans(color: _officeAccent, fontWeight: FontWeight.w600, decoration: TextDecoration.underline),
                  ),
                ),
              ),
              const SizedBox(height: 12),
              Align(
                alignment: Alignment.centerRight,
                child: TextButton(
                  onPressed: () => Navigator.of(context).pop(),
                  child: Text('Close', style: GoogleFonts.workSans(color: _emberPurple, fontWeight: FontWeight.w600)),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    return Container(
      width: double.infinity,
      height: double.infinity,
      color: _void,
      child: SafeArea(
        child: Padding(
          padding: const EdgeInsets.all(20),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  Text('SUPPLIERS', style: GoogleFonts.ibmPlexMono(color: _paper, fontSize: 14, fontWeight: FontWeight.w700, letterSpacing: 1.6)),
                  IconButton(
                    tooltip: 'Close',
                    icon: const Icon(Icons.close, size: 18),
                    color: _muted,
                    onPressed: () => Navigator.of(context).pop(),
                  ),
                ],
              ),
              const SizedBox(height: 16),
              TextField(
                controller: _searchController,
                onChanged: _onSearchChanged,
                style: GoogleFonts.workSans(color: _paper, fontSize: 14),
                cursorColor: _emberPurple,
                decoration: InputDecoration(
                  prefixIcon: Icon(Icons.search, size: 17, color: _textTertiary),
                  prefixIconConstraints: const BoxConstraints(minWidth: 30),
                  hintText: 'Search purchase orders, suppliers…',
                  hintStyle: GoogleFonts.workSans(color: _textTertiary, fontSize: 14),
                  isDense: true,
                  border: UnderlineInputBorder(borderSide: BorderSide(color: _textTertiary.withOpacity(0.25))),
                  enabledBorder: UnderlineInputBorder(borderSide: BorderSide(color: _textTertiary.withOpacity(0.25))),
                  focusedBorder: UnderlineInputBorder(borderSide: BorderSide(color: _emberPurple.withOpacity(0.6))),
                ),
              ),
              if (!_loading && _error == null && _items.isNotEmpty) ...[
                const SizedBox(height: 14),
                Text('${_items.length} ${_items.length == 1 ? 'order' : 'orders'}', style: GoogleFonts.ibmPlexMono(color: _textTertiary, fontSize: 10.5, letterSpacing: 1)),
              ],
              const SizedBox(height: 8),
              if (_loading)
                const Padding(padding: EdgeInsets.only(top: 24), child: Center(child: CircularProgressIndicator(strokeWidth: 2)))
              else if (_error != null)
                Padding(padding: const EdgeInsets.only(top: 24), child: Text(_error!, style: GoogleFonts.workSans(color: _muted, fontStyle: FontStyle.italic)))
              else if (_items.isEmpty)
                Padding(padding: const EdgeInsets.only(top: 24), child: Text('Nothing real here yet.', style: GoogleFonts.workSans(color: _muted, fontStyle: FontStyle.italic)))
              else
                Expanded(
                  child: ListView.separated(
                    padding: const EdgeInsets.only(top: 8),
                    itemCount: _items.length,
                    separatorBuilder: (_, __) => Divider(height: 1, color: _textTertiary.withOpacity(0.1)),
                    itemBuilder: (context, index) {
                      final order = _items[index] as Map<String, dynamic>;
                      final status = order['documentStatus'] as String? ?? '';
                      final statusColor = _statusColor(status);
                      return InkWell(
                        onTap: () => _showLineItems(order),
                        child: Padding(
                          padding: const EdgeInsets.symmetric(vertical: 14),
                          child: Row(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            mainAxisAlignment: MainAxisAlignment.spaceBetween,
                            children: [
                              Expanded(
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Text(order['supplier_name'] as String? ?? 'Unknown supplier', style: GoogleFonts.workSans(color: _paper, fontSize: 15, fontWeight: FontWeight.w500)),
                                    const SizedBox(height: 4),
                                    Text(
                                      order['description'] as String? ?? '',
                                      style: GoogleFonts.ibmPlexMono(color: _textTertiary, fontSize: 11),
                                      maxLines: 1,
                                      overflow: TextOverflow.ellipsis,
                                    ),
                                  ],
                                ),
                              ),
                              const SizedBox(width: 12),
                              Container(
                                padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                                decoration: BoxDecoration(color: statusColor.withOpacity(0.14), borderRadius: BorderRadius.circular(20)),
                                child: Text(
                                  status.toUpperCase(),
                                  style: GoogleFonts.ibmPlexMono(color: statusColor, fontSize: 9, fontWeight: FontWeight.w600, letterSpacing: 0.4),
                                ),
                              ),
                            ],
                          ),
                        ),
                      );
                    },
                  ),
                ),
            ],
          ),
        ),
      ),
    );
  }

  @override
  void dispose() {
    _debounce?.cancel();
    _searchController.dispose();
    super.dispose();
  }
}

// Real, new dialog, per direct instruction, discoverability phase 2:
// lists real open discrepancies for one supplier and lets each be
// resolved in place — reason, resolution, and an optional credit
// amount, matching recordVarianceDisposition's real parameters
// directly rather than inventing a different shape. A resolved item
// disappears from the list on success, since getOpenDiscrepanciesForSupplier
// only ever returns genuinely open ones.
class _DiscrepanciesDialog extends StatefulWidget {
  final int supplierId;
  final Map<String, String> authHeaders;
  const _DiscrepanciesDialog({required this.supplierId, required this.authHeaders});

  @override
  State<_DiscrepanciesDialog> createState() => _DiscrepanciesDialogState();
}

class _DiscrepanciesDialogState extends State<_DiscrepanciesDialog> {
  List<dynamic> _items = [];
  bool _loading = true;
  String? _error;
  int? _resolvingId;
  final Map<int, TextEditingController> _reasonControllers = {};
  final Map<int, TextEditingController> _resolutionControllers = {};
  final Map<int, TextEditingController> _creditControllers = {};

  @override
  void initState() {
    super.initState();
    _fetch();
  }

  @override
  void dispose() {
    for (final c in _reasonControllers.values) c.dispose();
    for (final c in _resolutionControllers.values) c.dispose();
    for (final c in _creditControllers.values) c.dispose();
    super.dispose();
  }

  Future<void> _fetch() async {
    setState(() => _loading = true);
    try {
      final uri = Uri.parse('$officeApiBase/suppliers/${widget.supplierId}/discrepancies');
      final response = await http.get(uri, headers: widget.authHeaders);
      if (!mounted) return;
      if (response.statusCode == 200) {
        final data = jsonDecode(response.body) as Map<String, dynamic>;
        setState(() {
          _items = data['discrepancies'] as List? ?? [];
          _loading = false;
          _error = null;
        });
      } else {
        setState(() {
          _loading = false;
          _error = 'Could not load discrepancies right now.';
        });
      }
    } catch (_) {
      if (mounted) {
        setState(() {
          _loading = false;
          _error = 'Could not load discrepancies right now.';
        });
      }
    }
  }

  Future<void> _resolve(int grnLineItemId) async {
    final resolution = _resolutionControllers[grnLineItemId]?.text.trim() ?? '';
    if (resolution.isEmpty) return;
    setState(() => _resolvingId = grnLineItemId);
    try {
      final reason = _reasonControllers[grnLineItemId]?.text.trim();
      final creditText = _creditControllers[grnLineItemId]?.text.trim();
      final creditAmount = creditText != null && creditText.isNotEmpty ? double.tryParse(creditText) : null;
      final uri = Uri.parse('$officeApiBase/suppliers/discrepancies/$grnLineItemId/resolve');
      final response = await http.post(
        uri,
        headers: {...widget.authHeaders, 'Content-Type': 'application/json'},
        body: jsonEncode({
          'resolution': resolution,
          if (reason != null && reason.isNotEmpty) 'reason': reason,
          if (creditAmount != null) 'creditAmount': creditAmount,
        }),
      );
      if (!mounted) return;
      if (response.statusCode == 200) {
        await _fetch();
        setState(() => _resolvingId = null);
      } else {
        setState(() => _resolvingId = null);
      }
    } catch (_) {
      if (mounted) setState(() => _resolvingId = null);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Dialog(
      backgroundColor: _void,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16), side: BorderSide(color: _textTertiary.withOpacity(0.2))),
      child: Padding(
        padding: const EdgeInsets.all(20),
        child: ConstrainedBox(
          constraints: BoxConstraints(maxHeight: MediaQuery.of(context).size.height * 0.7),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text('DISCREPANCIES', style: GoogleFonts.ibmPlexMono(color: _paper, fontSize: 13, fontWeight: FontWeight.w700, letterSpacing: 1.2)),
              const SizedBox(height: 16),
              if (_loading)
                const Center(child: Padding(padding: EdgeInsets.symmetric(vertical: 8), child: SizedBox(height: 18, width: 18, child: CircularProgressIndicator(strokeWidth: 2))))
              else if (_error != null)
                Text(_error!, style: GoogleFonts.workSans(color: _muted, fontStyle: FontStyle.italic, fontSize: 13))
              else if (_items.isEmpty)
                Text('No open discrepancies for this supplier.', style: GoogleFonts.workSans(color: _muted, fontStyle: FontStyle.italic, fontSize: 13))
              else
                Flexible(
                  child: ListView.separated(
                    shrinkWrap: true,
                    itemCount: _items.length,
                    separatorBuilder: (_, __) => Divider(height: 1, color: _textTertiary.withOpacity(0.1)),
                    itemBuilder: (context, index) {
                      final item = _items[index] as Map<String, dynamic>;
                      final id = item['grnLineItemId'] as int;
                      final variance = (item['variance'] as num?)?.toDouble() ?? 0;
                      final busy = _resolvingId == id;
                      _reasonControllers.putIfAbsent(id, () => TextEditingController());
                      _resolutionControllers.putIfAbsent(id, () => TextEditingController());
                      _creditControllers.putIfAbsent(id, () => TextEditingController());
                      return Padding(
                        padding: const EdgeInsets.symmetric(vertical: 10),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(item['description'] as String? ?? '', style: GoogleFonts.workSans(color: _paper, fontSize: 14)),
                            const SizedBox(height: 3),
                            Text('Variance: $variance', style: GoogleFonts.ibmPlexMono(color: _emberPurple, fontSize: 11)),
                            const SizedBox(height: 8),
                            TextField(
                              controller: _reasonControllers[id],
                              style: GoogleFonts.workSans(color: _paper, fontSize: 13),
                              decoration: InputDecoration(isDense: true, hintText: 'Reason (optional)', hintStyle: GoogleFonts.workSans(color: _textTertiary, fontSize: 13), border: const UnderlineInputBorder()),
                            ),
                            const SizedBox(height: 6),
                            TextField(
                              controller: _resolutionControllers[id],
                              style: GoogleFonts.workSans(color: _paper, fontSize: 13),
                              decoration: InputDecoration(isDense: true, hintText: 'Resolution (e.g. accepted, credit, write-off)', hintStyle: GoogleFonts.workSans(color: _textTertiary, fontSize: 13), border: const UnderlineInputBorder()),
                            ),
                            const SizedBox(height: 6),
                            TextField(
                              controller: _creditControllers[id],
                              keyboardType: TextInputType.number,
                              style: GoogleFonts.workSans(color: _paper, fontSize: 13),
                              decoration: InputDecoration(isDense: true, hintText: 'Credit amount (optional)', hintStyle: GoogleFonts.workSans(color: _textTertiary, fontSize: 13), border: const UnderlineInputBorder()),
                            ),
                            const SizedBox(height: 8),
                            Align(
                              alignment: Alignment.centerRight,
                              child: busy
                                  ? const SizedBox(height: 16, width: 16, child: CircularProgressIndicator(strokeWidth: 2))
                                  : InkWell(
                                      onTap: () => _resolve(id),
                                      child: Padding(
                                        padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 4),
                                        child: Text('RESOLVE', style: GoogleFonts.ibmPlexMono(color: _confirmedGreen, fontSize: 10.5, letterSpacing: 0.8, fontWeight: FontWeight.w700)),
                                      ),
                                    ),
                            ),
                          ],
                        ),
                      );
                    },
                  ),
                ),
              const SizedBox(height: 12),
              Align(
                alignment: Alignment.centerRight,
                child: TextButton(
                  onPressed: () => Navigator.of(context).pop(),
                  child: Text('Close', style: GoogleFonts.workSans(color: _breathe, fontWeight: FontWeight.w600)),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

// Real, fourth ERP-mode module. Tasks link to either a customer or a
// character - the backend already joins whichever is set. Marking a
// task done is a direct, real action against the already-existing
// done/completed_at fields.
class _TasksRoomContent extends StatefulWidget {
  final Map<String, String> authHeaders;
  const _TasksRoomContent({required this.authHeaders});

  @override
  State<_TasksRoomContent> createState() => _TasksRoomContentState();
}

class _TasksRoomContentState extends State<_TasksRoomContent> {
  final _searchController = TextEditingController();
  Timer? _debounce;
  List<dynamic> _items = [];
  bool _loading = true;
  String? _error;
  final Set<int> _busyIds = {};

  @override
  void initState() {
    super.initState();
    _fetch();
  }

  Future<void> _fetch({String? search}) async {
    setState(() => _loading = true);
    try {
      final queryParams = <String, String>{};
      if (search != null && search.trim().isNotEmpty) {
        queryParams['search'] = search.trim();
      }
      final uri = Uri.parse('$officeApiBase/debug/tasks-list').replace(
        queryParameters: queryParams.isEmpty ? null : queryParams,
      );
      final response = await http.get(uri, headers: widget.authHeaders);
      if (response.statusCode == 200) {
        final data = jsonDecode(response.body) as Map<String, dynamic>;
        if (!mounted) return;
        setState(() {
          _items = data['items'] as List? ?? [];
          _loading = false;
          _error = null;
        });
      } else {
        if (!mounted) return;
        setState(() {
          _loading = false;
          _error = 'Could not load Tasks right now.';
        });
      }
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _loading = false;
        _error = 'Could not load Tasks right now.';
      });
    }
  }

  void _onSearchChanged(String value) {
    _debounce?.cancel();
    _debounce = Timer(const Duration(milliseconds: 350), () => _fetch(search: value));
  }

  Future<void> _markDone(int id) async {
    setState(() => _busyIds.add(id));
    try {
      final response = await http.post(Uri.parse('$officeApiBase/tasks/$id/done'), headers: widget.authHeaders);
      if (!mounted) return;
      if (response.statusCode == 200) {
        setState(() {
          final index = _items.indexWhere((item) => (item as Map<String, dynamic>)['id'] == id);
          if (index != -1) (_items[index] as Map<String, dynamic>)['done'] = 1;
          _busyIds.remove(id);
        });
      } else {
        setState(() => _busyIds.remove(id));
      }
    } catch (_) {
      if (!mounted) return;
      setState(() => _busyIds.remove(id));
    }
  }

  @override
  Widget build(BuildContext context) {
    return Container(
      width: double.infinity,
      height: double.infinity,
      color: _void,
      child: SafeArea(
        child: Padding(
          padding: const EdgeInsets.all(20),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  Text('TASKS', style: GoogleFonts.ibmPlexMono(color: _paper, fontSize: 14, fontWeight: FontWeight.w700, letterSpacing: 1.6)),
                  IconButton(
                    tooltip: 'Close',
                    icon: const Icon(Icons.close, size: 18),
                    color: _muted,
                    onPressed: () => Navigator.of(context).pop(),
                  ),
                ],
              ),
              const SizedBox(height: 16),
              TextField(
                controller: _searchController,
                onChanged: _onSearchChanged,
                style: GoogleFonts.workSans(color: _paper, fontSize: 14),
                cursorColor: _emberAmber,
                decoration: InputDecoration(
                  prefixIcon: Icon(Icons.search, size: 17, color: _textTertiary),
                  prefixIconConstraints: const BoxConstraints(minWidth: 30),
                  hintText: 'Search tasks…',
                  hintStyle: GoogleFonts.workSans(color: _textTertiary, fontSize: 14),
                  isDense: true,
                  border: UnderlineInputBorder(borderSide: BorderSide(color: _textTertiary.withOpacity(0.25))),
                  enabledBorder: UnderlineInputBorder(borderSide: BorderSide(color: _textTertiary.withOpacity(0.25))),
                  focusedBorder: UnderlineInputBorder(borderSide: BorderSide(color: _emberAmber.withOpacity(0.6))),
                ),
              ),
              const SizedBox(height: 8),
              if (_loading)
                const Padding(padding: EdgeInsets.only(top: 24), child: Center(child: CircularProgressIndicator(strokeWidth: 2)))
              else if (_error != null)
                Padding(padding: const EdgeInsets.only(top: 24), child: Text(_error!, style: GoogleFonts.workSans(color: _muted, fontStyle: FontStyle.italic)))
              else if (_items.isEmpty)
                Padding(padding: const EdgeInsets.only(top: 24), child: Text('Nothing real here yet.', style: GoogleFonts.workSans(color: _muted, fontStyle: FontStyle.italic)))
              else
                Expanded(
                  child: ListView.separated(
                    padding: const EdgeInsets.only(top: 8),
                    itemCount: _items.length,
                    separatorBuilder: (_, __) => Divider(height: 1, color: _textTertiary.withOpacity(0.1)),
                    itemBuilder: (context, index) {
                      final task = _items[index] as Map<String, dynamic>;
                      final id = task['id'] as int;
                      final done = task['done'] == 1 || task['done'] == true;
                      final who = (task['customer_name'] as String?) ?? (task['character_name'] as String?);
                      final busy = _busyIds.contains(id);
                      return Padding(
                        padding: const EdgeInsets.symmetric(vertical: 12),
                        child: Row(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            if (busy)
                              const Padding(
                                padding: EdgeInsets.only(top: 2, right: 12),
                                child: SizedBox(width: 16, height: 16, child: CircularProgressIndicator(strokeWidth: 2)),
                              )
                            else
                              GestureDetector(
                                onTap: done ? null : () => _markDone(id),
                                child: Padding(
                                  padding: const EdgeInsets.only(top: 1, right: 12),
                                  child: Icon(
                                    done ? Icons.check_circle : Icons.radio_button_unchecked,
                                    size: 18,
                                    color: done ? _emberAmber : _textTertiary,
                                  ),
                                ),
                              ),
                            Expanded(
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Text(
                                    task['description'] as String? ?? '',
                                    style: GoogleFonts.workSans(
                                      color: done ? _muted : _paper,
                                      fontSize: 14,
                                      decoration: done ? TextDecoration.lineThrough : TextDecoration.none,
                                    ),
                                  ),
                                  if (who != null) ...[
                                    const SizedBox(height: 3),
                                    Text(who, style: GoogleFonts.ibmPlexMono(color: _textTertiary, fontSize: 11)),
                                  ],
                                ],
                              ),
                            ),
                          ],
                        ),
                      );
                    },
                  ),
                ),
            ],
          ),
        ),
      ),
    );
  }

  @override
  void dispose() {
    _debounce?.cancel();
    _searchController.dispose();
    super.dispose();
  }
}

// Real, fifth ERP-mode module. Uses /debug/schedule directly - no new
// endpoint needed, already returns customer_name joined and a real
// 14-day window. No search - the date window already bounds the data
// to a genuinely small, glanceable set.
class _SchedulerRoomContent extends StatefulWidget {
  final Map<String, String> authHeaders;
  const _SchedulerRoomContent({required this.authHeaders});

  @override
  State<_SchedulerRoomContent> createState() => _SchedulerRoomContentState();
}

class _SchedulerRoomContentState extends State<_SchedulerRoomContent> {
  List<dynamic> _items = [];
  bool _loading = true;
  String? _error;

  @override
  void initState() {
    super.initState();
    _fetch();
  }

  Future<void> _fetch() async {
    try {
      final response = await http.get(Uri.parse('$officeApiBase/debug/schedule'), headers: widget.authHeaders);
      if (response.statusCode == 200) {
        final data = jsonDecode(response.body) as Map<String, dynamic>;
        if (!mounted) return;
        setState(() {
          _items = data['schedule'] as List? ?? [];
          _loading = false;
          _error = null;
        });
      } else {
        if (!mounted) return;
        setState(() {
          _loading = false;
          _error = 'Could not load Scheduler right now.';
        });
      }
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _loading = false;
        _error = 'Could not load Scheduler right now.';
      });
    }
  }

  String _formatDate(String? iso) {
    if (iso == null) return '';
    final date = DateTime.tryParse(iso);
    if (date == null) return iso;
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    return '${date.day} ${months[date.month - 1]}';
  }

  // Real, first, deliberately narrow calendar action, per
  // CALENDAR_INTEGRATION_ARCHITECTURE.md: hand off to the device's own
  // calendar app, pre-filled - the person taps save themselves. No
  // WRITE_CALENDAR permission request in this first version. All-day,
  // since a real date was extracted from voice, never a specific time
  // - honest about what's actually known, not invented.
  Future<void> _addToCalendar(Map<String, dynamic> job) async {
    final iso = job['scheduled_date'] as String?;
    if (iso == null) return;
    final date = DateTime.tryParse(iso);
    if (date == null) return;
    final customer = job['customer_name'] as String? ?? '';
    final description = job['description'] as String? ?? '';
    final event = CalendarEvent(
      title: customer.isNotEmpty ? '$customer — $description' : description,
      startDate: date,
      isAllDay: true,
      description: description,
    );
    await NativeCalendar.openCalendarWithEvent(event);
  }

  @override
  Widget build(BuildContext context) {
    return Container(
      width: double.infinity,
      height: double.infinity,
      color: _void,
      child: SafeArea(
        child: Padding(
          padding: const EdgeInsets.all(20),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  Text('SCHEDULER', style: GoogleFonts.ibmPlexMono(color: _paper, fontSize: 14, fontWeight: FontWeight.w700, letterSpacing: 1.6)),
                  IconButton(
                    tooltip: 'Close',
                    icon: const Icon(Icons.close, size: 18),
                    color: _muted,
                    onPressed: () => Navigator.of(context).pop(),
                  ),
                ],
              ),
              const SizedBox(height: 8),
              Text('Next 14 days', style: GoogleFonts.ibmPlexMono(color: _textTertiary, fontSize: 10.5, letterSpacing: 1)),
              const SizedBox(height: 16),
              if (_loading)
                const Padding(padding: EdgeInsets.only(top: 24), child: Center(child: CircularProgressIndicator(strokeWidth: 2)))
              else if (_error != null)
                Padding(padding: const EdgeInsets.only(top: 24), child: Text(_error!, style: GoogleFonts.workSans(color: _muted, fontStyle: FontStyle.italic)))
              else if (_items.isEmpty)
                Padding(padding: const EdgeInsets.only(top: 24), child: Text('Nothing scheduled in the next 14 days.', style: GoogleFonts.workSans(color: _muted, fontStyle: FontStyle.italic)))
              else
                Expanded(
                  child: ListView.separated(
                    itemCount: _items.length,
                    separatorBuilder: (_, __) => Divider(height: 1, color: _textTertiary.withOpacity(0.1)),
                    itemBuilder: (context, index) {
                      final job = _items[index] as Map<String, dynamic>;
                      return Padding(
                        padding: const EdgeInsets.symmetric(vertical: 14),
                        child: Row(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          mainAxisAlignment: MainAxisAlignment.spaceBetween,
                          children: [
                            Expanded(
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Text(job['customer_name'] as String? ?? '', style: GoogleFonts.workSans(color: _paper, fontSize: 15, fontWeight: FontWeight.w500)),
                                  const SizedBox(height: 4),
                                  Text(
                                    job['description'] as String? ?? '',
                                    style: GoogleFonts.ibmPlexMono(color: _textTertiary, fontSize: 11),
                                    maxLines: 2,
                                    overflow: TextOverflow.ellipsis,
                                  ),
                                ],
                              ),
                            ),
                            const SizedBox(width: 12),
                            Column(
                              crossAxisAlignment: CrossAxisAlignment.end,
                              children: [
                                Text(_formatDate(job['scheduled_date'] as String?), style: GoogleFonts.ibmPlexMono(color: _emberBlue, fontSize: 12, fontWeight: FontWeight.w600)),
                                const SizedBox(height: 8),
                                // Real, third-tap action, per the
                                // newly-settled principle: this is
                                // where the app touches reality. Hand
                                // off to the device's own calendar
                                // app, pre-filled - the person taps
                                // save themselves, per the deliberately
                                // narrow first version scoped in
                                // CALENDAR_INTEGRATION_ARCHITECTURE.md.
                                GestureDetector(
                                  onTap: () => _addToCalendar(job),
                                  child: Icon(Icons.event_outlined, size: 18, color: _textTertiary),
                                ),
                              ],
                            ),
                          ],
                        ),
                      );
                    },
                  ),
                ),
            ],
          ),
        ),
      ),
    );
  }
}

// Real, sixth ERP-mode module. characters (name, relationship, notes)
// - real, searchable, indexed, per direct instruction. Tap a person
// to see their real notes, same real dialog pattern already proven
// for Suppliers' line items.
class _PeopleRoomContent extends StatefulWidget {
  final Map<String, String> authHeaders;
  const _PeopleRoomContent({required this.authHeaders});

  @override
  State<_PeopleRoomContent> createState() => _PeopleRoomContentState();
}

class _PeopleRoomContentState extends State<_PeopleRoomContent> {
  final _searchController = TextEditingController();
  Timer? _debounce;
  List<dynamic> _items = [];
  bool _loading = true;
  String? _error;

  @override
  void initState() {
    super.initState();
    _fetch();
  }

  Future<void> _fetch({String? search}) async {
    setState(() => _loading = true);
    try {
      final queryParams = <String, String>{};
      if (search != null && search.trim().isNotEmpty) {
        queryParams['search'] = search.trim();
      }
      final uri = Uri.parse('$officeApiBase/debug/characters-list').replace(
        queryParameters: queryParams.isEmpty ? null : queryParams,
      );
      final response = await http.get(uri, headers: widget.authHeaders);
      if (response.statusCode == 200) {
        final data = jsonDecode(response.body) as Map<String, dynamic>;
        if (!mounted) return;
        setState(() {
          _items = data['items'] as List? ?? [];
          _loading = false;
          _error = null;
        });
      } else {
        if (!mounted) return;
        setState(() {
          _loading = false;
          _error = 'Could not load People right now.';
        });
      }
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _loading = false;
        _error = 'Could not load People right now.';
      });
    }
  }

  void _onSearchChanged(String value) {
    _debounce?.cancel();
    _debounce = Timer(const Duration(milliseconds: 350), () => _fetch(search: value));
  }

  void _showNotes(Map<String, dynamic> person) {
    final notes = person['notes'] as List? ?? [];
    showDialog(
      context: context,
      builder: (context) => Dialog(
        backgroundColor: _void,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16), side: BorderSide(color: _textTertiary.withOpacity(0.2))),
        child: Padding(
          padding: const EdgeInsets.all(20),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                (person['name'] as String? ?? 'PERSON').toUpperCase(),
                style: GoogleFonts.ibmPlexMono(color: _paper, fontSize: 13, fontWeight: FontWeight.w700, letterSpacing: 1.2),
              ),
              const SizedBox(height: 16),
              if (notes.isEmpty)
                Text('No notes recorded.', style: GoogleFonts.workSans(color: _muted, fontStyle: FontStyle.italic))
              else
                ConstrainedBox(
                  constraints: BoxConstraints(maxHeight: MediaQuery.of(context).size.height * 0.4),
                  child: ListView.separated(
                    shrinkWrap: true,
                    itemCount: notes.length,
                    separatorBuilder: (_, __) => Divider(height: 1, color: _textTertiary.withOpacity(0.1)),
                    itemBuilder: (context, index) {
                      final note = notes[index];
                      final text = note is Map<String, dynamic> ? (note['note'] as String? ?? note.toString()) : note.toString();
                      return Padding(
                        padding: const EdgeInsets.symmetric(vertical: 10),
                        child: Text(text, style: GoogleFonts.workSans(color: _paper, fontSize: 14)),
                      );
                    },
                  ),
                ),
              const SizedBox(height: 16),
              Align(
                alignment: Alignment.centerRight,
                child: TextButton(
                  onPressed: () => Navigator.of(context).pop(),
                  child: Text('Close', style: GoogleFonts.workSans(color: _breathe, fontWeight: FontWeight.w600)),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    return Container(
      width: double.infinity,
      height: double.infinity,
      color: _void,
      child: SafeArea(
        child: Padding(
          padding: const EdgeInsets.all(20),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  Text('PEOPLE', style: GoogleFonts.ibmPlexMono(color: _paper, fontSize: 14, fontWeight: FontWeight.w700, letterSpacing: 1.6)),
                  IconButton(
                    tooltip: 'Close',
                    icon: const Icon(Icons.close, size: 18),
                    color: _muted,
                    onPressed: () => Navigator.of(context).pop(),
                  ),
                ],
              ),
              const SizedBox(height: 16),
              TextField(
                controller: _searchController,
                onChanged: _onSearchChanged,
                style: GoogleFonts.workSans(color: _paper, fontSize: 14),
                cursorColor: _breathe,
                decoration: InputDecoration(
                  prefixIcon: Icon(Icons.search, size: 17, color: _textTertiary),
                  prefixIconConstraints: const BoxConstraints(minWidth: 30),
                  hintText: 'Search people…',
                  hintStyle: GoogleFonts.workSans(color: _textTertiary, fontSize: 14),
                  isDense: true,
                  border: UnderlineInputBorder(borderSide: BorderSide(color: _textTertiary.withOpacity(0.25))),
                  enabledBorder: UnderlineInputBorder(borderSide: BorderSide(color: _textTertiary.withOpacity(0.25))),
                  focusedBorder: UnderlineInputBorder(borderSide: BorderSide(color: _breathe.withOpacity(0.6))),
                ),
              ),
              if (!_loading && _error == null && _items.isNotEmpty) ...[
                const SizedBox(height: 14),
                Text('${_items.length} ${_items.length == 1 ? 'person' : 'people'}', style: GoogleFonts.ibmPlexMono(color: _textTertiary, fontSize: 10.5, letterSpacing: 1)),
              ],
              const SizedBox(height: 8),
              if (_loading)
                const Padding(padding: EdgeInsets.only(top: 24), child: Center(child: CircularProgressIndicator(strokeWidth: 2)))
              else if (_error != null)
                Padding(padding: const EdgeInsets.only(top: 24), child: Text(_error!, style: GoogleFonts.workSans(color: _muted, fontStyle: FontStyle.italic)))
              else if (_items.isEmpty)
                Padding(padding: const EdgeInsets.only(top: 24), child: Text('Nobody real here yet.', style: GoogleFonts.workSans(color: _muted, fontStyle: FontStyle.italic)))
              else
                Expanded(
                  child: ListView.separated(
                    padding: const EdgeInsets.only(top: 8),
                    itemCount: _items.length,
                    separatorBuilder: (_, __) => Divider(height: 1, color: _textTertiary.withOpacity(0.1)),
                    itemBuilder: (context, index) {
                      final person = _items[index] as Map<String, dynamic>;
                      final relationship = person['relationship'] as String?;
                      return InkWell(
                        onTap: () => _showNotes(person),
                        child: Padding(
                          padding: const EdgeInsets.symmetric(vertical: 14),
                          child: Row(
                            mainAxisAlignment: MainAxisAlignment.spaceBetween,
                            children: [
                              Text(person['name'] as String? ?? '', style: GoogleFonts.workSans(color: _paper, fontSize: 15, fontWeight: FontWeight.w500)),
                              if (relationship != null && relationship.isNotEmpty)
                                Text(relationship.toUpperCase(), style: GoogleFonts.ibmPlexMono(color: _textTertiary, fontSize: 10.5, letterSpacing: 0.6)),
                            ],
                          ),
                        ),
                      );
                    },
                  ),
                ),
            ],
          ),
        ),
      ),
    );
  }

  @override
  void dispose() {
    _debounce?.cancel();
    _searchController.dispose();
    super.dispose();
  }
}

// Real, new room content, per direct instruction — the real,
// unexpected sixth domain found while trying to place Job
// Profitability: "People" only ever showed characters; customers had
// no real, discoverable list anywhere in the app at all. Same real
// search/fetch pattern as _PeopleRoomContent above. The genuinely new
// piece: tapping a customer opens a real detail dialog that fetches
// Job Profitability fresh — real data since 2026-07-22, previously
// only ever reachable as the answer to one specific spoken business
// question, never browsable for a given customer.
class _CustomersRoomContent extends StatefulWidget {
  final Map<String, String> authHeaders;
  const _CustomersRoomContent({required this.authHeaders});

  @override
  State<_CustomersRoomContent> createState() => _CustomersRoomContentState();
}

class _CustomersRoomContentState extends State<_CustomersRoomContent> {
  final _searchController = TextEditingController();
  Timer? _debounce;
  List<dynamic> _items = [];
  bool _loading = true;
  String? _error;

  @override
  void initState() {
    super.initState();
    _fetch();
  }

  Future<void> _fetch({String? search}) async {
    setState(() => _loading = true);
    try {
      final queryParams = <String, String>{};
      if (search != null && search.trim().isNotEmpty) {
        queryParams['search'] = search.trim();
      }
      final uri = Uri.parse('$officeApiBase/customers').replace(
        queryParameters: queryParams.isEmpty ? null : queryParams,
      );
      final response = await http.get(uri, headers: widget.authHeaders);
      if (response.statusCode == 200) {
        final data = jsonDecode(response.body) as Map<String, dynamic>;
        if (!mounted) return;
        setState(() {
          _items = data['items'] as List? ?? [];
          _loading = false;
          _error = null;
        });
      } else {
        if (!mounted) return;
        setState(() {
          _loading = false;
          _error = 'Could not load Customers right now.';
        });
      }
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _loading = false;
        _error = 'Could not load Customers right now.';
      });
    }
  }

  void _onSearchChanged(String value) {
    _debounce?.cancel();
    _debounce = Timer(const Duration(milliseconds: 350), () => _fetch(search: value));
  }

  void _showCustomerDetail(Map<String, dynamic> customer) {
    showDialog(
      context: context,
      builder: (context) => _CustomerDetailDialog(customer: customer, authHeaders: widget.authHeaders),
    );
  }

  @override
  Widget build(BuildContext context) {
    return Container(
      width: double.infinity,
      height: double.infinity,
      color: _void,
      child: SafeArea(
        child: Padding(
          padding: const EdgeInsets.all(20),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  Text('CUSTOMERS', style: GoogleFonts.ibmPlexMono(color: _paper, fontSize: 14, fontWeight: FontWeight.w700, letterSpacing: 1.6)),
                  IconButton(
                    tooltip: 'Close',
                    icon: const Icon(Icons.close, size: 18),
                    color: _muted,
                    onPressed: () => Navigator.of(context).pop(),
                  ),
                ],
              ),
              const SizedBox(height: 16),
              TextField(
                controller: _searchController,
                onChanged: _onSearchChanged,
                style: GoogleFonts.workSans(color: _paper, fontSize: 14),
                cursorColor: _breathe,
                decoration: InputDecoration(
                  prefixIcon: Icon(Icons.search, size: 17, color: _textTertiary),
                  prefixIconConstraints: const BoxConstraints(minWidth: 30),
                  hintText: 'Search customers\u2026',
                  hintStyle: GoogleFonts.workSans(color: _textTertiary, fontSize: 14),
                  isDense: true,
                  border: UnderlineInputBorder(borderSide: BorderSide(color: _textTertiary.withOpacity(0.25))),
                  enabledBorder: UnderlineInputBorder(borderSide: BorderSide(color: _textTertiary.withOpacity(0.25))),
                  focusedBorder: UnderlineInputBorder(borderSide: BorderSide(color: _breathe.withOpacity(0.6))),
                ),
              ),
              if (!_loading && _error == null && _items.isNotEmpty) ...[
                const SizedBox(height: 14),
                Text('${_items.length} ${_items.length == 1 ? 'customer' : 'customers'}', style: GoogleFonts.ibmPlexMono(color: _textTertiary, fontSize: 10.5, letterSpacing: 1)),
              ],
              const SizedBox(height: 8),
              if (_loading)
                const Padding(padding: EdgeInsets.only(top: 24), child: Center(child: CircularProgressIndicator(strokeWidth: 2)))
              else if (_error != null)
                Padding(padding: const EdgeInsets.only(top: 24), child: Text(_error!, style: GoogleFonts.workSans(color: _muted, fontStyle: FontStyle.italic)))
              else if (_items.isEmpty)
                Padding(padding: const EdgeInsets.only(top: 24), child: Text('No customers on file yet.', style: GoogleFonts.workSans(color: _muted, fontStyle: FontStyle.italic)))
              else
                Expanded(
                  child: ListView.separated(
                    padding: const EdgeInsets.only(top: 8),
                    itemCount: _items.length,
                    separatorBuilder: (_, __) => Divider(height: 1, color: _textTertiary.withOpacity(0.1)),
                    itemBuilder: (context, index) {
                      final customer = _items[index] as Map<String, dynamic>;
                      final address = customer['address'] as String?;
                      return InkWell(
                        onTap: () => _showCustomerDetail(customer),
                        child: Padding(
                          padding: const EdgeInsets.symmetric(vertical: 14),
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(customer['name'] as String? ?? '', style: GoogleFonts.workSans(color: _paper, fontSize: 15, fontWeight: FontWeight.w500)),
                              if (address != null && address.isNotEmpty) ...[
                                const SizedBox(height: 2),
                                Text(address, style: GoogleFonts.workSans(color: _textTertiary, fontSize: 12.5)),
                              ],
                            ],
                          ),
                        ),
                      );
                    },
                  ),
                ),
            ],
          ),
        ),
      ),
    );
  }

  @override
  void dispose() {
    _debounce?.cancel();
    _searchController.dispose();
    super.dispose();
  }
}

// Real, new detail dialog, per direct instruction: fetches Job
// Profitability fresh when opened — a live lookup, not data carried
// over from the list, since profitability is real, current money and
// should never be shown stale.
class _CustomerDetailDialog extends StatefulWidget {
  final Map<String, dynamic> customer;
  final Map<String, String> authHeaders;
  const _CustomerDetailDialog({required this.customer, required this.authHeaders});

  @override
  State<_CustomerDetailDialog> createState() => _CustomerDetailDialogState();
}

class _CustomerDetailDialogState extends State<_CustomerDetailDialog> {
  bool _loading = true;
  String? _fact;
  String? _caveat;
  String? _financialSummary;
  String? _error;

  @override
  void initState() {
    super.initState();
    _fetchProfitability();
  }

  Future<void> _fetchProfitability() async {
    try {
      final id = widget.customer['id'] as int;
      final uri = Uri.parse('$officeApiBase/customers/$id/profitability');
      final response = await http.get(uri, headers: widget.authHeaders);
      if (!mounted) return;
      if (response.statusCode == 200) {
        final data = jsonDecode(response.body) as Map<String, dynamic>;
        final profitability = data['profitability'] as Map<String, dynamic>?;
        setState(() {
          _loading = false;
          _fact = profitability?['fact'] as String?;
          _caveat = profitability?['caveat'] as String?;
          _financialSummary = data['financialSummary'] as String?;
        });
      } else {
        setState(() {
          _loading = false;
          _error = 'Could not load profitability right now.';
        });
      }
    } catch (_) {
      if (mounted) {
        setState(() {
          _loading = false;
          _error = 'Could not load profitability right now.';
        });
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final address = widget.customer['address'] as String?;
    final id = widget.customer['id'] as int;
    return Dialog(
      backgroundColor: _void,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16), side: BorderSide(color: _textTertiary.withOpacity(0.2))),
      child: Padding(
        padding: const EdgeInsets.all(20),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              (widget.customer['name'] as String? ?? 'CUSTOMER').toUpperCase(),
              style: GoogleFonts.ibmPlexMono(color: _paper, fontSize: 13, fontWeight: FontWeight.w700, letterSpacing: 1.2),
            ),
            if (address != null && address.isNotEmpty) ...[
              const SizedBox(height: 6),
              Text(address, style: GoogleFonts.workSans(color: _muted, fontSize: 13)),
            ],
            for (final line in contactLines(widget.customer)) ...[
              const SizedBox(height: 4),
              SelectableText(line, style: GoogleFonts.workSans(color: _muted, fontSize: 13)),
            ],
            const SizedBox(height: 16),
            // Real, second phase, per direct instruction: financial
            // summary folded into this same dialog, right alongside
            // profitability — the natural, direct extension of the
            // real detail already built here, not a new screen.
            if (_loading)
              const Center(child: Padding(padding: EdgeInsets.symmetric(vertical: 8), child: SizedBox(height: 18, width: 18, child: CircularProgressIndicator(strokeWidth: 2))))
            else ...[
              if (_financialSummary != null) ...[
                Text(_financialSummary!, style: GoogleFonts.workSans(color: _paper, fontSize: 14)),
                const SizedBox(height: 16),
              ],
              Text('JOB PROFITABILITY', style: GoogleFonts.ibmPlexMono(color: _textTertiary, fontSize: 10.5, letterSpacing: 1)),
              const SizedBox(height: 8),
              if (_error != null)
                Text(_error!, style: GoogleFonts.workSans(color: _muted, fontStyle: FontStyle.italic, fontSize: 13))
              else if (_fact == null)
                Text('No invoices or expenses linked to this customer yet.', style: GoogleFonts.workSans(color: _muted, fontStyle: FontStyle.italic, fontSize: 13))
              else ...[
                Text(_fact!, style: GoogleFonts.workSans(color: _paper, fontSize: 14)),
                if (_caveat != null) ...[
                  const SizedBox(height: 6),
                  Text(_caveat!, style: GoogleFonts.workSans(color: _textTertiary, fontSize: 11.5, fontStyle: FontStyle.italic)),
                ],
              ],
            ],
            const SizedBox(height: 16),
            Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                InkWell(
                  onTap: () => openSignedDocument('/customers/$id/statement/pdf', widget.authHeaders),
                  child: Text(
                    'View Statement',
                    style: GoogleFonts.workSans(color: _officeAccent, fontWeight: FontWeight.w600, decoration: TextDecoration.underline),
                  ),
                ),
                TextButton(
                  onPressed: () => Navigator.of(context).pop(),
                  child: Text('Close', style: GoogleFonts.workSans(color: _breathe, fontWeight: FontWeight.w600)),
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }
}

// Real, new room content, per direct instruction, part of the real
// discoverability-plus-audit pass: snags has been a real, working
// feature since 2026-07-25 (voice-only raise_snag/resolve_snag,
// already tied into real retention release) with no discoverable
// surface anywhere in the app — the exact class of gap named earlier
// tonight. Same real fetch/loading/error pattern as _PeopleRoomContent
// above; the genuinely new piece is a real, tappable "Resolve" action
// per open item, calling the same real resolveSnag path the voice
// intent already uses — one real resolution mechanism, not two.
class _SnagsRoomContent extends StatefulWidget {
  final Map<String, String> authHeaders;
  const _SnagsRoomContent({required this.authHeaders});

  @override
  State<_SnagsRoomContent> createState() => _SnagsRoomContentState();
}

class _SnagsRoomContentState extends State<_SnagsRoomContent> {
  List<dynamic> _items = [];
  bool _loading = true;
  String? _error;
  int? _resolvingId;

  @override
  void initState() {
    super.initState();
    _fetch();
  }

  Future<void> _fetch() async {
    setState(() => _loading = true);
    try {
      final uri = Uri.parse('$officeApiBase/snags');
      final response = await http.get(uri, headers: widget.authHeaders);
      if (response.statusCode == 200) {
        final data = jsonDecode(response.body) as Map<String, dynamic>;
        if (!mounted) return;
        setState(() {
          _items = data['snags'] as List? ?? [];
          _loading = false;
          _error = null;
        });
      } else {
        if (!mounted) return;
        setState(() {
          _loading = false;
          _error = 'Could not load Snags right now.';
        });
      }
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _loading = false;
        _error = 'Could not load Snags right now.';
      });
    }
  }

  Future<void> _resolve(int id) async {
    setState(() => _resolvingId = id);
    try {
      final uri = Uri.parse('$officeApiBase/snags/$id/resolve');
      final response = await http.post(uri, headers: widget.authHeaders);
      if (!mounted) return;
      if (response.statusCode == 200) {
        // Real, deliberate full re-fetch rather than a local status
        // flip — resolving the last open snag can make a real
        // retention releasable, a fact worth showing accurately from
        // the real server response, not assumed client-side.
        await _fetch();
      } else {
        setState(() => _resolvingId = null);
      }
    } catch (_) {
      if (mounted) setState(() => _resolvingId = null);
    }
  }

  @override
  Widget build(BuildContext context) {
    final openCount = _items.where((s) => (s as Map<String, dynamic>)['status'] == 'open').length;
    return Container(
      width: double.infinity,
      height: double.infinity,
      color: _void,
      child: SafeArea(
        child: Padding(
          padding: const EdgeInsets.all(20),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  Text('SNAGS', style: GoogleFonts.ibmPlexMono(color: _paper, fontSize: 14, fontWeight: FontWeight.w700, letterSpacing: 1.6)),
                  IconButton(
                    tooltip: 'Close',
                    icon: const Icon(Icons.close, size: 18),
                    color: _muted,
                    onPressed: () => Navigator.of(context).pop(),
                  ),
                ],
              ),
              if (!_loading && _error == null && _items.isNotEmpty) ...[
                const SizedBox(height: 14),
                Text(
                  '$openCount open of ${_items.length}',
                  style: GoogleFonts.ibmPlexMono(color: _textTertiary, fontSize: 10.5, letterSpacing: 1),
                ),
              ],
              const SizedBox(height: 8),
              if (_loading)
                const Padding(padding: EdgeInsets.only(top: 24), child: Center(child: CircularProgressIndicator(strokeWidth: 2)))
              else if (_error != null)
                Padding(padding: const EdgeInsets.only(top: 24), child: Text(_error!, style: GoogleFonts.workSans(color: _muted, fontStyle: FontStyle.italic)))
              else if (_items.isEmpty)
                Padding(padding: const EdgeInsets.only(top: 24), child: Text('No snags on file.', style: GoogleFonts.workSans(color: _muted, fontStyle: FontStyle.italic)))
              else
                Expanded(
                  child: ListView.separated(
                    padding: const EdgeInsets.only(top: 8),
                    itemCount: _items.length,
                    separatorBuilder: (_, __) => Divider(height: 1, color: _textTertiary.withOpacity(0.1)),
                    itemBuilder: (context, index) {
                      final snag = _items[index] as Map<String, dynamic>;
                      final id = snag['id'] as int;
                      final status = snag['status'] as String? ?? 'open';
                      final isOpen = status == 'open';
                      final busy = _resolvingId == id;
                      return Padding(
                        padding: const EdgeInsets.symmetric(vertical: 12),
                        child: Row(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Expanded(
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Text(
                                    snag['customer_name'] as String? ?? '',
                                    style: GoogleFonts.workSans(color: _paper, fontSize: 13, fontWeight: FontWeight.w600),
                                  ),
                                  const SizedBox(height: 3),
                                  Text(
                                    snag['description'] as String? ?? '',
                                    style: GoogleFonts.workSans(color: _paper, fontSize: 14),
                                  ),
                                ],
                              ),
                            ),
                            const SizedBox(width: 12),
                            if (isOpen)
                              busy
                                  ? const SizedBox(height: 16, width: 16, child: CircularProgressIndicator(strokeWidth: 2, color: _stampRed))
                                  : InkWell(
                                      onTap: () => _resolve(id),
                                      child: Padding(
                                        padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 4),
                                        child: Text(
                                          'RESOLVE',
                                          style: GoogleFonts.ibmPlexMono(color: _confirmedGreen, fontSize: 10.5, letterSpacing: 1, fontWeight: FontWeight.w700),
                                        ),
                                      ),
                                    )
                            else
                              Text(
                                'RESOLVED',
                                style: GoogleFonts.ibmPlexMono(color: _textTertiary, fontSize: 10.5, letterSpacing: 1),
                              ),
                          ],
                        ),
                      );
                    },
                  ),
                ),
            ],
          ),
        ),
      ),
    );
  }
}

// Real, new room content, per direct instruction, part of the real
// discoverability-plus-audit pass: leads has been a real, working
// feature since 2026-07-25 — including a real, automatic transition
// from 'enquired' to 'quoted' once a real quotation is recorded for
// the same name — with no discoverable surface anywhere in the app.
// Same real fetch/loading/error pattern as _SnagsRoomContent above.
// The one real manual action available is marking a lead lost — there
// is no separate "won" action to build, since a lead becomes a real
// customer automatically through the same quotation/invoice machinery
// already proven elsewhere, not through anything this room does.
class _LeadsRoomContent extends StatefulWidget {
  final Map<String, String> authHeaders;
  const _LeadsRoomContent({required this.authHeaders});

  @override
  State<_LeadsRoomContent> createState() => _LeadsRoomContentState();
}

class _LeadsRoomContentState extends State<_LeadsRoomContent> {
  List<dynamic> _items = [];
  bool _loading = true;
  String? _error;
  int? _markingLostId;

  @override
  void initState() {
    super.initState();
    _fetch();
  }

  Future<void> _fetch() async {
    setState(() => _loading = true);
    try {
      final uri = Uri.parse('$officeApiBase/leads');
      final response = await http.get(uri, headers: widget.authHeaders);
      if (response.statusCode == 200) {
        final data = jsonDecode(response.body) as Map<String, dynamic>;
        if (!mounted) return;
        setState(() {
          _items = data['leads'] as List? ?? [];
          _loading = false;
          _error = null;
        });
      } else {
        if (!mounted) return;
        setState(() {
          _loading = false;
          _error = 'Could not load Leads right now.';
        });
      }
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _loading = false;
        _error = 'Could not load Leads right now.';
      });
    }
  }

  Future<void> _markLost(int id) async {
    setState(() => _markingLostId = id);
    try {
      final uri = Uri.parse('$officeApiBase/leads/$id/mark-lost');
      final response = await http.post(uri, headers: widget.authHeaders);
      if (!mounted) return;
      if (response.statusCode == 200) {
        await _fetch();
      } else {
        setState(() => _markingLostId = null);
      }
    } catch (_) {
      if (mounted) setState(() => _markingLostId = null);
    }
  }

  Color _statusColor(String status) {
    switch (status) {
      case 'lost':
        return _textTertiary;
      case 'quoted':
        return _confirmedGreen;
      default:
        return _emberAmber;
    }
  }

  @override
  Widget build(BuildContext context) {
    final openCount = _items.where((l) {
      final status = (l as Map<String, dynamic>)['status'] as String?;
      return status == 'enquired' || status == 'quoted';
    }).length;
    return Container(
      width: double.infinity,
      height: double.infinity,
      color: _void,
      child: SafeArea(
        child: Padding(
          padding: const EdgeInsets.all(20),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  Text('LEADS', style: GoogleFonts.ibmPlexMono(color: _paper, fontSize: 14, fontWeight: FontWeight.w700, letterSpacing: 1.6)),
                  IconButton(
                    tooltip: 'Close',
                    icon: const Icon(Icons.close, size: 18),
                    color: _muted,
                    onPressed: () => Navigator.of(context).pop(),
                  ),
                ],
              ),
              if (!_loading && _error == null && _items.isNotEmpty) ...[
                const SizedBox(height: 14),
                Text(
                  '$openCount open of ${_items.length}',
                  style: GoogleFonts.ibmPlexMono(color: _textTertiary, fontSize: 10.5, letterSpacing: 1),
                ),
              ],
              const SizedBox(height: 8),
              if (_loading)
                const Padding(padding: EdgeInsets.only(top: 24), child: Center(child: CircularProgressIndicator(strokeWidth: 2)))
              else if (_error != null)
                Padding(padding: const EdgeInsets.only(top: 24), child: Text(_error!, style: GoogleFonts.workSans(color: _muted, fontStyle: FontStyle.italic)))
              else if (_items.isEmpty)
                Padding(padding: const EdgeInsets.only(top: 24), child: Text('No leads on file.', style: GoogleFonts.workSans(color: _muted, fontStyle: FontStyle.italic)))
              else
                Expanded(
                  child: ListView.separated(
                    padding: const EdgeInsets.only(top: 8),
                    itemCount: _items.length,
                    separatorBuilder: (_, __) => Divider(height: 1, color: _textTertiary.withOpacity(0.1)),
                    itemBuilder: (context, index) {
                      final lead = _items[index] as Map<String, dynamic>;
                      final id = lead['id'] as int;
                      final status = lead['status'] as String? ?? 'enquired';
                      final canMarkLost = status == 'enquired' || status == 'quoted';
                      final busy = _markingLostId == id;
                      final interest = lead['interest'] as String?;
                      return Padding(
                        padding: const EdgeInsets.symmetric(vertical: 12),
                        child: Row(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Expanded(
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Row(
                                    children: [
                                      Text(
                                        lead['name'] as String? ?? '',
                                        style: GoogleFonts.workSans(color: _paper, fontSize: 14, fontWeight: FontWeight.w600),
                                      ),
                                      const SizedBox(width: 8),
                                      Text(
                                        status.toUpperCase(),
                                        style: GoogleFonts.ibmPlexMono(color: _statusColor(status), fontSize: 9.5, letterSpacing: 0.8),
                                      ),
                                    ],
                                  ),
                                  if (interest != null && interest.isNotEmpty) ...[
                                    const SizedBox(height: 3),
                                    Text(interest, style: GoogleFonts.workSans(color: _muted, fontSize: 13)),
                                  ],
                                ],
                              ),
                            ),
                            const SizedBox(width: 12),
                            if (canMarkLost)
                              busy
                                  ? const SizedBox(height: 16, width: 16, child: CircularProgressIndicator(strokeWidth: 2, color: _textTertiary))
                                  : InkWell(
                                      onTap: () => _markLost(id),
                                      child: Padding(
                                        padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 4),
                                        child: Text(
                                          'MARK LOST',
                                          style: GoogleFonts.ibmPlexMono(color: _muted, fontSize: 10, letterSpacing: 0.8, fontWeight: FontWeight.w600),
                                        ),
                                      ),
                                    ),
                          ],
                        ),
                      );
                    },
                  ),
                ),
            ],
          ),
        ),
      ),
    );
  }
}

// The permission grid (2026-10-04, per direct instruction): the owner switches each role's capabilities on and off. The screen
// only shows what the server returns and asks the server to change it; every rule (the owner cannot be edited, owner-only
// permissions cannot be given away, a permission nothing uses cannot be switched) lives on the server, so the screen cannot
// get around them. Anyone who is not the owner is refused by the server and told so here.
// The team room (2026-10-18; server side: worker/src/team.ts). The owner sees who is on the team, adds a person straight away or INVITES them (they accept when they sign in with that Google account), changes a role, and
// deactivates or reactivates someone. The server decides everything (who may, which roles, what is refused and why); this room only shows what it says and sends what it asks, and shows the server's own words when it refuses.
// Owner only: anyone else gets the server's refusal and the room says so. Nothing here needs a new package (sharing is copying a ready-made message).
class _TeamRoomContent extends StatefulWidget {
  final Map<String, String> authHeaders;
  const _TeamRoomContent({required this.authHeaders});

  @override
  State<_TeamRoomContent> createState() => _TeamRoomContentState();
}

class _TeamRoomContentState extends State<_TeamRoomContent> {
  List<dynamic> _members = [];
  List<dynamic> _invitations = [];
  List<dynamic> _activity = [];
  List<String> _roles = ['owner', 'admin', 'accountant', 'sales', 'installer'];
  final TextEditingController _email = TextEditingController();
  final TextEditingController _firstName = TextEditingController();
  final TextEditingController _surname = TextEditingController();
  String _role = 'installer';
  bool _loading = true;
  bool _sending = false;
  int? _busyId;
  String? _error;
  String? _notice;
  String? _shareText;

  static const Map<String, String> _roleNames = {
    'owner': 'Co-owner',
    'admin': 'Admin',
    'accountant': 'Accountant',
    'sales': 'Sales',
    'installer': 'Installer',
  };

  static const Map<String, String> _roleHints = {
    'owner': 'Everything you can do, including managing the team.',
    'admin': 'Runs the office day to day: money in and out, suppliers, jobs. No profit, payroll or banking, and cannot manage the team.',
    'accountant': 'Money, profit, payroll and banking. No jobs.',
    'sales': 'Sees every job, measurements and materials. No money.',
    'installer': 'Sees only their own jobs, measurements and materials.',
  };

  @override
  void initState() {
    super.initState();
    _fetch();
  }

  @override
  void dispose() {
    _email.dispose();
    _firstName.dispose();
    _surname.dispose();
    super.dispose();
  }

  Map<String, String> get _jsonHeaders => {...widget.authHeaders, 'Content-Type': 'application/json'};

  String _roleName(String role) => _roleNames[role] ?? role;

  String _problem(int status) {
    if (status == 403) return 'Only the owner can manage the team.';
    return 'Could not reach the team right now.';
  }

  // The server's own words when it refuses (they say exactly why), otherwise a plain fallback.
  String _messageFrom(http.Response response) {
    try {
      final data = jsonDecode(response.body) as Map<String, dynamic>;
      if (data['error'] is String) return data['error'] as String;
    } catch (_) {}
    return _problem(response.statusCode);
  }

  Future<void> _fetch({bool quiet = false}) async {
    if (!quiet) setState(() => _loading = true);
    try {
      final response = await http.get(Uri.parse('$officeApiBase/team'), headers: widget.authHeaders);
      if (response.statusCode != 200) {
        if (!mounted) return;
        setState(() {
          _loading = false;
          _error = _problem(response.statusCode);
        });
        return;
      }
      final data = jsonDecode(response.body) as Map<String, dynamic>;
      if (!mounted) return;
      setState(() {
        _members = data['members'] as List? ?? [];
        _invitations = data['invitations'] as List? ?? [];
        _activity = data['activity'] as List? ?? [];
        final roles = (data['roles'] as List? ?? []).whereType<String>().toList();
        if (roles.isNotEmpty) _roles = roles;
        if (!_roles.contains(_role)) _role = _roles.last;
        _loading = false;
        _error = null;
      });
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _loading = false;
        _error = 'Could not reach the team right now.';
      });
    }
  }

  // Adding straight away ('/team') or inviting ('/team/invite'). Either way the server answers with what it did, or why not.
  Future<void> _send({required bool invite}) async {
    final email = _email.text.trim();
    final first = _firstName.text.trim();
    final surname = _surname.text.trim();
    if (first.isEmpty || surname.isEmpty) {
      setState(() => _error = 'Type their first name and surname.');
      return;
    }
    if (email.isEmpty) {
      setState(() => _error = 'Type the Google email address they will sign in with.');
      return;
    }
    final fullName = '$first $surname';
    setState(() {
      _sending = true;
      _error = null;
      _notice = null;
      _shareText = null;
    });
    try {
      final response = await http.post(
        Uri.parse(invite ? '$officeApiBase/team/invite' : '$officeApiBase/team'),
        headers: _jsonHeaders,
        body: jsonEncode({'email': email, 'role': _role, 'firstName': first, 'surname': surname}),
      );
      if (!mounted) return;
      if (response.statusCode == 200 || response.statusCode == 201) {
        _email.clear();
        _firstName.clear();
        _surname.clear();
        setState(() {
          _notice = invite
              ? 'Invitation sent to $fullName ($email). They accept it when they sign in with that Google account.'
              : '$fullName can sign in now, as ${_roleName(_role).toLowerCase()}.';
          _shareText = invite
              ? 'I have invited you to join our business on The Office. Install the app and sign in with Google using $email, then tap Join.'
              : 'I have added you to our business on The Office. Install the app and sign in with Google using $email.';
        });
        await _fetch(quiet: true);
      } else {
        setState(() => _error = _messageFrom(response));
      }
    } catch (_) {
      if (mounted) setState(() => _error = 'Could not reach the team right now.');
    }
    if (mounted) setState(() => _sending = false);
  }

  Future<void> _changeRole(Map<String, dynamic> member, String role) async {
    final id = member['id'] as int?;
    if (id == null) return;
    setState(() {
      _busyId = id;
      _error = null;
      _notice = null;
    });
    try {
      final response = await http.patch(Uri.parse('$officeApiBase/team/$id'), headers: _jsonHeaders, body: jsonEncode({'role': role}));
      if (!mounted) return;
      if (response.statusCode == 200) {
        await _fetch(quiet: true);
      } else {
        setState(() => _error = _messageFrom(response));
      }
    } catch (_) {
      if (mounted) setState(() => _error = 'Could not change that right now.');
    }
    if (mounted) setState(() => _busyId = null);
  }

  Future<void> _setActive(Map<String, dynamic> member, bool active) async {
    final id = member['id'] as int?;
    if (id == null) return;
    final email = member['email'] as String? ?? 'this person';
    if (!active) {
      final ok = await showDialog<bool>(
        context: context,
        builder: (dialogContext) => AlertDialog(
          backgroundColor: _charcoal,
          title: Text('Deactivate $email?', style: GoogleFonts.workSans(color: _paper, fontSize: 16)),
          content: Text('They lose access straight away. You can bring them back later.', style: GoogleFonts.workSans(color: _muted, fontSize: 13)),
          actions: [
            TextButton(
              onPressed: () => Navigator.of(dialogContext).pop(false),
              child: Text('CANCEL', style: GoogleFonts.ibmPlexMono(color: _muted, fontSize: 11, letterSpacing: 0.8)),
            ),
            TextButton(
              onPressed: () => Navigator.of(dialogContext).pop(true),
              child: Text('DEACTIVATE', style: GoogleFonts.ibmPlexMono(color: _stampRed, fontSize: 11, letterSpacing: 0.8)),
            ),
          ],
        ),
      );
      if (ok != true || !mounted) return;
    }
    setState(() {
      _busyId = id;
      _error = null;
      _notice = null;
    });
    try {
      final response = await http.post(Uri.parse('$officeApiBase/team/$id/${active ? 'reactivate' : 'deactivate'}'), headers: _jsonHeaders, body: jsonEncode({}));
      if (!mounted) return;
      if (response.statusCode == 200) {
        await _fetch(quiet: true);
      } else {
        setState(() => _error = _messageFrom(response));
      }
    } catch (_) {
      if (mounted) setState(() => _error = 'Could not change that right now.');
    }
    if (mounted) setState(() => _busyId = null);
  }

  Future<void> _revoke(Map<String, dynamic> invitation) async {
    final id = invitation['id'] as int?;
    if (id == null) return;
    setState(() {
      _busyId = id;
      _error = null;
      _notice = null;
    });
    try {
      final response = await http.post(Uri.parse('$officeApiBase/team/invitations/$id/revoke'), headers: _jsonHeaders, body: jsonEncode({}));
      if (!mounted) return;
      if (response.statusCode == 200) {
        await _fetch(quiet: true);
      } else {
        setState(() => _error = _messageFrom(response));
      }
    } catch (_) {
      if (mounted) setState(() => _error = 'Could not withdraw that right now.');
    }
    if (mounted) setState(() => _busyId = null);
  }

  Future<void> _copyShare() async {
    final text = _shareText;
    if (text == null) return;
    await Clipboard.setData(ClipboardData(text: text));
    if (mounted) setState(() => _notice = 'Copied. Paste it into WhatsApp or a message to them.');
  }

  // One plain sentence for each kind of event in the team log (the server records who did it, to whom, and the detail).
  String _sentence(Map<String, dynamic> a) {
    final who = (a['actorName'] ?? a['actor'] ?? 'Someone').toString();
    final to = (a['targetName'] ?? a['target'] ?? 'someone').toString();
    final detail = a['detail'] is Map ? a['detail'] as Map : const {};
    final role = _roleName((detail['role'] ?? '').toString()).toLowerCase();
    final action = a['action'] as String? ?? '';
    switch (action) {
      case 'added':
        return '$who added $to as $role';
      case 'invited':
        return '$who invited $to as $role';
      case 'invitation_withdrawn':
        return '$who withdrew the invitation to $to';
      case 'role_changed':
        return '$who made $to ${_roleName((detail['to'] ?? '').toString()).toLowerCase()} (was ${_roleName((detail['from'] ?? '').toString()).toLowerCase()})';
      case 'deactivated':
        return '$who deactivated $to';
      case 'reactivated':
        return '$who reactivated $to';
      case 'joined':
        return '$to joined';
      case 'named':
        return '$who gave $to the name ${(detail['name'] ?? '').toString()}';
      case 'renamed':
        return '$who renamed $to to ${(detail['to'] ?? '').toString()}';
      case 'profile_updated':
        return '$who updated the profile of $to';
      default:
        return '$who changed $to';
    }
  }

  Widget _activityLine(Map<String, dynamic> a) {
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 5),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(_sentence(a), style: GoogleFonts.workSans(color: _paper, fontSize: 13)),
          const SizedBox(height: 2),
          Text(_day(a['at'] as String?), style: GoogleFonts.ibmPlexMono(color: _textTertiary, fontSize: 9.5, letterSpacing: 0.6)),
        ],
      ),
    );
  }

  String _day(String? iso) {
    if (iso == null || iso.length < 10) return '';
    return iso.substring(0, 10);
  }

  Widget _label(String text) => Padding(
        padding: const EdgeInsets.only(top: 22, bottom: 6),
        child: Text(text, style: GoogleFonts.ibmPlexMono(color: _textTertiary, fontSize: 10.5, letterSpacing: 1)),
      );

  Widget _textField(TextEditingController controller, String hint, {TextInputType? type, TextCapitalization capitalization = TextCapitalization.none, bool email = false, int maxLines = 1}) {
    return TextField(
      controller: controller,
      keyboardType: type,
      autocorrect: !email,
      enableSuggestions: !email,
      textCapitalization: capitalization,
      maxLines: maxLines,
      style: GoogleFonts.workSans(color: _paper, fontSize: 15),
      decoration: InputDecoration(
        hintText: hint,
        hintStyle: GoogleFonts.workSans(color: _textTertiary, fontSize: 14),
        enabledBorder: const UnderlineInputBorder(borderSide: BorderSide(color: _textTertiary)),
        focusedBorder: const UnderlineInputBorder(borderSide: BorderSide(color: _paper)),
      ),
    );
  }

  // The person behind a login (the server keeps it as a person record: the same one dictation talks about). The name is
  // sent only if it was changed (a name with several words cannot be split back perfectly, so an untouched one is never
  // re-sent); each profile field is sent only if changed, and a blank clears it. Work-related details only: no medical,
  // disciplinary or banking details belong here.
  Future<void> _editProfile(Map<String, dynamic> m) async {
    final id = m['id'] as int?;
    if (id == null) return;
    final person = m['person'] is Map ? m['person'] as Map : null;
    final fullName = person == null ? '' : (person['name'] ?? '').toString();
    final words = fullName.split(' ').where((w) => w.isNotEmpty).toList();
    final originalFirst = words.isEmpty ? '' : words.first;
    final originalSurname = words.length > 1 ? words.sublist(1).join(' ') : '';
    final originalNickname = person == null ? '' : (person['nickname'] ?? '').toString();
    final originalPhone = person == null ? '' : (person['phone'] ?? '').toString();
    final originalStrengths = person == null ? '' : (person['strengths'] ?? '').toString();
    final first = TextEditingController(text: originalFirst);
    final surname = TextEditingController(text: originalSurname);
    final nickname = TextEditingController(text: originalNickname);
    final phone = TextEditingController(text: originalPhone);
    final strengths = TextEditingController(text: originalStrengths);
    String? dialogError;
    bool saving = false;
    final saved = await showDialog<bool>(
      context: context,
      builder: (dialogContext) => StatefulBuilder(
        builder: (context, setDialogState) => AlertDialog(
          backgroundColor: _charcoal,
          title: Text(m['email'] as String? ?? 'Profile', style: GoogleFonts.workSans(color: _paper, fontSize: 15)),
          content: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                _textField(first, 'First name', capitalization: TextCapitalization.words),
                const SizedBox(height: 6),
                _textField(surname, 'Surname', capitalization: TextCapitalization.words),
                const SizedBox(height: 6),
                _textField(nickname, 'Nickname (optional)', capitalization: TextCapitalization.words),
                const SizedBox(height: 6),
                _textField(phone, 'Phone (optional)', type: TextInputType.phone),
                const SizedBox(height: 6),
                _textField(strengths, 'Skills and strengths (optional, work only)', capitalization: TextCapitalization.sentences, maxLines: 2),
                const SizedBox(height: 8),
                Text('Work details only. Please do not add medical, disciplinary or banking details.', style: GoogleFonts.workSans(color: _muted, fontSize: 11.5)),
                if (dialogError != null)
                  Padding(
                    padding: const EdgeInsets.only(top: 8),
                    child: Text(dialogError!, style: GoogleFonts.workSans(color: _stampRed, fontSize: 12.5)),
                  ),
              ],
            ),
          ),
          actions: [
            TextButton(
              onPressed: saving ? null : () => Navigator.of(dialogContext).pop(false),
              child: Text('CANCEL', style: GoogleFonts.ibmPlexMono(color: _muted, fontSize: 11, letterSpacing: 0.8)),
            ),
            TextButton(
              onPressed: saving
                  ? null
                  : () async {
                      final body = <String, dynamic>{};
                      final nameChanged = first.text.trim() != originalFirst || surname.text.trim() != originalSurname;
                      if (nameChanged) {
                        if (first.text.trim().isEmpty || surname.text.trim().isEmpty) {
                          setDialogState(() => dialogError = 'Type both the first name and the surname.');
                          return;
                        }
                        body['firstName'] = first.text.trim();
                        body['surname'] = surname.text.trim();
                      }
                      if (nickname.text.trim() != originalNickname) body['nickname'] = nickname.text.trim();
                      if (phone.text.trim() != originalPhone) body['phone'] = phone.text.trim();
                      if (strengths.text.trim() != originalStrengths) body['strengths'] = strengths.text.trim();
                      if (body.isEmpty) {
                        Navigator.of(dialogContext).pop(false);
                        return;
                      }
                      setDialogState(() {
                        saving = true;
                        dialogError = null;
                      });
                      try {
                        final response = await http.patch(Uri.parse('$officeApiBase/team/$id/profile'), headers: _jsonHeaders, body: jsonEncode(body));
                        if (response.statusCode == 200) {
                          if (dialogContext.mounted) Navigator.of(dialogContext).pop(true);
                        } else {
                          setDialogState(() {
                            saving = false;
                            dialogError = _messageFrom(response);
                          });
                        }
                      } catch (_) {
                        setDialogState(() {
                          saving = false;
                          dialogError = 'Could not save that right now.';
                        });
                      }
                    },
              child: Text('SAVE', style: GoogleFonts.ibmPlexMono(color: _emberBlue, fontSize: 11, letterSpacing: 0.8, fontWeight: FontWeight.w600)),
            ),
          ],
        ),
      ),
    );
    first.dispose();
    surname.dispose();
    nickname.dispose();
    phone.dispose();
    strengths.dispose();
    if (saved == true && mounted) await _fetch(quiet: true);
  }

  Widget _addPanel() {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Row(
          children: [
            Expanded(child: _textField(_firstName, 'First name', capitalization: TextCapitalization.words)),
            const SizedBox(width: 12),
            Expanded(child: _textField(_surname, 'Surname', capitalization: TextCapitalization.words)),
          ],
        ),
        const SizedBox(height: 6),
        _textField(_email, 'Their Google email address', type: TextInputType.emailAddress, email: true),
        const SizedBox(height: 12),
        Wrap(
          spacing: 8,
          runSpacing: 6,
          children: [
            for (final r in _roles)
              _FilterChip(label: _roleName(r).toUpperCase(), selected: r == _role, onTap: () => setState(() => _role = r)),
          ],
        ),
        const SizedBox(height: 6),
        Text(_roleHints[_role] ?? '', style: GoogleFonts.workSans(color: _muted, fontSize: 12.5)),
        const SizedBox(height: 12),
        Row(
          children: [
            Expanded(
              child: OutlinedButton(
                onPressed: _sending ? null : () => _send(invite: false),
                child: Text('ADD NOW', style: GoogleFonts.ibmPlexMono(color: _paper, fontSize: 11, letterSpacing: 0.8)),
              ),
            ),
            const SizedBox(width: 10),
            Expanded(
              child: OutlinedButton(
                onPressed: _sending ? null : () => _send(invite: true),
                child: Text('INVITE', style: GoogleFonts.ibmPlexMono(color: _paper, fontSize: 11, letterSpacing: 0.8)),
              ),
            ),
          ],
        ),
        const SizedBox(height: 6),
        Text('Add now lets them in as soon as they sign in. Invite waits until they accept it.', style: GoogleFonts.workSans(color: _muted, fontSize: 12)),
        if (_sending)
          const Padding(
            padding: EdgeInsets.only(top: 10),
            child: SizedBox(height: 16, width: 16, child: CircularProgressIndicator(strokeWidth: 2, color: _textTertiary)),
          ),
        if (_notice != null)
          Padding(
            padding: const EdgeInsets.only(top: 10),
            child: Text(_notice!, style: GoogleFonts.workSans(color: _confirmedGreen, fontSize: 12.5)),
          ),
        if (_shareText != null)
          InkWell(
            onTap: _copyShare,
            child: Padding(
              padding: const EdgeInsets.symmetric(vertical: 8),
              child: Text('COPY A MESSAGE TO SEND THEM', style: GoogleFonts.ibmPlexMono(color: _emberBlue, fontSize: 10.5, letterSpacing: 0.8, fontWeight: FontWeight.w600)),
            ),
          ),
      ],
    );
  }

  Widget _memberCard(Map<String, dynamic> m) {
    final id = m['id'] as int?;
    final role = m['role'] as String? ?? '';
    final active = (m['status'] as String? ?? 'active') == 'active';
    final invitedBy = m['invitedBy'] as String?;
    final busy = id != null && _busyId == id;
    final isOwner = role == 'owner';
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 10),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(m['person'] is Map ? (m['person']['name'] ?? '').toString() : (m['email'] as String? ?? ''), style: GoogleFonts.workSans(color: active ? _paper : _muted, fontSize: 14, fontWeight: FontWeight.w600)),
                if (m['person'] is Map)
                  Padding(
                    padding: const EdgeInsets.only(top: 2),
                    child: Text(
                      [m['email'] as String? ?? '', if ((m['person']['nickname'] ?? '').toString().isNotEmpty) '"${m['person']['nickname']}"', if ((m['person']['phone'] ?? '').toString().isNotEmpty) m['person']['phone'].toString()].join('   '),
                      style: GoogleFonts.workSans(color: _textTertiary, fontSize: 11.5),
                    ),
                  ),
                if (m['person'] is Map && (m['person']['strengths'] ?? '').toString().isNotEmpty)
                  Padding(
                    padding: const EdgeInsets.only(top: 2),
                    child: Text(m['person']['strengths'].toString(), style: GoogleFonts.workSans(color: _muted, fontSize: 11.5)),
                  ),
                const SizedBox(height: 3),
                Row(
                  children: [
                    Text(_roleName(role).toUpperCase(), style: GoogleFonts.ibmPlexMono(color: _muted, fontSize: 10, letterSpacing: 0.8)),
                    if (m['person'] is! Map) ...[
                      const SizedBox(width: 8),
                      Text(role == 'installer' ? 'NO NAME YET: CANNOT SEE JOBS' : 'NO NAME YET', style: GoogleFonts.ibmPlexMono(color: _emberAmber, fontSize: 9.5, letterSpacing: 0.8)),
                    ],
                    if (!active) ...[
                      const SizedBox(width: 8),
                      Text('DEACTIVATED', style: GoogleFonts.ibmPlexMono(color: _stampRed, fontSize: 9.5, letterSpacing: 0.8)),
                    ],
                  ],
                ),
                if (invitedBy != null && invitedBy.isNotEmpty)
                  Padding(
                    padding: const EdgeInsets.only(top: 3),
                    child: Text('Added by $invitedBy', style: GoogleFonts.workSans(color: _textTertiary, fontSize: 11.5)),
                  ),
                // The last Google sign-in (a session lasts 30 days, so this is not "last seen"). Someone added who has NEVER signed in is what to look at twice: it may be a mistyped address.
                Padding(
                  padding: const EdgeInsets.only(top: 3),
                  child: m['lastSignInAt'] == null
                      ? Text('NEVER SIGNED IN', style: GoogleFonts.ibmPlexMono(color: _emberAmber, fontSize: 9.5, letterSpacing: 0.8))
                      : Text('Last signed in ${_day(m['lastSignInAt'] as String?)}', style: GoogleFonts.workSans(color: _textTertiary, fontSize: 11.5)),
                ),
              ],
            ),
          ),
          const SizedBox(width: 6),
          IconButton(
            icon: const Icon(Icons.edit_outlined, size: 18),
            color: _muted,
            tooltip: 'Edit name and profile',
            onPressed: busy ? null : () => _editProfile(m),
          ),
          if (busy)
            const Padding(
              padding: EdgeInsets.only(top: 6, right: 8),
              child: SizedBox(height: 16, width: 16, child: CircularProgressIndicator(strokeWidth: 2, color: _textTertiary)),
            )
          else if (isOwner)
            Padding(
              padding: const EdgeInsets.only(top: 4),
              child: Text('OWNER', style: GoogleFonts.ibmPlexMono(color: _textTertiary, fontSize: 9.5, letterSpacing: 0.8)),
            )
          else
            Row(
              mainAxisSize: MainAxisSize.min,
              children: [
                PopupMenuButton<String>(
                  color: _charcoal,
                  icon: const Icon(Icons.swap_horiz, size: 18, color: _muted),
                  tooltip: 'Change role',
                  onSelected: (r) => _changeRole(m, r),
                  itemBuilder: (context) => [
                    for (final r in _roles)
                      if (r != role) PopupMenuItem<String>(value: r, child: Text('Make ${_roleName(r)}', style: GoogleFonts.workSans(color: _paper, fontSize: 13))),
                  ],
                ),
                IconButton(
                  icon: Icon(active ? Icons.person_off_outlined : Icons.person_add_alt_1_outlined, size: 18),
                  color: active ? _stampRed : _confirmedGreen,
                  tooltip: active ? 'Deactivate' : 'Reactivate',
                  onPressed: () => _setActive(m, !active),
                ),
              ],
            ),
        ],
      ),
    );
  }

  Widget _invitationCard(Map<String, dynamic> i) {
    final id = i['id'] as int?;
    final busy = id != null && _busyId == id;
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 8),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text((i['personName'] ?? '').toString().isNotEmpty ? i['personName'].toString() : (i['email'] as String? ?? ''), style: GoogleFonts.workSans(color: _paper, fontSize: 14, fontWeight: FontWeight.w600)),
                if ((i['personName'] ?? '').toString().isNotEmpty)
                  Padding(
                    padding: const EdgeInsets.only(top: 2),
                    child: Text(i['email'] as String? ?? '', style: GoogleFonts.workSans(color: _textTertiary, fontSize: 11.5)),
                  ),
                const SizedBox(height: 3),
                Text(
                  '${_roleName(i['role'] as String? ?? '').toUpperCase()}   waiting until ${_day(i['expiresAt'] as String?)}',
                  style: GoogleFonts.ibmPlexMono(color: _muted, fontSize: 10, letterSpacing: 0.6),
                ),
              ],
            ),
          ),
          const SizedBox(width: 10),
          if (busy)
            const Padding(
              padding: EdgeInsets.only(top: 6, right: 8),
              child: SizedBox(height: 16, width: 16, child: CircularProgressIndicator(strokeWidth: 2, color: _textTertiary)),
            )
          else
            InkWell(
              onTap: () => _revoke(i),
              child: Padding(
                padding: const EdgeInsets.symmetric(vertical: 4, horizontal: 4),
                child: Text('WITHDRAW', style: GoogleFonts.ibmPlexMono(color: _stampRed, fontSize: 10, letterSpacing: 0.8, fontWeight: FontWeight.w600)),
              ),
            ),
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    return Container(
      width: double.infinity,
      height: double.infinity,
      color: _void,
      child: SafeArea(
        child: Padding(
          padding: const EdgeInsets.all(20),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  Text('TEAM', style: GoogleFonts.ibmPlexMono(color: _paper, fontSize: 14, fontWeight: FontWeight.w700, letterSpacing: 1.6)),
                  IconButton(
                    tooltip: 'Close',
                    icon: const Icon(Icons.close, size: 18),
                    color: _muted,
                    onPressed: () => Navigator.of(context).pop(),
                  ),
                ],
              ),
              const SizedBox(height: 6),
              Text('The people who can sign in to your business, and what they can do.', style: GoogleFonts.workSans(color: _muted, fontSize: 12.5)),
              const SizedBox(height: 10),
              if (_loading)
                const Padding(padding: EdgeInsets.only(top: 24), child: Center(child: CircularProgressIndicator(strokeWidth: 2)))
              else if (_members.isEmpty && _error != null)
                Padding(
                  padding: const EdgeInsets.only(top: 24),
                  child: Text(_error!, style: GoogleFonts.workSans(color: _muted, fontStyle: FontStyle.italic)),
                )
              else
                Expanded(
                  child: ListView(
                    padding: const EdgeInsets.only(top: 4),
                    children: [
                      if (_error != null)
                        Padding(
                          padding: const EdgeInsets.only(bottom: 8),
                          child: Text(_error!, style: GoogleFonts.workSans(color: _stampRed, fontSize: 12.5)),
                        ),
                      _label('ADD SOMEONE'),
                      _addPanel(),
                      _label('ON THE TEAM'),
                      for (final m in _members) _memberCard(m as Map<String, dynamic>),
                      if (_invitations.isNotEmpty) ...[
                        _label('INVITED, NOT JOINED YET'),
                        for (final i in _invitations) _invitationCard(i as Map<String, dynamic>),
                      ],
                      if (_activity.isNotEmpty) ...[
                        _label('RECENT CHANGES'),
                        for (final a in _activity.take(10)) _activityLine(a as Map<String, dynamic>),
                      ],
                    ],
                  ),
                ),
            ],
          ),
        ),
      ),
    );
  }
}

class _PermissionsRoomContent extends StatefulWidget {
  final Map<String, String> authHeaders;
  const _PermissionsRoomContent({required this.authHeaders});

  @override
  State<_PermissionsRoomContent> createState() => _PermissionsRoomContentState();
}

class _PermissionsRoomContentState extends State<_PermissionsRoomContent> {
  List<dynamic> _roles = [];
  List<dynamic> _audit = [];
  int _selected = 0;
  bool _loading = true;
  String? _error;
  String? _busyKey;
  bool _resetting = false;

  @override
  void initState() {
    super.initState();
    _fetch();
  }

  Map<String, String> get _jsonHeaders => {...widget.authHeaders, 'Content-Type': 'application/json'};

  String _problem(int status) {
    if (status == 403) return 'Only the owner can change permissions.';
    return 'Could not reach permissions right now.';
  }

  Future<void> _fetch({bool quiet = false}) async {
    if (!quiet) setState(() => _loading = true);
    try {
      final grid = await http.get(Uri.parse('$officeApiBase/settings/permissions'), headers: widget.authHeaders);
      if (grid.statusCode != 200) {
        if (!mounted) return;
        setState(() {
          _loading = false;
          _error = _problem(grid.statusCode);
        });
        return;
      }
      final audit = await http.get(Uri.parse('$officeApiBase/settings/permissions/audit?limit=6'), headers: widget.authHeaders);
      final gridData = jsonDecode(grid.body) as Map<String, dynamic>;
      final auditData = audit.statusCode == 200 ? jsonDecode(audit.body) as Map<String, dynamic> : <String, dynamic>{};
      if (!mounted) return;
      setState(() {
        _roles = gridData['roles'] as List? ?? [];
        _audit = auditData['changes'] as List? ?? [];
        if (_selected >= _roles.length) _selected = 0;
        _loading = false;
        _error = null;
      });
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _loading = false;
        _error = 'Could not reach permissions right now.';
      });
    }
  }

  Future<void> _toggle(String role, String capability, bool granted) async {
    setState(() {
      _busyKey = '$role/$capability';
      _error = null;
    });
    try {
      final response = await http.patch(
        Uri.parse('$officeApiBase/settings/permissions'),
        headers: _jsonHeaders,
        body: jsonEncode({'role': role, 'capability': capability, 'granted': granted}),
      );
      if (!mounted) return;
      if (response.statusCode == 200) {
        // Reload from the server, so what is shown is always what is true.
        await _fetch(quiet: true);
        if (mounted) setState(() => _busyKey = null);
      } else {
        var message = _problem(response.statusCode);
        try {
          final data = jsonDecode(response.body) as Map<String, dynamic>;
          if (data['error'] is String) message = data['error'] as String;
        } catch (_) {}
        setState(() {
          _busyKey = null;
          _error = message;
        });
      }
    } catch (_) {
      if (mounted) {
        setState(() {
          _busyKey = null;
          _error = 'Could not change that right now.';
        });
      }
    }
  }

  Future<void> _reset(String role, String label) async {
    final ok = await showDialog<bool>(
      context: context,
      builder: (dialogContext) => AlertDialog(
        backgroundColor: _charcoal,
        title: Text('Reset $label?', style: GoogleFonts.workSans(color: _paper, fontSize: 16)),
        content: Text('Puts every permission for this role back to its default.', style: GoogleFonts.workSans(color: _muted, fontSize: 13)),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(dialogContext).pop(false),
            child: Text('CANCEL', style: GoogleFonts.ibmPlexMono(color: _muted, fontSize: 11, letterSpacing: 0.8)),
          ),
          TextButton(
            onPressed: () => Navigator.of(dialogContext).pop(true),
            child: Text('RESET', style: GoogleFonts.ibmPlexMono(color: _stampRed, fontSize: 11, letterSpacing: 0.8)),
          ),
        ],
      ),
    );
    if (ok != true || !mounted) return;
    setState(() {
      _resetting = true;
      _error = null;
    });
    try {
      final response = await http.post(
        Uri.parse('$officeApiBase/settings/permissions/reset'),
        headers: _jsonHeaders,
        body: jsonEncode({'role': role}),
      );
      if (!mounted) return;
      if (response.statusCode == 200) {
        await _fetch(quiet: true);
      } else {
        setState(() => _error = _problem(response.statusCode));
      }
    } catch (_) {
      if (mounted) setState(() => _error = 'Could not reset right now.');
    }
    if (mounted) setState(() => _resetting = false);
  }

  String _when(String? iso) {
    if (iso == null || iso.length < 16) return '';
    return iso.substring(0, 16).replaceFirst('T', ' ');
  }

  Widget _row(String roleKey, Map<String, dynamic> c) {
    final key = c['key'] as String? ?? '';
    final editable = c['editable'] == true;
    final granted = c['granted'] == true;
    final changed = c['changed'] == true;
    final busy = _busyKey == '$roleKey/$key';
    String? lock;
    if (c['ownerOnly'] == true) {
      lock = 'OWNER ONLY';
    } else if (c['inUse'] != true) {
      lock = 'NOT USED YET';
    }
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 10),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    Flexible(
                      child: Text(
                        c['label'] as String? ?? '',
                        style: GoogleFonts.workSans(color: lock == null ? _paper : _muted, fontSize: 14, fontWeight: FontWeight.w600),
                      ),
                    ),
                    if (changed) ...[
                      const SizedBox(width: 8),
                      Text('CHANGED', style: GoogleFonts.ibmPlexMono(color: _emberAmber, fontSize: 9.5, letterSpacing: 0.8)),
                    ],
                  ],
                ),
                const SizedBox(height: 3),
                Text(c['description'] as String? ?? '', style: GoogleFonts.workSans(color: _muted, fontSize: 12.5)),
              ],
            ),
          ),
          const SizedBox(width: 12),
          if (lock != null)
            Padding(
              padding: const EdgeInsets.only(top: 4),
              child: Text(lock, style: GoogleFonts.ibmPlexMono(color: _textTertiary, fontSize: 9.5, letterSpacing: 0.8)),
            )
          else if (busy)
            const Padding(
              padding: EdgeInsets.only(top: 6, right: 14),
              child: SizedBox(height: 16, width: 16, child: CircularProgressIndicator(strokeWidth: 2, color: _textTertiary)),
            )
          else
            Switch(
              value: granted,
              activeColor: _confirmedGreen,
              onChanged: editable ? (value) => _toggle(roleKey, key, value) : null,
            ),
        ],
      ),
    );
  }

  Widget _auditLine(Map<String, dynamic> a) {
    final who = (a['roleLabel'] as String? ?? '');
    final what = (a['label'] as String? ?? '');
    final to = a['to'] == true ? 'on' : 'off';
    final when = _when(a['at'] as String?);
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 4),
      child: Text(
        '$who: $what switched $to  $when',
        style: GoogleFonts.workSans(color: _muted, fontSize: 12),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final hasRole = _roles.isNotEmpty;
    final Map<String, dynamic> role = hasRole ? (_roles[_selected] as Map<String, dynamic>) : <String, dynamic>{};
    final rows = role['capabilities'] as List? ?? [];
    final roleKey = role['role'] as String? ?? '';
    final roleLabel = role['label'] as String? ?? '';
    final anyChanged = rows.any((c) => (c as Map<String, dynamic>)['changed'] == true);
    return Container(
      width: double.infinity,
      height: double.infinity,
      color: _void,
      child: SafeArea(
        child: Padding(
          padding: const EdgeInsets.all(20),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  Text('PERMISSIONS', style: GoogleFonts.ibmPlexMono(color: _paper, fontSize: 14, fontWeight: FontWeight.w700, letterSpacing: 1.6)),
                  IconButton(
                    tooltip: 'Close',
                    icon: const Icon(Icons.close, size: 18),
                    color: _muted,
                    onPressed: () => Navigator.of(context).pop(),
                  ),
                ],
              ),
              const SizedBox(height: 6),
              Text('What each role can do. A change takes effect straight away.', style: GoogleFonts.workSans(color: _muted, fontSize: 12.5)),
              const SizedBox(height: 14),
              if (_loading)
                const Padding(padding: EdgeInsets.only(top: 24), child: Center(child: CircularProgressIndicator(strokeWidth: 2)))
              else if (!hasRole)
                Padding(
                  padding: const EdgeInsets.only(top: 24),
                  child: Text(_error ?? 'No roles to show.', style: GoogleFonts.workSans(color: _muted, fontStyle: FontStyle.italic)),
                )
              else ...[
                Wrap(
                  spacing: 8,
                  children: [
                    for (var i = 0; i < _roles.length; i++)
                      _FilterChip(
                        label: ((_roles[i] as Map<String, dynamic>)['label'] as String? ?? '').toUpperCase(),
                        selected: i == _selected,
                        onTap: () => setState(() => _selected = i),
                      ),
                  ],
                ),
                if (_error != null)
                  Padding(
                    padding: const EdgeInsets.only(top: 10),
                    child: Text(_error!, style: GoogleFonts.workSans(color: _stampRed, fontSize: 12.5)),
                  ),
                const SizedBox(height: 6),
                Expanded(
                  child: ListView(
                    padding: const EdgeInsets.only(top: 8),
                    children: [
                      for (final c in rows) _row(roleKey, c as Map<String, dynamic>),
                      if (anyChanged)
                        Padding(
                          padding: const EdgeInsets.only(top: 12),
                          child: _resetting
                              ? const Center(child: SizedBox(height: 16, width: 16, child: CircularProgressIndicator(strokeWidth: 2, color: _textTertiary)))
                              : InkWell(
                                  onTap: () => _reset(roleKey, roleLabel),
                                  child: Padding(
                                    padding: const EdgeInsets.symmetric(vertical: 8),
                                    child: Text(
                                      'RESET ${roleLabel.toUpperCase()} TO DEFAULTS',
                                      style: GoogleFonts.ibmPlexMono(color: _stampRed, fontSize: 10.5, letterSpacing: 0.8, fontWeight: FontWeight.w600),
                                    ),
                                  ),
                                ),
                        ),
                      if (_audit.isNotEmpty) ...[
                        const SizedBox(height: 20),
                        Text('RECENT CHANGES', style: GoogleFonts.ibmPlexMono(color: _textTertiary, fontSize: 10.5, letterSpacing: 1)),
                        const SizedBox(height: 6),
                        for (final a in _audit) _auditLine(a as Map<String, dynamic>),
                      ],
                    ],
                  ),
                ),
              ],
            ],
          ),
        ),
      ),
    );
  }
}

// Real, new room content, per direct instruction, part of the real
// discoverability-plus-audit pass, third and final domain: projects
// has been a real, working feature since 2026-07-22 (job scopes
// linked through project_id, with a real total quoted/invoiced value
// already computed) with no discoverable surface anywhere in the app.
// Deliberately read-only, same reasoning as the real /projects
// endpoint itself — no "resolve" or "complete" action exists
// server-side for a project, so none gets invented here either.
class _ProjectsRoomContent extends StatefulWidget {
  final Map<String, String> authHeaders;
  const _ProjectsRoomContent({required this.authHeaders});

  @override
  State<_ProjectsRoomContent> createState() => _ProjectsRoomContentState();
}

class _ProjectsRoomContentState extends State<_ProjectsRoomContent> {
  List<dynamic> _items = [];
  bool _loading = true;
  String? _error;

  @override
  void initState() {
    super.initState();
    _fetch();
  }

  Future<void> _fetch() async {
    setState(() => _loading = true);
    try {
      final uri = Uri.parse('$officeApiBase/projects');
      final response = await http.get(uri, headers: widget.authHeaders);
      if (response.statusCode == 200) {
        final data = jsonDecode(response.body) as Map<String, dynamic>;
        if (!mounted) return;
        setState(() {
          _items = data['projects'] as List? ?? [];
          _loading = false;
          _error = null;
        });
      } else {
        if (!mounted) return;
        setState(() {
          _loading = false;
          _error = 'Could not load Projects right now.';
        });
      }
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _loading = false;
        _error = 'Could not load Projects right now.';
      });
    }
  }

  String _rand(num? value) => 'R${(value ?? 0).toStringAsFixed(2)}';

  @override
  Widget build(BuildContext context) {
    return Container(
      width: double.infinity,
      height: double.infinity,
      color: _void,
      child: SafeArea(
        child: Padding(
          padding: const EdgeInsets.all(20),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  Text('PROJECTS', style: GoogleFonts.ibmPlexMono(color: _paper, fontSize: 14, fontWeight: FontWeight.w700, letterSpacing: 1.6)),
                  IconButton(
                    tooltip: 'Close',
                    icon: const Icon(Icons.close, size: 18),
                    color: _muted,
                    onPressed: () => Navigator.of(context).pop(),
                  ),
                ],
              ),
              if (!_loading && _error == null && _items.isNotEmpty) ...[
                const SizedBox(height: 14),
                Text(
                  '${_items.length} ${_items.length == 1 ? 'project' : 'projects'}',
                  style: GoogleFonts.ibmPlexMono(color: _textTertiary, fontSize: 10.5, letterSpacing: 1),
                ),
              ],
              const SizedBox(height: 8),
              if (_loading)
                const Padding(padding: EdgeInsets.only(top: 24), child: Center(child: CircularProgressIndicator(strokeWidth: 2)))
              else if (_error != null)
                Padding(padding: const EdgeInsets.only(top: 24), child: Text(_error!, style: GoogleFonts.workSans(color: _muted, fontStyle: FontStyle.italic)))
              else if (_items.isEmpty)
                Padding(padding: const EdgeInsets.only(top: 24), child: Text('No projects on file.', style: GoogleFonts.workSans(color: _muted, fontStyle: FontStyle.italic)))
              else
                Expanded(
                  child: ListView.separated(
                    padding: const EdgeInsets.only(top: 8),
                    itemCount: _items.length,
                    separatorBuilder: (_, __) => Divider(height: 1, color: _textTertiary.withOpacity(0.1)),
                    itemBuilder: (context, index) {
                      final project = _items[index] as Map<String, dynamic>;
                      final jobScopes = project['jobScopes'] as List? ?? [];
                      return Padding(
                        padding: const EdgeInsets.symmetric(vertical: 14),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              project['customer_name'] as String? ?? 'No customer',
                              style: GoogleFonts.workSans(color: _paper, fontSize: 14, fontWeight: FontWeight.w600),
                            ),
                            if ((project['description'] as String?)?.isNotEmpty ?? false) ...[
                              const SizedBox(height: 3),
                              Text(project['description'] as String, style: GoogleFonts.workSans(color: _muted, fontSize: 13)),
                            ],
                            const SizedBox(height: 8),
                            Row(
                              children: [
                                Text('Quoted ${_rand(project['totalQuoted'] as num?)}', style: GoogleFonts.ibmPlexMono(color: _emberBlue, fontSize: 10.5)),
                                const SizedBox(width: 16),
                                Text('Invoiced ${_rand(project['totalInvoiced'] as num?)}', style: GoogleFonts.ibmPlexMono(color: _confirmedGreen, fontSize: 10.5)),
                              ],
                            ),
                            if (jobScopes.isNotEmpty) ...[
                              const SizedBox(height: 8),
                              for (final js in jobScopes)
                                Padding(
                                  padding: const EdgeInsets.only(top: 3),
                                  child: Text(
                                    '· ${(js as Map<String, dynamic>)['description'] as String? ?? ''}',
                                    style: GoogleFonts.workSans(color: _textTertiary, fontSize: 12.5),
                                  ),
                                ),
                            ],
                          ],
                        ),
                      );
                    },
                  ),
                ),
            ],
          ),
        ),
      ),
    );
  }
}

// Real, new room content, per direct instruction, part of the real
// discoverability-plus-audit pass, fifth real domain: getTrackedStockItems
// has been real, working data since 2026-07-25 with no discoverable
// surface anywhere in the app. Deliberately scoped to current levels
// only, read-only — no resolve action to build, and the related
// discrepancy-resolution piece is deliberately left for a real
// extension of the Suppliers room, not folded in here.
class _StockRoomContent extends StatefulWidget {
  final Map<String, String> authHeaders;
  const _StockRoomContent({required this.authHeaders});

  @override
  State<_StockRoomContent> createState() => _StockRoomContentState();
}

class _StockRoomContentState extends State<_StockRoomContent> {
  List<dynamic> _items = [];
  bool _loading = true;
  String? _error;

  @override
  void initState() {
    super.initState();
    _fetch();
  }

  Future<void> _fetch() async {
    setState(() => _loading = true);
    try {
      final uri = Uri.parse('$officeApiBase/stock');
      final response = await http.get(uri, headers: widget.authHeaders);
      if (response.statusCode == 200) {
        final data = jsonDecode(response.body) as Map<String, dynamic>;
        if (!mounted) return;
        setState(() {
          _items = data['stockItems'] as List? ?? [];
          _loading = false;
          _error = null;
        });
      } else {
        if (!mounted) return;
        setState(() {
          _loading = false;
          _error = 'Could not load Stock right now.';
        });
      }
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _loading = false;
        _error = 'Could not load Stock right now.';
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    return Container(
      width: double.infinity,
      height: double.infinity,
      color: _void,
      child: SafeArea(
        child: Padding(
          padding: const EdgeInsets.all(20),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  Text('STOCK', style: GoogleFonts.ibmPlexMono(color: _paper, fontSize: 14, fontWeight: FontWeight.w700, letterSpacing: 1.6)),
                  IconButton(
                    tooltip: 'Close',
                    icon: const Icon(Icons.close, size: 18),
                    color: _muted,
                    onPressed: () => Navigator.of(context).pop(),
                  ),
                ],
              ),
              const SizedBox(height: 8),
              if (_loading)
                const Padding(padding: EdgeInsets.only(top: 24), child: Center(child: CircularProgressIndicator(strokeWidth: 2)))
              else if (_error != null)
                Padding(padding: const EdgeInsets.only(top: 24), child: Text(_error!, style: GoogleFonts.workSans(color: _muted, fontStyle: FontStyle.italic)))
              else if (_items.isEmpty)
                Padding(padding: const EdgeInsets.only(top: 24), child: Text('No stock items tracked yet.', style: GoogleFonts.workSans(color: _muted, fontStyle: FontStyle.italic)))
              else
                Expanded(
                  child: ListView.separated(
                    padding: const EdgeInsets.only(top: 8),
                    itemCount: _items.length,
                    separatorBuilder: (_, __) => Divider(height: 1, color: _textTertiary.withOpacity(0.1)),
                    itemBuilder: (context, index) {
                      final item = _items[index] as Map<String, dynamic>;
                      final unit = item['unit'] as String?;
                      final qty = item['quantity_on_hand'];
                      return Padding(
                        padding: const EdgeInsets.symmetric(vertical: 12),
                        child: Row(
                          mainAxisAlignment: MainAxisAlignment.spaceBetween,
                          children: [
                            Text(
                              item['name'] as String? ?? '',
                              style: GoogleFonts.workSans(color: _paper, fontSize: 14, fontWeight: FontWeight.w600),
                            ),
                            Text(
                              '$qty${unit != null && unit.isNotEmpty ? ' $unit' : ''}',
                              style: GoogleFonts.ibmPlexMono(color: _emberPurple, fontSize: 13, fontWeight: FontWeight.w600),
                            ),
                          ],
                        ),
                      );
                    },
                  ),
                ),
            ],
          ),
        ),
      ),
    );
  }
}

// Real, first dashboard built per LOOKUP_ROUTING_ARCHITECTURE.md -
// deterministic, zero AI involved, fetching the exact, already-proven
// /debug/financial-snapshot directly. The genuinely new interaction
// pattern: this room can open from a spoken question, not just a tap.
class _FinancialSnapshotRoomContent extends StatefulWidget {
  final Map<String, String> authHeaders;
  const _FinancialSnapshotRoomContent({required this.authHeaders});

  @override
  State<_FinancialSnapshotRoomContent> createState() => _FinancialSnapshotRoomContentState();
}

class _FinancialSnapshotRoomContentState extends State<_FinancialSnapshotRoomContent> {
  Map<String, dynamic>? _data;
  bool _loading = true;
  String? _error;

  @override
  void initState() {
    super.initState();
    _fetch();
  }

  Future<void> _fetch() async {
    try {
      final response = await http.get(Uri.parse('$officeApiBase/debug/financial-snapshot'), headers: widget.authHeaders);
      if (response.statusCode == 200) {
        if (!mounted) return;
        setState(() {
          _data = jsonDecode(response.body) as Map<String, dynamic>;
          _loading = false;
        });
      } else {
        if (!mounted) return;
        setState(() {
          _loading = false;
          _error = 'Could not load the snapshot right now.';
        });
      }
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _loading = false;
        _error = 'Could not load the snapshot right now.';
      });
    }
  }

  String _rand(num? value) => 'R${(value ?? 0).toStringAsFixed(2)}';

  @override
  Widget build(BuildContext context) {
    final cashBasis = _data?['cashBasis'] as Map<String, dynamic>?;
    final pnl = _data?['accrualBasisProfitAndLoss'] as Map<String, dynamic>?;
    final outstanding = _data?['outstanding'] as Map<String, dynamic>?;

    return Container(
      width: double.infinity,
      height: double.infinity,
      color: _void,
      child: SafeArea(
        child: Padding(
          padding: const EdgeInsets.all(20),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  Text('FINANCIAL SNAPSHOT', style: GoogleFonts.ibmPlexMono(color: _paper, fontSize: 14, fontWeight: FontWeight.w700, letterSpacing: 1.6)),
                  IconButton(
                    tooltip: 'Close',
                    icon: const Icon(Icons.close, size: 18),
                    color: _muted,
                    onPressed: () => Navigator.of(context).pop(),
                  ),
                ],
              ),
              const SizedBox(height: 8),
              Text('Real, deterministic numbers - no AI involved', style: GoogleFonts.ibmPlexMono(color: _textTertiary, fontSize: 10.5, letterSpacing: 0.6)),
              const SizedBox(height: 16),
              if (_loading)
                const Padding(padding: EdgeInsets.only(top: 24), child: Center(child: CircularProgressIndicator(strokeWidth: 2)))
              else if (_error != null)
                Padding(padding: const EdgeInsets.only(top: 24), child: Text(_error!, style: GoogleFonts.workSans(color: _muted, fontStyle: FontStyle.italic)))
              else
                Expanded(
                  child: ListView(
                    children: [
                      _snapshotSection('CASH POSITION', [
                        _snapshotRow('Total invoiced', _rand(cashBasis?['totalInvoiced'])),
                        _snapshotRow('Total received', _rand(cashBasis?['totalReceived'])),
                        _snapshotRow('Total expenses', _rand(cashBasis?['totalExpenses'])),
                        _snapshotRow('Rough cash position', _rand(cashBasis?['roughCashPosition']), highlight: true),
                      ]),
                      const SizedBox(height: 24),
                      _snapshotSection('PROFIT & LOSS (all-time)', [
                        _snapshotRow('Revenue', _rand(pnl?['revenue'])),
                        _snapshotRow('Cost of sales', _rand(pnl?['costOfSales'])),
                        _snapshotRow('Gross profit', _rand(pnl?['grossProfit'])),
                        _snapshotRow('Operating expenses', _rand(pnl?['operatingExpenses'])),
                        _snapshotRow('Net profit', _rand(pnl?['netProfit']), highlight: true),
                      ]),
                      const SizedBox(height: 24),
                      _snapshotSection('OUTSTANDING', [
                        _snapshotRow('Total outstanding', _rand(outstanding?['totalOutstanding']), highlight: true),
                        _snapshotRow('Customers owing', '${outstanding?['customerCount'] ?? 0}'),
                      ]),
                    ],
                  ),
                ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _snapshotSection(String title, List<Widget> rows) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(title, style: GoogleFonts.ibmPlexMono(color: _emberRed, fontSize: 11, fontWeight: FontWeight.w700, letterSpacing: 1)),
        const SizedBox(height: 10),
        ...rows,
      ],
    );
  }

  Widget _snapshotRow(String label, String value, {bool highlight = false}) {
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 6),
      child: Row(
        mainAxisAlignment: MainAxisAlignment.spaceBetween,
        children: [
          Text(label, style: GoogleFonts.workSans(color: highlight ? _paper : _muted, fontSize: 14, fontWeight: highlight ? FontWeight.w600 : FontWeight.w400)),
          Text(value, style: GoogleFonts.ibmPlexMono(color: highlight ? _paper : _textTertiary, fontSize: 14, fontWeight: highlight ? FontWeight.w700 : FontWeight.w400)),
        ],
      ),
    );
  }
}

// Real, second dashboard, per LOOKUP_ROUTING_ARCHITECTURE.md.
// Deliberately honest about a real, current limitation: reuses the
// same outstanding-by-customer data as the snapshot, since a real,
// age-bucketed (30/60/90 day) breakdown doesn't exist behind this
// endpoint yet - shown as a plain, sorted list rather than pretending
// a bucketed view that isn't real.
class _AgedDebtorsRoomContent extends StatefulWidget {
  final Map<String, String> authHeaders;
  const _AgedDebtorsRoomContent({required this.authHeaders});

  @override
  State<_AgedDebtorsRoomContent> createState() => _AgedDebtorsRoomContentState();
}

class _AgedDebtorsRoomContentState extends State<_AgedDebtorsRoomContent> {
  List<dynamic> _rows = [];
  num _total = 0;
  bool _loading = true;
  String? _error;

  @override
  void initState() {
    super.initState();
    _fetch();
  }

  Future<void> _fetch() async {
    try {
      final response = await http.get(Uri.parse('$officeApiBase/debug/financial-snapshot'), headers: widget.authHeaders);
      if (response.statusCode == 200) {
        final data = jsonDecode(response.body) as Map<String, dynamic>;
        final outstanding = data['outstanding'] as Map<String, dynamic>?;
        if (!mounted) return;
        setState(() {
          _rows = outstanding?['byCustomer'] as List? ?? [];
          _total = (outstanding?['totalOutstanding'] as num?) ?? 0;
          _loading = false;
        });
      } else {
        if (!mounted) return;
        setState(() {
          _loading = false;
          _error = 'Could not load aged debtors right now.';
        });
      }
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _loading = false;
        _error = 'Could not load aged debtors right now.';
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    return Container(
      width: double.infinity,
      height: double.infinity,
      color: _void,
      child: SafeArea(
        child: Padding(
          padding: const EdgeInsets.all(20),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  Text('AGED DEBTORS', style: GoogleFonts.ibmPlexMono(color: _paper, fontSize: 14, fontWeight: FontWeight.w700, letterSpacing: 1.6)),
                  IconButton(
                    tooltip: 'Close',
                    icon: const Icon(Icons.close, size: 18),
                    color: _muted,
                    onPressed: () => Navigator.of(context).pop(),
                  ),
                ],
              ),
              const SizedBox(height: 8),
              Text('Not yet bucketed by age - sorted by amount owed', style: GoogleFonts.ibmPlexMono(color: _textTertiary, fontSize: 10.5, letterSpacing: 0.4)),
              const SizedBox(height: 16),
              if (_loading)
                const Padding(padding: EdgeInsets.only(top: 24), child: Center(child: CircularProgressIndicator(strokeWidth: 2)))
              else if (_error != null)
                Padding(padding: const EdgeInsets.only(top: 24), child: Text(_error!, style: GoogleFonts.workSans(color: _muted, fontStyle: FontStyle.italic)))
              else if (_rows.isEmpty)
                Padding(padding: const EdgeInsets.only(top: 24), child: Text('Nobody owes you anything right now.', style: GoogleFonts.workSans(color: _muted, fontStyle: FontStyle.italic)))
              else ...[
                Text('R${_total.toStringAsFixed(2)} total outstanding', style: GoogleFonts.ibmPlexMono(color: _emberRed, fontSize: 16, fontWeight: FontWeight.w700)),
                const SizedBox(height: 14),
                Expanded(
                  child: ListView.separated(
                    itemCount: _rows.length,
                    separatorBuilder: (_, __) => Divider(height: 1, color: _textTertiary.withOpacity(0.1)),
                    itemBuilder: (context, index) {
                      final row = _rows[index] as Map<String, dynamic>;
                      return Padding(
                        padding: const EdgeInsets.symmetric(vertical: 12),
                        child: Row(
                          mainAxisAlignment: MainAxisAlignment.spaceBetween,
                          children: [
                            Text(row['customer'] as String? ?? '', style: GoogleFonts.workSans(color: _paper, fontSize: 15)),
                            Text('R${((row['owes'] as num?) ?? 0).toStringAsFixed(2)}', style: GoogleFonts.ibmPlexMono(color: _emberRed, fontSize: 14, fontWeight: FontWeight.w600)),
                          ],
                        ),
                      );
                    },
                  ),
                ),
              ],
            ],
          ),
        ),
      ),
    );
  }
}

class _FilterChip extends StatelessWidget {
  final String label;
  final bool selected;
  final VoidCallback onTap;
  const _FilterChip({required this.label, required this.selected, required this.onTap});

  @override
  Widget build(BuildContext context) {
    return A11yButton(label: label, selected: selected, onTap: onTap, child: GestureDetector(
      onTap: onTap,
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
        decoration: BoxDecoration(
          color: selected ? _emberRed.withOpacity(0.16) : Colors.transparent,
          borderRadius: BorderRadius.circular(20),
          border: Border.all(color: selected ? _emberRed.withOpacity(0.5) : _textTertiary.withOpacity(0.25)),
        ),
        child: Text(
          label,
          style: GoogleFonts.ibmPlexMono(color: selected ? _emberRed : _textTertiary, fontSize: 10.5, fontWeight: FontWeight.w600, letterSpacing: 0.5),
        ),
      ),
    ));
  }
}

class FilamentOrb extends StatefulWidget {
  final bool isRecording;
  final double size;
  // Real, bounded milestone: "the Orb visibly knows which Ember was
  // tapped." ignitionSeq is an incrementing counter - each real
  // increment records a new reaction start time, the same pattern
  // already proven for isRecording's own tapTime. reactColor carries
  // which ember caused it.
  final int ignitionSeq;
  final Color? reactColor;
  const FilamentOrb({
    super.key,
    required this.isRecording,
    this.size = 220,
    this.ignitionSeq = 0,
    this.reactColor,
  });

  @override
  State<FilamentOrb> createState() => _FilamentOrbState();
}

class _FilamentOrbState extends State<FilamentOrb> with SingleTickerProviderStateMixin {
  ui.FragmentProgram? _program;
  late AnimationController _ticker;
  double _tapTime = -1;
  double _ignitionTime = -1;
  Color _reactColor = _emberAmber;
  final DateTime _start = DateTime.now();

  @override
  void initState() {
    super.initState();
    _ticker = AnimationController(vsync: this, duration: const Duration(seconds: 1))..repeat();
    _loadShader();
  }

  @override
  void didUpdateWidget(covariant FilamentOrb oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (widget.isRecording && !oldWidget.isRecording) {
      _tapTime = DateTime.now().difference(_start).inMilliseconds / 1000.0;
    }
    if (widget.ignitionSeq != oldWidget.ignitionSeq) {
      _ignitionTime = DateTime.now().difference(_start).inMilliseconds / 1000.0;
      _reactColor = widget.reactColor ?? _emberAmber;
    }
  }

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    // Reduced motion: the shader's own clock stops, so nothing here repaints on its own.
    if (reducedMotion(context)) {
      _ticker.stop();
    } else if (!_ticker.isAnimating) {
      _ticker.repeat();
    }
  }

  Future<void> _loadShader() async {
    final program = await ui.FragmentProgram.fromAsset('shaders/filament_orb.frag');
    if (!mounted) return;
    setState(() => _program = program);
  }

  @override
  Widget build(BuildContext context) {
    final program = _program;
    final still = reducedMotion(context);
    if (program == null) return const SizedBox.shrink();

    return AnimatedBuilder(
      animation: _ticker,
      builder: (_, __) {
        return CustomPaint(
          size: Size(widget.size, widget.size),
          painter: _FilamentOrbPainter(
            program: program,
            energy: widget.isRecording ? 1.0 : 0.0,
            time: still ? 4.0 : DateTime.now().difference(_start).inMilliseconds / 1000.0,
            tapTime: still ? -1 : _tapTime,
            ignitionTime: still ? -1 : _ignitionTime,
            reactColor: _reactColor,
          ),
        );
      },
    );
  }

  @override
  void dispose() {
    _ticker.dispose();
    super.dispose();
  }
}

class _FilamentOrbPainter extends CustomPainter {
  final ui.FragmentProgram program;
  final double energy;
  final double time;
  final double tapTime;
  final double ignitionTime;
  final Color reactColor;

  _FilamentOrbPainter({
    required this.program,
    required this.energy,
    required this.time,
    required this.tapTime,
    required this.ignitionTime,
    required this.reactColor,
  });

  @override
  void paint(Canvas canvas, Size size) {
    final shader = program.fragmentShader();
    // Uniform order must match filament_orb.frag exactly: uSize
    // (vec2), uTime, uEnergy, uTapTime, uIgnitionTime, uReactColor
    // (vec3).
    shader.setFloat(0, size.width);
    shader.setFloat(1, size.height);
    shader.setFloat(2, time);
    shader.setFloat(3, energy);
    shader.setFloat(4, tapTime);
    shader.setFloat(5, ignitionTime);
    shader.setFloat(6, reactColor.red / 255.0);
    shader.setFloat(7, reactColor.green / 255.0);
    shader.setFloat(8, reactColor.blue / 255.0);

    canvas.drawRect(Offset.zero & size, Paint()..shader = shader);
  }

  @override
  bool shouldRepaint(covariant _FilamentOrbPainter old) => true;
}

// Real, direct feedback: "imagine a dark lake where these embers
// float in. It's alive. It has depth to it. It's a liquid. It's not
// a blank piece of paper." Extends the same, already-proven shader
// technique (domain-warped noise, no broad directional light) from
// just the orb to the void itself. Deliberately subtle - this is
// background, not foreground - offline-verified before ever reaching
// a device.
class VoidLake extends StatefulWidget {
  const VoidLake({super.key});

  @override
  State<VoidLake> createState() => _VoidLakeState();
}

class _VoidLakeState extends State<VoidLake> with SingleTickerProviderStateMixin {
  ui.FragmentProgram? _program;
  late AnimationController _ticker;
  final DateTime _start = DateTime.now();

  @override
  void initState() {
    super.initState();
    _ticker = AnimationController(vsync: this, duration: const Duration(seconds: 1))..repeat();
    _loadShader();
  }

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    // Reduced motion: the shader's own clock stops, so nothing here repaints on its own.
    if (reducedMotion(context)) {
      _ticker.stop();
    } else if (!_ticker.isAnimating) {
      _ticker.repeat();
    }
  }

  Future<void> _loadShader() async {
    final program = await ui.FragmentProgram.fromAsset('shaders/void_lake.frag');
    if (!mounted) return;
    setState(() => _program = program);
  }

  @override
  Widget build(BuildContext context) {
    final program = _program;
    final still = reducedMotion(context);
    // Deliberate, honest fallback - the exact, real _void color, so
    // there's never a flash of an unstyled background while the
    // shader loads.
    if (program == null) return Container(color: _void);

    return AnimatedBuilder(
      animation: _ticker,
      builder: (_, __) => CustomPaint(
        size: Size.infinite,
        painter: _VoidLakePainter(
          program: program,
          time: still ? 4.0 : DateTime.now().difference(_start).inMilliseconds / 1000.0,
        ),
      ),
    );
  }

  @override
  void dispose() {
    _ticker.dispose();
    super.dispose();
  }
}

class _VoidLakePainter extends CustomPainter {
  final ui.FragmentProgram program;
  final double time;

  _VoidLakePainter({required this.program, required this.time});

  @override
  void paint(Canvas canvas, Size size) {
    final shader = program.fragmentShader();
    // Uniform order must match void_lake.frag exactly: uSize (vec2),
    // uTime.
    shader.setFloat(0, size.width);
    shader.setFloat(1, size.height);
    shader.setFloat(2, time);
    canvas.drawRect(Offset.zero & size, Paint()..shader = shader);
  }

  @override
  bool shouldRepaint(covariant _VoidLakePainter old) => true;
}

class _CircleGlowPainter extends CustomPainter {
  final Color color;
  final double coreDiameter;
  final double glowIntensity;
  final double glowSpread;

  _CircleGlowPainter({
    required this.color,
    required this.coreDiameter,
    required this.glowIntensity,
    required this.glowSpread,
  });

  @override
  void paint(Canvas canvas, Size size) {
    final center = Offset(size.width / 2, size.height / 2);
    final glowRadius = (coreDiameter / 2) * 1.6 * glowSpread;
    final glowPaint = Paint()
      ..shader = RadialGradient(
        colors: [color.withOpacity(glowIntensity), color.withOpacity(0.0)],
      ).createShader(Rect.fromCircle(center: center, radius: glowRadius));
    canvas.drawCircle(center, glowRadius, glowPaint);

    // Real feature 2026-07-28 — the floor reflection from the
    // reference image: a dim, flattened glow directly beneath the
    // orb, as if it's resting on a surface rather than floating in
    // pure void.
    final floorCenter = Offset(center.dx, center.dy + coreDiameter * 0.42);
    final floorRect = Rect.fromCenter(center: floorCenter, width: coreDiameter * 0.9, height: coreDiameter * 0.22);
    final floorPaint = Paint()
      ..shader = RadialGradient(
        colors: [color.withOpacity(glowIntensity * 0.5), color.withOpacity(0.0)],
      ).createShader(floorRect);
    canvas.drawOval(floorRect, floorPaint);
  }

  @override
  bool shouldRepaint(covariant _CircleGlowPainter oldPainter) {
    return oldPainter.color != color ||
        oldPainter.coreDiameter != coreDiameter ||
        oldPainter.glowIntensity != glowIntensity ||
        oldPainter.glowSpread != glowSpread;
  }
}

// Real feature 2026-07-27 — the sigh state (Ether manifesto section
// 03, "when nothing is urgent, the app tells you to breathe"). Shown
// only when every real ember count is genuinely zero and nothing has
// been said yet this session — never simulated, never shown by
// default. Deliberately calm: no card, no border, just centered text
// in the real breathe color, matching the manifesto's own described
// state exactly.
// Real feature 2026-07-28 — the decorative, wide-field spark layer
// from the reference image. Real, seeded randomness per spark
// (position, size, drift, appear/fade timing) so none repeat or
// synchronize, rendered via a single CustomPainter — one paint pass
// for ~28 sparks, not 28 separate animating widgets, matching the
// same performance discipline as the real embers.
class _AmbientSparkField extends StatefulWidget {
  final OfficeClock clock;
  const _AmbientSparkField({required this.clock});

  @override
  State<_AmbientSparkField> createState() => _AmbientSparkFieldState();
}

class _Spark {
  final double x;
  final double y;
  final double size;
  final double driftSpeed;
  final double driftAngle;
  final double fadePhase;
  final double fadeSpeed;
  const _Spark({
    required this.x,
    required this.y,
    required this.size,
    required this.driftSpeed,
    required this.driftAngle,
    required this.fadePhase,
    required this.fadeSpeed,
  });
}

class _AmbientSparkFieldState extends State<_AmbientSparkField> {
  // Runtime migration: no longer owns its own AnimationController -
  // reads the shared widget.clock instead. The original 60-second
  // wrapping only ever fed periodic sin/cos calculations, which are
  // identical for any equivalent angle regardless of how large the
  // input gets - elapsedSeconds needs no rescaling or wrapping at all.
  late final List<_Spark> _sparks;

  @override
  void initState() {
    super.initState();
    final random = math.Random(42);
    _sparks = List.generate(28, (i) {
      return _Spark(
        x: random.nextDouble(),
        y: random.nextDouble(),
        size: 1.5 + random.nextDouble() * 3.5,
        driftSpeed: 0.004 + random.nextDouble() * 0.008,
        driftAngle: random.nextDouble() * 2 * math.pi,
        fadePhase: random.nextDouble() * 2 * math.pi,
        fadeSpeed: 0.3 + random.nextDouble() * 0.7,
      );
    });
  }

  @override
  Widget build(BuildContext context) {
    return IgnorePointer(
      child: RepaintBoundary(
        child: AnimatedBuilder(
          animation: widget.clock,
          builder: (context, child) {
            return CustomPaint(
              size: Size.infinite,
              painter: _SparkFieldPainter(sparks: _sparks, time: widget.clock.elapsedSeconds),
            );
          },
        ),
      ),
    );
  }
}

class _SparkFieldPainter extends CustomPainter {
  final List<_Spark> sparks;
  final double time;
  _SparkFieldPainter({required this.sparks, required this.time});

  @override
  void paint(Canvas canvas, Size size) {
    for (var i = 0; i < sparks.length; i++) {
      final spark = sparks[i];
      final drift = spark.driftSpeed * time;
      final dx = (spark.x + math.cos(spark.driftAngle) * drift) % 1.0;
      final dy = (spark.y - drift * 1.3) % 1.0; // drifting slowly upward, wrapping around
      // Real, direct feedback: "crackling flickering... not orb
      // looking floating balls." Real crackle instead of a smooth
      // sine wave, same fix as the 5 real embers.
      final crackle = _crackleValue(time, spark.fadeSpeed * 3, i * 7919);
      final opacity = (0.1 + crackle * 0.55).clamp(0.0, 0.65);
      final position = Offset(dx * size.width, (dy < 0 ? dy + 1.0 : dy) * size.height);
      final paint = Paint()
        ..shader = RadialGradient(
          // Sharper, smaller core - staying bright most of the way
          // out, then falling off quickly, rather than one smooth,
          // gradual fade across the whole radius.
          stops: const [0.0, 0.4, 1.0],
          colors: [_pulse.withOpacity(opacity), _pulse.withOpacity(opacity * 0.6), _pulse.withOpacity(0.0)],
        ).createShader(Rect.fromCircle(center: position, radius: spark.size * 2.2));
      canvas.drawCircle(position, spark.size, paint);
    }
  }

  @override
  bool shouldRepaint(covariant _SparkFieldPainter oldPainter) => oldPainter.time != time;
}

class _SighState extends StatelessWidget {
  const _SighState();

  @override
  Widget build(BuildContext context) {
    return Center(
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 32),
        child: Text(
          'Nothing urgent.\nBreathe.',
          textAlign: TextAlign.center,
          style: GoogleFonts.workSans(
            fontSize: 20,
            color: _breathe,
            height: 1.5,
            fontWeight: FontWeight.w400,
          ),
        ),
      ),
    );
  }
}

// Real feature 2026-07-28 — the persistent, time-of-day-aware
// greeting from the reference image. Distinct from the sigh state,
// which stays specifically for genuine "all clear" relief; this is
// the default, neutral welcome shown whenever nothing has been said
// yet but there's real, ordinary business state to attend to. Uses
// the real, signed-in user's email to derive a first name, rather
// than hardcoding a specific person's name into the app itself.
class _Greeting extends StatelessWidget {
  const _Greeting({this.userEmail});
  final String? userEmail;

  String get _timeOfDayGreeting {
    final hour = DateTime.now().hour;
    if (hour < 12) return 'Good morning';
    if (hour < 18) return 'Good afternoon';
    return 'Good evening';
  }

  String? get _firstName {
    if (userEmail == null || !userEmail!.contains('@')) return null;
    final local = userEmail!.split('@').first;
    final namePart = local.split(RegExp(r'[._]')).first;
    if (namePart.isEmpty) return null;
    return namePart[0].toUpperCase() + namePart.substring(1).toLowerCase();
  }

  @override
  Widget build(BuildContext context) {
    final name = _firstName;
    return Center(
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 32),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Text(
              name != null ? '$_timeOfDayGreeting, $name.' : '$_timeOfDayGreeting.',
              textAlign: TextAlign.center,
              style: GoogleFonts.workSans(fontSize: 19, color: _textPrimary, fontWeight: FontWeight.w400),
            ),
            const SizedBox(height: 4),
            Text(
              'How can I help?',
              textAlign: TextAlign.center,
              style: GoogleFonts.workSans(fontSize: 17, color: _textSecondary, fontWeight: FontWeight.w300),
            ),
          ],
        ),
      ),
    );
  }
}

// Real, decisive rebuild toward DESIGN_CONSTITUTION_V2.md's Home
// Screen Specification. "One large red circle. Everything else is
// secondary... It is not a button. It is presence." Embers scattered
// above it as ambient atmosphere, never a neat navigation row. Camera,
// document, and write are real, still-needed secondary intake paths
// (the Constitution's own spec names them explicitly) but rendered as
// small, low-opacity "almost silhouettes," never competing visually
// with the one, dominant object.
class _TalkArea extends StatelessWidget {
  final EmberCounts embers;
  final void Function(String emberId) onEmberTap;
  final TextEditingController controller;
  final bool isRecording;
  final bool isWriteMode;
  final bool isAllClear;
  final OfficeClock clock;
  final String? thinkingEmberId;
  // Real, bounded milestone: "the Orb visibly knows which Ember was
  // tapped and reacts to it." tapPulseFor drives each ember's own
  // brief brighten; ignitionSeq/reactColor drive the orb's shader-
  // side reaction. Purely Ember → Orb - no room/route involvement.
  final double Function(String emberId) tapPulseFor;
  final int ignitionSeq;
  final Color? reactColor;
  // Real bug fix, found via the real compile error: this was
  // referenced directly as _financeEmberKey (a field on
  // _OfficeHomeState) from inside this completely separate widget
  // class, which has no access to it. Passed down properly, the same
  // way every other piece of ignition state already is.
  final GlobalKey financeEmberKey;
  // Real, temporary isolation test field - not permanent.
  final GlobalKey tasksTestEmberKey;
  // Real doorway support for the remaining three real embers -
  // suppliers, scheduler, pending. Tasks reuses tasksTestEmberKey
  // above (its diagnostic role is done, its GlobalKey isn't).
  final GlobalKey suppliersEmberKey;
  final GlobalKey schedulerEmberKey;
  final GlobalKey pendingEmberKey;
  final GlobalKey peopleEmberKey;
  // Real orb rebuild, Stage 1, 2026-08-07 — deliberately just a
  // shader reference and a bool, nothing state-derived passed to the
  // shader itself. Falls back to the proven old orb whenever
  // stage1Shader is null, toggle or not.
  final bool useShaderOrb;
  final ui.FragmentShader? stage1Shader;
  final bool useTearEmbers;
  final ui.FragmentProgram? emberTearProgram;
  final VoidCallback onSend;
  final VoidCallback onMicTap;
  final VoidCallback onCameraTap;
  final VoidCallback onDocumentTap;
  final VoidCallback onToggleWriteMode;
  final VoidCallback onDiscard;

  const _TalkArea({
    required this.embers,
    required this.onEmberTap,
    required this.controller,
    required this.isRecording,
    required this.isWriteMode,
    required this.isAllClear,
    required this.clock,
    required this.thinkingEmberId,
    required this.tapPulseFor,
    required this.ignitionSeq,
    required this.reactColor,
    required this.financeEmberKey,
    required this.tasksTestEmberKey,
    required this.suppliersEmberKey,
    required this.schedulerEmberKey,
    required this.pendingEmberKey,
    required this.peopleEmberKey,
    required this.useShaderOrb,
    required this.stage1Shader,
    required this.useTearEmbers,
    required this.emberTearProgram,
    required this.onSend,
    required this.onMicTap,
    required this.onCameraTap,
    required this.onDocumentTap,
    required this.onToggleWriteMode,
    required this.onDiscard,
  });

  @override
  Widget build(BuildContext context) {
    return SafeArea(
      top: false,
      child: Container(
        // Real fix, found live: a cramped, fixed 260px strip made the
        // circle read as stranded at the very bottom of an empty
        // screen rather than genuinely situated in the space. A real
        // fraction of the actual available height gives it room to
        // feel like presence rather than an afterthought.
        height: MediaQuery.of(context).size.height * 0.62,
        padding: const EdgeInsets.fromLTRB(24, 8, 24, 20),
        child: isWriteMode ? _buildWriteMode() : _buildTalkState(),
      ),
    );
  }

  Widget _buildTalkState() {
    return Stack(
      // Real bug fix, found live: same Stack default-clipping issue,
      // applied consistently at the outermost level too.
      clipBehavior: Clip.none,
      children: [
        // Real, temporary diagnostic marker - not permanent. Added
        // directly in response to three consecutive rebuilds showing
        // zero visible change despite a large, confirmed code edit.
        // A real, direct way to confirm whether a given install
        // genuinely contains this exact code, rather than continuing
        // to infer it indirectly from ember positions.
        Positioned(
          top: 0,
          left: 0,
          child: Text('BUILD v5', style: GoogleFonts.ibmPlexMono(color: Colors.red, fontSize: 11, fontWeight: FontWeight.w700)),
        ),
        // Real, direct feedback: "the embers should feel like they're
        // waiting for Peter... coals lying underneath [the button]."
        // Real feedback, 2026-08-08: "the embers are still sort of
        // under the orb... they should be aligned on the left
        // vertical." When the tear shader is active and loaded, this
        // is a genuinely different arrangement, not just a recolor —
        // vertically stacked along the left edge instead of a tight
        // horizontal cluster fighting the orb for the same small
        // patch of screen. Falls back to the exact original
        // horizontal cluster whenever the toggle is off or the
        // shader hasn't loaded yet, same discipline as the orb.
        if (useTearEmbers && emberTearProgram != null)
          Align(
            alignment: const Alignment(-0.86, -0.55),
            child: SizedBox(
              width: 60,
              height: 330,
              child: Stack(
                clipBehavior: Clip.none,
                children: [
                  Positioned(left: 12, top: 0, child: A11yButton(label: emberLabel('Tasks', embers.tasks), replaceChild: false, child: _EmberTear(key: tasksTestEmberKey, program: emberTearProgram!, color: _emberAmber, count: embers.tasks, onTap: () => onEmberTap('tasks'), clock: clock, isThinking: thinkingEmberId == 'tasks', seedOffset: 0.0))),
                  Positioned(left: 4, top: 55, child: A11yButton(label: emberLabel('Schedule', embers.scheduler), replaceChild: false, child: _EmberTear(key: schedulerEmberKey, program: emberTearProgram!, color: _emberBlue, count: embers.scheduler, onTap: () => onEmberTap('scheduler'), clock: clock, isThinking: thinkingEmberId == 'scheduler', seedOffset: 1.0))),
                  Positioned(left: 16, top: 110, child: A11yButton(label: emberLabel('Finance', embers.finance), replaceChild: false, child: _EmberTear(key: financeEmberKey, program: emberTearProgram!, color: _emberRed, count: embers.finance, onTap: () => onEmberTap('finance'), clock: clock, isThinking: thinkingEmberId == 'finance', seedOffset: 2.0))),
                  Positioned(left: 2, top: 165, child: A11yButton(label: emberLabel('Suppliers', embers.suppliers), replaceChild: false, child: _EmberTear(key: suppliersEmberKey, program: emberTearProgram!, color: _emberPurple, count: embers.suppliers, onTap: () => onEmberTap('suppliers'), clock: clock, isThinking: thinkingEmberId == 'suppliers', seedOffset: 3.0))),
                  Positioned(left: 14, top: 220, child: A11yButton(label: emberLabel('Pending', embers.pending), replaceChild: false, child: _EmberTear(key: pendingEmberKey, program: emberTearProgram!, color: _emberSage, count: embers.pending, onTap: () => onEmberTap('pending'), clock: clock, isThinking: thinkingEmberId == 'pending', seedOffset: 4.0))),
                  Positioned(left: 26, top: 275, child: A11yButton(label: emberLabel('People', 0), replaceChild: false, child: _EmberTear(key: peopleEmberKey, program: emberTearProgram!, color: _breathe, count: 0, onTap: () => onEmberTap('people'), clock: clock, isThinking: thinkingEmberId == 'people', seedOffset: 5.0))),
                ],
              ),
            ),
          )
        else
          // Moved from a side cluster to directly beneath the circle —
          // a wider, flatter spread reading as a hearth rather than
          // orbiting satellites. Genuinely scattered — varying x and y,
          // never a neat, aligned row — real weighted orbs, each
          // drifting independently.
          Align(
            alignment: const Alignment(0, -0.55),
            child: SizedBox(
              width: 200,
              height: 80,
              child: Stack(
                // Real bug fix, found live: same Stack default-clipping
                // issue as the primary circle - each ember's own
                // OverflowBox glow can genuinely exceed this small
                // 160x60 container, and Stack's default Clip.hardEdge
                // would cut it off right at that boundary.
                clipBehavior: Clip.none,
                children: [
                  Positioned(left: 10, top: 18, child: A11yButton(label: emberLabel('Tasks', embers.tasks), replaceChild: false, child: _Ember(key: tasksTestEmberKey, color: _emberAmber, count: embers.tasks, onTap: () => onEmberTap('tasks'), clock: clock, isThinking: thinkingEmberId == 'tasks', tapPulse: () => tapPulseFor('tasks')))),
                  Positioned(left: 46, top: 2, child: A11yButton(label: emberLabel('Schedule', embers.scheduler), replaceChild: false, child: _Ember(key: schedulerEmberKey, color: _emberBlue, count: embers.scheduler, onTap: () => onEmberTap('scheduler'), clock: clock, isThinking: thinkingEmberId == 'scheduler', tapPulse: () => tapPulseFor('scheduler')))),
                  Positioned(left: 74, top: 24, child: A11yButton(label: emberLabel('Finance', embers.finance), replaceChild: false, child: _Ember(key: financeEmberKey, color: _emberRed, count: embers.finance, onTap: () => onEmberTap('finance'), clock: clock, isThinking: thinkingEmberId == 'finance', tapPulse: () => tapPulseFor('finance')))),
                  Positioned(left: 104, top: 6, child: A11yButton(label: emberLabel('Suppliers', embers.suppliers), replaceChild: false, child: _Ember(key: suppliersEmberKey, color: _emberPurple, count: embers.suppliers, onTap: () => onEmberTap('suppliers'), clock: clock, isThinking: thinkingEmberId == 'suppliers', tapPulse: () => tapPulseFor('suppliers')))),
                  Positioned(left: 132, top: 20, child: A11yButton(label: emberLabel('Pending', embers.pending), replaceChild: false, child: _Ember(key: pendingEmberKey, color: _emberSage, count: embers.pending, onTap: () => onEmberTap('pending'), clock: clock, isThinking: thinkingEmberId == 'pending', tapPulse: () => tapPulseFor('pending')))),
                  Positioned(left: 160, top: 34, child: A11yButton(label: emberLabel('People', 0), replaceChild: false, child: _Ember(key: peopleEmberKey, color: _breathe, count: 0, onTap: () => onEmberTap('people'), clock: clock, isThinking: thinkingEmberId == 'people', tapPulse: () => tapPulseFor('people')))),
                ],
              ),
            ),
          ),
        // Real, direct feedback: "the button should almost float...
        // lift it about 40-60 pixels. It should feel suspended."
        Align(
          alignment: const Alignment(0, -0.18),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              // The primary object. Real, direct feedback: "the button
              // itself is the microphone" — no icon at all, and the
              // glow now breathes on a real, slow cycle rather than
              // sitting static, "like a sleeping person." Wrapped in
              // its own RepaintBoundary — the same continuously-
              // repainting, glow-heavy pattern as the embers, isolated
              // the same way.
              RepaintBoundary(
                child: AnimatedBuilder(
                  animation: clock,
                  builder: (context, child) {
                // Real migration: reads the shared clock instead of
                // its own, independent AnimationController. A smooth
                // sine wave over an 8-second period - genuinely
                // smoother than the original's linear triangle wave
                // (0..1..0 via reverse:true), and a better match for
                // "breathe" as a metaphor.
                final breatheValue = (math.sin(motionSeconds(context, clock.elapsedSeconds) * (2 * math.pi / 8)) + 1) / 2;
                final baseColor = isRecording ? _pulse : (isAllClear ? _breathe : _pulse);
                // Real, genuine performance fix: replaces the previous
                // BoxShadow blur with a CustomPainter glow halo layered
                // behind the solid circle - same rationale as the
                // embers' _EmberGlowPainter, no blur kernel recomputed
                // every tick.
                return A11yButton(label: isRecording ? 'Stop listening' : 'Talk to The Office', onTap: onMicTap, child: GestureDetector(
                  onTap: onMicTap,
                  child: SizedBox(
                    width: 160,
                    height: 160,
                    child: Stack(
                      alignment: Alignment.center,
                      // Real bug fix, found live: Stack defaults to
                      // Clip.hardEdge, clipping children to its own
                      // 160x160 bounds regardless of OverflowBox's own
                      // no-clip behavior - very likely the actual,
                      // remaining cause of the box artifact around the
                      // circle even after the earlier OverflowBox fix.
                      clipBehavior: Clip.none,
                      children: [
                        // Real bug, found live: the glow radius at
                        // higher breathe values exceeds this 160x160
                        // layout size, so Flutter was clipping the
                        // paint at that boundary — the visible hard
                        // rectangular edge around the circle.
                        // OverflowBox lets the glow paint into a real,
                        // larger area without changing the tap target.
                        OverflowBox(
                          maxWidth: 220,
                          maxHeight: 220,
                          child: CustomPaint(
                            size: const Size(220, 220),
                            painter: _CircleGlowPainter(
                              color: baseColor,
                              coreDiameter: 96,
                              glowIntensity: 0.22 + (0.18 * breatheValue),
                              glowSpread: 1.0 + (0.35 * breatheValue),
                            ),
                          ),
                        ),
                        // Real orb rebuild, Stage 1, swapped for
                        // FilamentOrb (brought over from the A/B
                        // experiment branch) - confirmed working, real
                        // motion, genuinely rich detail, now the
                        // chosen orb. useShaderOrb still required, or
                        // this falls straight back to the exact,
                        // untouched original gradient Container below
                        // - the proven orb stays reachable no matter
                        // what.
                        if (useShaderOrb)
                          SizedBox(
                            width: 96,
                            height: 96,
                            child: FilamentOrb(isRecording: isRecording, size: 96, ignitionSeq: ignitionSeq, reactColor: reactColor),
                          )
                        else
                          Container(
                            width: 96,
                            height: 96,
                            decoration: BoxDecoration(
                              shape: BoxShape.circle,
                              // Real feature 2026-07-28 — reworked with
                              // real, tuned color stops for a rim-light
                              // effect and softer, more gradual falloff,
                              // matching the reference image's layered
                              // depth rather than one flat two-color
                              // gradient: a bright highlight near the
                              // light source, the main body color, a
                              // darker mid-tone for real depth, then a
                              // brighter rim right at the edge -
                              // simulating light wrapping around a
                              // sphere.
                              gradient: RadialGradient(
                                center: const Alignment(-0.3, -0.3),
                                stops: const [0.0, 0.35, 0.75, 1.0],
                                colors: isRecording
                                    ? [
                                        Color.lerp(_pulse, Colors.white, 0.35)!,
                                        _pulse,
                                        const Color(0xFF8B0000),
                                        const Color(0xFFFF6B4A),
                                      ]
                                    : isAllClear
                                        ? [
                                            Color.lerp(_breathe, Colors.white, 0.35)!,
                                            _breathe,
                                            const Color(0xFF1A5F55),
                                            const Color(0xFF5FD9C4),
                                          ]
                                        : [
                                            Color.lerp(_pulse, Colors.white, 0.35)!,
                                            _pulse,
                                            const Color(0xFF8B0000),
                                            const Color(0xFFFF6B4A),
                                          ],
                              ),
                            ),
                          ),
                      ],
                    ),
                  ),
                ));
              },
                ),
              ),
              const SizedBox(height: 14),
              // Real feature 2026-07-28 — the persistent subtitle from
              // the reference image, matched directly.
              Text(
                'TAP OR HOLD TO SPEAK',
                style: GoogleFonts.ibmPlexMono(color: _textTertiary, fontSize: 11, letterSpacing: 1.6),
              ),
            ],
          ),
        ),
        // Real, still-needed secondary intake paths (Home Screen
        // Specification names camera, files, and edit transcript
        // explicitly) — reduced close to invisible, a whisper rather
        // than a row of choices, per the direct feedback that they
        // were still saying "choose your workflow."
        Positioned(
          bottom: 0,
          child: Row(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              IconButton(
                tooltip: 'Take a photo',
                iconSize: 18,
                icon: const Icon(Icons.camera_alt_outlined),
                color: _textTertiary.withOpacity(0.08),
                onPressed: onCameraTap,
              ),
              IconButton(
                tooltip: 'Attach a document',
                iconSize: 18,
                icon: const Icon(Icons.attach_file),
                color: _textTertiary.withOpacity(0.08),
                onPressed: onDocumentTap,
              ),
              IconButton(
                tooltip: 'Type instead',
                iconSize: 18,
                icon: const Icon(Icons.edit_outlined),
                color: _textTertiary.withOpacity(0.08),
                onPressed: onToggleWriteMode,
              ),
            ],
          ),
        ),
      ],
    );
  }

  Widget _buildWriteMode() {
    return Column(
      mainAxisSize: MainAxisSize.min,
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(
          'WRITE IT DOWN',
          style: GoogleFonts.ibmPlexMono(color: _muted, fontSize: 11, letterSpacing: 1.4, fontWeight: FontWeight.w600),
        ),
        const SizedBox(height: 6),
        // Real, tested fix: no visible border at all — "even a subtle
        // line read as input-field chrome against an otherwise
        // line-free void."
        TextField(
          controller: controller,
          autofocus: true,
          maxLines: 3,
          minLines: 2,
          style: GoogleFonts.workSans(fontSize: 15.5, color: _paper),
          decoration: const InputDecoration(
            border: InputBorder.none,
            isDense: true,
            contentPadding: EdgeInsets.zero,
          ),
        ),
        const SizedBox(height: 8),
        Row(
          mainAxisAlignment: MainAxisAlignment.end,
          children: [
            TextButton(onPressed: onDiscard, child: Text('DISCARD', style: GoogleFonts.ibmPlexMono(color: _muted, fontSize: 12, letterSpacing: 1))),
            const SizedBox(width: 8),
            TextButton(onPressed: onSend, child: Text('SEND', style: GoogleFonts.ibmPlexMono(color: _officeAccent, fontSize: 12, fontWeight: FontWeight.w700, letterSpacing: 1))),
          ],
        ),
      ],
    );
  }
}

// Not a chat bubble — a ledger line. Each entry is a small-caps mono
// label, a colored accent stripe identifying who wrote it, and the
// message in a plain, highly legible body face.
// Real feature 2026-08-06 — the void stays a void. Replaces the
// permanent ledger entirely: at most one office message is ever
// visible on screen, and even that one dissolves once read, the
// mirror of Peter's own words dissolving via WordField. No chat
// bubbles, no scroll history, no memory of the exchange left showing
// — matching Rule 3's fuller intent, not the partial, additive version
// this started as.
//
// One real, non-negotiable safety rule this widget must never violate:
// a message carrying an unresolved guard()'d pending item (a real
// payment, invoice, quotation, or fact awaiting confirmation) NEVER
// auto-dissolves while any item on it is still PendingStatus.pending.
// It holds open until Peter actually confirms or rejects every item.
// The void can wait. A live money decision cannot be timed out from
// under him. Enforced by simply never arming the dissolve timer while
// that's true, re-checked on every rebuild — not by touching the
// confirm/reject rendering itself, which stays exactly _MessageLine's
// existing, already-proven UI, completely untouched.
class _ActiveResponse extends StatefulWidget {
  final ChatMessage? message;
  final void Function(int itemId, {int? personId}) onConfirm;
  final void Function(int itemId) onReject;
  final Future<Map<String, dynamic>?> Function(int itemId, String field, {String? value, int? personId}) onEditField;
  final VoidCallback onDismissed;
  const _ActiveResponse({
    required this.message,
    required this.onConfirm,
    required this.onReject,
    required this.onEditField,
    required this.onDismissed,
  });

  @override
  State<_ActiveResponse> createState() => _ActiveResponseState();
}

class _ActiveResponseState extends State<_ActiveResponse> with SingleTickerProviderStateMixin {
  late final AnimationController _controller;
  Timer? _dissolveTimer;
  String? _shownId;

  // Real feature 2026-08-06 — "structure from chaos," the mirror of
  // Peter's own words dissolving into scatter on the input side.
  // Deliberately NOT literal per-glyph particle tracing — that needs
  // real glyph outline sampling, a genuinely bigger, separate build.
  // This is a small, fixed number of scattered light points
  // converging loosely into the response's own real layout area
  // (fractional target coordinates resolved against the actual
  // CustomPaint canvas size at paint time, which matches _MessageLine's
  // real bounds since Stack sizes to its largest child) — an
  // atmospheric convergence, not a precise trace, on purpose: Pierre
  // asked for subtle, and a precise letter-trace would read as the
  // showier, more theatrical version of this idea, not the quieter
  // one. Reusing the exact same seeded-offset-as-pure-function pattern
  // already proven in word_field.dart, for the same reason — safe to
  // reason about frame to frame, no hidden mutable state.
  static const int _particleCount = 22;
  List<_ParticleSeed> _particles = const [];

  @override
  void initState() {
    super.initState();
    _controller = AnimationController(vsync: this, duration: const Duration(milliseconds: 650));
    _maybeStart();
  }

  @override
  void didUpdateWidget(covariant _ActiveResponse oldWidget) {
    super.didUpdateWidget(oldWidget);
    _maybeStart();
  }

  void _maybeStart() {
    final msg = widget.message;
    if (msg == null) return;
    if (msg.id != _shownId) {
      // A genuinely new message — reset and play the crystallize-in
      // from the start. A confirm/reject tap on the SAME message
      // must never replay this; only a real new arrival does.
      _shownId = msg.id;
      _particles = _seedParticles(msg.id);
      _dissolveTimer?.cancel();
      _dissolveTimer = null;
      if (reducedMotionNow()) {
        _controller.value = 1.0;   // reduced motion: the reply is simply there, no gathering light
      } else {
        _controller
          ..reset()
          ..forward();
      }
    }
    _maybeArmDissolve();
  }

  List<_ParticleSeed> _seedParticles(String seed) {
    final rand = math.Random(seed.hashCode);
    return List.generate(_particleCount, (i) {
      final angle = rand.nextDouble() * 2 * math.pi;
      final radius = 80.0 + rand.nextDouble() * 130.0;
      return _ParticleSeed(
        startOffset: Offset(math.cos(angle) * radius, math.sin(angle) * radius),
        targetDx: 0.08 + rand.nextDouble() * 0.84,
        targetDy: 0.12 + rand.nextDouble() * 0.76,
      );
    });
  }

  bool get _hasUnresolvedPending =>
      widget.message?.pendingItems.any((p) => p.status == PendingStatus.pending) ?? false;

  void _maybeArmDissolve() {
    final msg = widget.message;
    if (msg == null) return;
    if (_hasUnresolvedPending) {
      _dissolveTimer?.cancel();
      _dissolveTimer = null;
      return;
    }
    if (_dissolveTimer != null) return;
    // Generous, deliberate reading time for a real answer, not a
    // single word — roughly 25 characters/second skim speed, floored
    // and capped. If it just resolved a pending item, Peter already
    // read it once while deciding, so a short acknowledgement hold is
    // enough rather than a full re-read window.
    final justResolved = msg.pendingItems.isNotEmpty;
    final holdMs = justResolved ? 2600 : (2500 + msg.text.length * 40).clamp(3000, 14000);
    _dissolveTimer = Timer(Duration(milliseconds: holdMs), () async {
      // Reusing the same controller in reverse means the light
      // scatters back outward as the response leaves — order
      // returning to chaos on the way out, the same real system
      // playing backward, not a second effect built to match.
      if (!reducedMotionNow()) await _controller.reverse();
      if (mounted) widget.onDismissed();
    });
  }

  @override
  void dispose() {
    _dissolveTimer?.cancel();
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final msg = widget.message;
    if (msg == null) return const SizedBox.shrink();
    final hasPending = msg.pendingItems.isNotEmpty;

    // Real feedback, 2026-08-07: "it still looks like a chat bubble" —
    // not because of any literal box or fill, there never was one, but
    // because a sender label plus a colored accent bar plus a
    // top-pinned paragraph is chat-app grammar on its own. The orb is
    // visibly who's speaking; a plain response no longer needs a
    // header announcing that. The pending-item stamp keeps its own
    // label and _MessageLine rendering completely unchanged underneath
    // — it's a fundamentally different, already-distinct confirm/
    // reject UI, not what this feedback was about, and not worth the
    // risk of touching. Both cases now share the same bottom-center
    // anchor, above the orb, rather than pinned top-left like a
    // notification that arrived.
    //
    // Real, second, more complete fix, per direct instruction after a
    // real screen recording showed the actual scope of the bug: this
    // whole region — the pending message, any editable fields,
    // Confirm/Reject, all of it — was getting squeezed and hidden
    // whenever ANY keyboard opened anywhere on screen, not just while
    // editing a specific field. The narrower fix inside
    // _EditableChangesList only protected its own small TextField;
    // this protects the entire region it sits inside, at the root,
    // regardless of why the keyboard is open.
    return Padding(
      padding: EdgeInsets.only(bottom: MediaQuery.of(context).viewInsets.bottom),
      child: Align(
        alignment: Alignment.bottomCenter,
        child: Padding(
          padding: EdgeInsets.symmetric(horizontal: hasPending ? 16 : 32, vertical: 8),
          child: Stack(
            clipBehavior: Clip.none,
            alignment: Alignment.center,
            children: [
              // The real content — deliberately delayed relative to the
            // particles (Interval starts at 0.35, not 0.0) so the
            // light visibly gathers first, then resolves into
            // readable words, rather than both cross-fading in at the
            // same flat rate.
            FadeTransition(
              opacity: CurvedAnimation(
                parent: _controller,
                curve: const Interval(0.35, 1.0, curve: Curves.easeOut),
              ),
              // Found by the third phone test 2026-10-04: a long reply (the list of open orders) was cut off after a couple of lines, because it sat in a
              // fixed space with nothing to scroll it. It now takes at most the height it is given and SCROLLS inside it, so any long answer (open
              // orders, statements, unit conversions) can be read in full. A short reply is unchanged: the scroll view is only as tall as its content.
              child: LayoutBuilder(
                builder: (context, constraints) {
                  final limit = constraints.maxHeight.isFinite ? constraints.maxHeight : MediaQuery.of(context).size.height * 0.24;
                  return ConstrainedBox(
                    constraints: BoxConstraints(maxHeight: limit),
                    child: SingleChildScrollView(
                      child: hasPending
                  ? _MessageLine(message: msg, onConfirm: widget.onConfirm, onReject: widget.onReject, onEditField: widget.onEditField)
                  : msg.refusals.isNotEmpty
                      ? _RefusalReply(message: msg)
                      : A11yLive(child: Text(
                      msg.text,
                      textAlign: TextAlign.center,
                      style: GoogleFonts.workSans(
                        fontSize: 16.5,
                        color: _paper,
                        height: 1.45,
                        shadows: [
                          Shadow(color: _pulse.withOpacity(0.55), blurRadius: 26),
                          Shadow(color: _pulse.withOpacity(0.22), blurRadius: 54),
                        ],
                      ),
                    )),
                    ),
                  );
                },
              ),
            ),
            // The converging light — ignores touch, purely atmospheric,
            // fully faded and inert well before the hold phase begins.
            IgnorePointer(
              child: AnimatedBuilder(
                animation: _controller,
                builder: (context, _) => CustomPaint(
                  size: Size.infinite,
                  painter: _ConvergingLightPainter(progress: _controller.value, particles: _particles),
                ),
              ),
            ),
          ],
        ),
      ),
      ),
    );
  }
}

// Pure seed data, resolved against real canvas size only at paint
// time — the same discipline as WordParticle in word_field.dart.
class _ParticleSeed {
  final Offset startOffset; // absolute px, relative to canvas center — independent of size
  final double targetDx; // 0..1 fraction of the real canvas width at paint time
  final double targetDy; // 0..1 fraction of the real canvas height at paint time
  const _ParticleSeed({required this.startOffset, required this.targetDx, required this.targetDy});
}

class _ConvergingLightPainter extends CustomPainter {
  final double progress; // 0..1, straight from _controller — reversible for free
  final List<_ParticleSeed> particles;
  _ConvergingLightPainter({required this.progress, required this.particles});

  @override
  void paint(Canvas canvas, Size size) {
    final eased = Curves.easeOutCubic.transform(progress.clamp(0.0, 1.0));
    final opacity = (1.0 - eased).clamp(0.0, 1.0);
    if (opacity <= 0.0) return;

    final center = size.center(Offset.zero);
    for (final p in particles) {
      final target = Offset(size.width * p.targetDx, size.height * p.targetDy);
      final start = center + p.startOffset;
      final pos = Offset.lerp(start, target, eased)!;
      final glowOpacity = (opacity * 0.85).clamp(0.0, 1.0);
      final glowPaint = Paint()
        ..shader = RadialGradient(
          colors: [_paper.withOpacity(glowOpacity), _paper.withOpacity(0.0)],
        ).createShader(Rect.fromCircle(center: pos, radius: 4.0));
      canvas.drawCircle(pos, 2.2, glowPaint);
    }
  }

  @override
  bool shouldRepaint(covariant _ConvergingLightPainter old) => old.progress != progress;
}

// Found by the third phone test 2026-10-04: on a "sounds like someone already on file" question, Confirm meant "yes, the same one" and Reject
// meant "no, a different one: carry on with a new person", and neither word said so. Rejecting felt like cancelling, when it carries on.
String _confirmLabel(String? type) => (type == 'ambiguous_person' || type == 'identity_collision') ? 'Same person' : 'Confirm';
String _rejectLabel(String? type) => (type == 'ambiguous_person' || type == 'identity_collision') ? 'Different' : 'Reject';

class _MessageLine extends StatelessWidget {
  final ChatMessage message;
  final void Function(int itemId, {int? personId}) onConfirm;
  final void Function(int itemId) onReject;
  final Future<Map<String, dynamic>?> Function(int itemId, String field, {String? value, int? personId}) onEditField;

  const _MessageLine({required this.message, required this.onConfirm, required this.onReject, required this.onEditField});

  // Real cleanup, 2026-08-07: this used to dispatch across a plain
  // labeled line, a status placeholder, and the stamp — back when
  // _MessageLine rendered every row of a permanent ledger. It's now
  // called from exactly one place (_ActiveResponse), and only when
  // the message already has pending items, confirmed by tracing every
  // call site rather than assumed. _buildStatus() and the old
  // PETER/OFFICE-labeled _buildLine() were unreachable as a result —
  // status never showed here (the ember carries that signal instead),
  // and plain text now renders directly in _ActiveResponse without a
  // sender label at all. Removed rather than left as dead paths no
  // future session could tell were safe to call. _MessageLine is now
  // honestly just the stamp — the one thing this widget still does
  // that nothing else builds.
  @override
  Widget build(BuildContext context) => _buildStamp();

  // Real redesign, per direct instruction: the bordered, rotated
  // "stamp" still read as a conventional software alert regardless of
  // the ink-stamp motif intended — a box is still a box. Retired
  // entirely. The Orb's own ignition reaction (see
  // _extractPendingItems above) already signals "something needs
  // you" the moment this message arrives; this no longer needs its
  // own loud label to repeat that. A small state word only appears
  // once something's actually been resolved — a real outcome worth a
  // brief, quiet confirmation, unlike the pending state itself, which
  // needs none.
  Widget _buildStamp() {
    final allResolved = message.pendingItems.every((i) => i.status != PendingStatus.pending);
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 12, horizontal: 8),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.center,
        mainAxisSize: MainAxisSize.min,
        children: [
          if (allResolved)
            Padding(
              padding: const EdgeInsets.only(bottom: 6),
              child: Text(
                _stampLabelFor(message.pendingItems),
                style: GoogleFonts.ibmPlexMono(
                  fontSize: 10,
                  fontWeight: FontWeight.w600,
                  letterSpacing: 1.4,
                  color: _stampColorFor(message.pendingItems).withOpacity(0.7),
                ),
              ),
            ),
          Text(
            message.text,
            textAlign: TextAlign.center,
            style: GoogleFonts.workSans(fontSize: 15, color: _paper, height: 1.35),
          ),
          const SizedBox(height: 12),
          // Real, new insertion, per direct instruction: "tap and
          // edit," shown only for a still-pending item that actually
          // has real changes to show — an already-resolved item just
          // gets its plain outcome from _buildActionRow below, nothing
          // to edit anymore.
          for (final item in message.pendingItems) ...[
            // With more than one thing waiting, say which is which above each Confirm and Reject.
            if (message.pendingItems.length > 1 && item.type != null && item.status == PendingStatus.pending)
              Padding(
                padding: const EdgeInsets.only(bottom: 2),
                child: Text(_itemCaption(item),
                    style: GoogleFonts.ibmPlexMono(fontSize: 10.5, color: _muted, fontWeight: FontWeight.w600)),
              ),
            if (item.status == PendingStatus.pending && item.changes.isNotEmpty)
              Padding(
                padding: const EdgeInsets.only(bottom: 8),
                child: _EditableChangesList(item: item, onEditField: onEditField),
              ),
            _buildActionRow(item),
          ],
        ],
      ),
    );
  }

  // A short, plain name for a waiting action, shown only when a message has more than one.
  String _itemCaption(PendingItem item) {
    switch (item.type) {
      case 'job_scope_amendment':
        return 'Job change';
      case 'invoice':
        return 'Invoice';
      case 'quotation':
        return 'Quotation';
      case 'payment':
        return 'Payment';
      case 'expense':
        return 'Expense';
      case 'supplier_payment':
        return 'Supplier payment';
      case 'supplier_invoice':
        return 'Supplier invoice';
      case 'goods_received':
        return 'Delivery';
      case 'cancel_order':
        return 'Cancel order';
      case 'customer_fact':
      case 'character_fact':
        return 'Note to keep';
      default:
        return item.type == null ? 'Also waiting' : item.type!.replaceAll('_', ' ');
    }
  }

  Color _stampColorFor(List<PendingItem> items) {
    if (items.every((i) => i.status == PendingStatus.confirmed)) return _confirmedGreen;
    if (items.every((i) => i.status != PendingStatus.pending)) return _muted;
    return _stampRed;
  }

  String _stampLabelFor(List<PendingItem> items) {
    if (items.every((i) => i.status == PendingStatus.confirmed)) return 'CONFIRMED';
    if (items.every((i) => i.status != PendingStatus.pending)) return 'RESOLVED';
    return 'PENDING CONFIRMATION';
  }

  Widget _buildActionRow(PendingItem item) {
    if (item.status == PendingStatus.confirmed) {
      return Padding(
        padding: const EdgeInsets.only(top: 4),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.center,
          mainAxisSize: MainAxisSize.min,
          children: [
            Text('Confirmed',
                style: GoogleFonts.ibmPlexMono(fontSize: 11, color: _confirmedGreen, fontWeight: FontWeight.w600)),
            if (item.pdfUrl != null)
              Padding(
                padding: const EdgeInsets.only(top: 6),
                child: InkWell(
                  onTap: () => launchUrl(Uri.parse(item.pdfUrl!), webOnlyWindowName: '_blank'),
                  child: Text(
                    'View document',
                    style: GoogleFonts.ibmPlexMono(
                      fontSize: 11,
                      fontWeight: FontWeight.w600,
                      color: _officeAccent,
                      decoration: TextDecoration.underline,
                    ),
                  ),
                ),
              ),
          ],
        ),
      );
    }
    if (item.status == PendingStatus.rejected) {
      return Padding(
        padding: const EdgeInsets.only(top: 4),
        child: Text('Rejected',
            style: GoogleFonts.ibmPlexMono(fontSize: 11, color: _muted, fontWeight: FontWeight.w600)),
      );
    }
    if (item.busy) {
      return const Padding(
        padding: EdgeInsets.only(top: 2),
        child: SizedBox(height: 18, width: 18, child: CircularProgressIndicator(strokeWidth: 2, color: _stampRed)),
      );
    }
    // Real picker, per direct instruction: "the picker is a main
    // concern for me here." A genuinely multi-candidate hold gets one
    // option per real candidate, plus a "None of these" option that
    // rejects (creates a genuinely new person, the same real path
    // REJECT has always taken) — the same real CONFIRM mechanism as
    // the plain case below, just with the actual chosen personId sent
    // this time. This is exactly what caused the real Bon Hotel
    // Waterfront fragmentation earlier tonight — this is the fix for
    // that root cause, not just a UI nicety. Always gated by
    // _requiresHold below — a multi-candidate hold is always a real
    // identity question, never job_scope_amendment.
    if (item.candidates.length > 1) {
      return Padding(
        padding: const EdgeInsets.only(top: 2),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.center,
          mainAxisSize: MainAxisSize.min,
          children: [
            for (final candidate in item.candidates)
              _gatedAction(item, candidate.name, _confirmedGreen, () => onConfirm(item.id, personId: candidate.id)),
            _gatedAction(item, 'None of these', _muted, () => onReject(item.id)),
          ],
        ),
      );
    }
    return Padding(
      padding: const EdgeInsets.only(top: 2),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          _gatedAction(item, _confirmLabel(item.type), _confirmedGreen, () => onConfirm(item.id)),
          const SizedBox(width: 28),
          _gatedAction(item, _rejectLabel(item.type), _muted, () => onReject(item.id)),
        ],
      ),
    );
  }

  // Real, deliberate default-deny list, per direct instruction after
  // finding 12 real pending action types across 20 real call sites in
  // one pass tonight — only three of which had ever actually been
  // read and understood. Hold is the floor for everything; a type
  // only drops to a quick tap once it's been individually reviewed
  // and confirmed low-stakes. job_scope_amendment is the only type
  // that's actually happened for tonight — a schedule/installer tweak
  // on a job that's already real. Every financial document type
  // (payment, invoice, quotation, expense, and the rest) and every
  // identity type (ambiguous_person, identity_collision) stays on
  // hold by default, not because each has been individually reviewed
  // as dangerous, but because none of them have been reviewed as
  // safe yet — the safer failure mode when time runs out.
  bool _requiresHold(PendingItem item) => item.type != 'job_scope_amendment';

  Widget _gatedAction(PendingItem item, String label, Color color, VoidCallback onConfirmed) {
    return _requiresHold(item)
        ? _HoldAction(label: label, color: color, onConfirmed: onConfirmed)
        : _quietAction(label, color, onConfirmed);
  }

  // Real replacement for the old bordered _actionButton — per direct
  // instruction, no box, no rectangle, no background. Just quiet,
  // colored text with generous tap padding, matching how the message
  // text itself now reads — words in the world, not chrome sitting on
  // top of it. Used only for the one type actually reviewed and
  // confirmed low-stakes — see _requiresHold above.
  Widget _quietAction(String label, Color color, VoidCallback onTap) {
    return InkWell(
      onTap: onTap,
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 6),
        child: Text(
          label,
          style: GoogleFonts.ibmPlexMono(fontSize: 13, fontWeight: FontWeight.w600, letterSpacing: 0.5, color: color),
        ),
      ),
    );
  }
}

// Real, new widget, per direct instruction: the deliberate gesture for
// anything genuinely consequential — a press that can't happen by
// accident the way a tap can. A quiet underline fills in under the
// label as it's held; releasing early cancels with no action taken at
// all; completing the hold fires the real action. No new package, no
// box, no spinner — just the same quiet text the rest of this
// redesign already uses, with the commitment made visible as it
// happens rather than assumed from a single touch.
class _HoldAction extends StatefulWidget {
  final String label;
  final Color color;
  final VoidCallback onConfirmed;
  const _HoldAction({required this.label, required this.color, required this.onConfirmed});

  @override
  State<_HoldAction> createState() => _HoldActionState();
}

class _HoldActionState extends State<_HoldAction> with SingleTickerProviderStateMixin {
  late final AnimationController _controller;

  @override
  void initState() {
    super.initState();
    _controller = AnimationController(vsync: this, duration: const Duration(milliseconds: 650));
    _controller.addStatusListener((status) {
      if (status == AnimationStatus.completed) {
        widget.onConfirmed();
        _controller.reset();
      }
    });
  }

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return GestureDetector(
      onLongPressStart: (_) => _controller.forward(),
      onLongPressEnd: (_) => _controller.reverse(),
      onLongPressCancel: () => _controller.reverse(),
      child: AnimatedBuilder(
        animation: _controller,
        builder: (context, child) {
          return Padding(
            padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 6),
            child: Stack(
              clipBehavior: Clip.none,
              alignment: Alignment.center,
              children: [
                Text(
                  widget.label,
                  style: GoogleFonts.ibmPlexMono(
                    fontSize: 13,
                    fontWeight: FontWeight.w600,
                    letterSpacing: 0.5,
                    color: Color.lerp(widget.color.withOpacity(0.55), widget.color, _controller.value),
                  ),
                ),
                if (_controller.value > 0)
                  Positioned(
                    bottom: -3,
                    child: Container(height: 2, width: 90 * _controller.value, color: widget.color),
                  ),
              ],
            ),
          );
        },
      ),
    );
  }
}

// Real, new widget, per direct instruction: "tap and edit," not "send
// a new message." Renders each real changed field as plain text with
// a soft, dotted underline — tappable, but still reading as words in
// the world rather than a form. A date opens the real native picker;
// anything else opens a small inline text field in place. Calls the
// real, confirm-loop-safe edit endpoint directly; a corrected name
// that comes back ambiguous is shown as a small, bounded set of
// choices right here, resolved by one more tap — never a new pending
// action, never a second confirmation stacked on this one.
class _EditableChangesList extends StatefulWidget {
  final PendingItem item;
  final Future<Map<String, dynamic>?> Function(int itemId, String field, {String? value, int? personId}) onEditField;
  const _EditableChangesList({required this.item, required this.onEditField});

  @override
  State<_EditableChangesList> createState() => _EditableChangesListState();
}

class _EditableChangesListState extends State<_EditableChangesList> {
  late List<PendingChange> _changes;
  String? _editingField;
  final _editController = TextEditingController();
  String? _ambiguousField;
  List<PendingCandidate>? _ambiguousCandidates;
  bool _busy = false;

  @override
  void initState() {
    super.initState();
    _changes = List.of(widget.item.changes);
  }

  @override
  void dispose() {
    _editController.dispose();
    super.dispose();
  }

  void _applyResult(Map<String, dynamic> result) {
    final rawChanges = result['changes'];
    if (rawChanges is! List) return;
    final updated = rawChanges
        .whereType<Map>()
        .map((c) => PendingChange(field: c['field'] as String, label: c['label'] as String, displayValue: c['displayValue'] as String))
        .toList();
    setState(() {
      for (final u in updated) {
        final idx = _changes.indexWhere((c) => c.field == u.field);
        if (idx != -1) {
          _changes[idx] = u;
        } else {
          _changes.add(u);
        }
      }
    });
  }

  Future<void> _submit(String field, {String? value, int? personId}) async {
    setState(() => _busy = true);
    final result = await widget.onEditField(widget.item.id, field, value: value, personId: personId);
    if (!mounted) return;
    setState(() {
      _busy = false;
      _editingField = null;
      _ambiguousField = null;
      _ambiguousCandidates = null;
    });
    if (result == null) return;
    if (result['status'] == 'ambiguous') {
      final rawCandidates = result['candidates'];
      setState(() {
        _ambiguousField = field;
        _ambiguousCandidates = rawCandidates is List
            ? rawCandidates.whereType<Map>().map((c) => PendingCandidate(id: c['id'] as int, name: c['name'] as String)).toList()
            : const [];
      });
      return;
    }
    if (result['status'] == 'edited') {
      _applyResult(result);
    }
  }

  Future<void> _pickDate(PendingChange change) async {
    final now = DateTime.now();
    final picked = await showDatePicker(context: context, initialDate: now, firstDate: now, lastDate: now.add(const Duration(days: 365)));
    if (picked == null) return;
    final formatted = '${picked.year}-${picked.month.toString().padLeft(2, '0')}-${picked.day.toString().padLeft(2, '0')}';
    await _submit(change.field, value: formatted);
  }

  Widget _dottedValue(PendingChange change) {
    return InkWell(
      onTap: _busy
          ? null
          : () {
              if (change.field == 'scheduled_date_raw') {
                _pickDate(change);
              } else {
                setState(() {
                  _editingField = change.field;
                  _editController.text = change.displayValue;
                });
              }
            },
      child: Padding(
        padding: const EdgeInsets.symmetric(vertical: 3),
        child: Text.rich(
          TextSpan(
            children: [
              TextSpan(text: '${change.label}: ', style: GoogleFonts.workSans(fontSize: 14, color: _muted)),
              TextSpan(
                text: change.displayValue,
                style: GoogleFonts.workSans(
                  fontSize: 14,
                  color: _paper,
                  decoration: TextDecoration.underline,
                  decorationColor: _muted,
                  decorationStyle: TextDecorationStyle.dotted,
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    if (_ambiguousCandidates != null) {
      return Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          for (final c in _ambiguousCandidates!)
            InkWell(
              onTap: _busy ? null : () => _submit(_ambiguousField!, personId: c.id),
              child: Padding(
                padding: const EdgeInsets.symmetric(vertical: 4),
                child: Text(c.name, style: GoogleFonts.ibmPlexMono(fontSize: 13, color: _confirmedGreen)),
              ),
            ),
        ],
      );
    }

    return Column(
      mainAxisSize: MainAxisSize.min,
      children: [
        for (final change in _changes)
          _editingField == change.field
              ? Padding(
                  // Real, direct fix for a real, confirmed bug: the
                  // whole pending-response area is bottom-anchored
                  // inside a shrinking region with no scroll handling
                  // at all — when the keyboard opens, the message and
                  // the field being edited were likely overflowing
                  // out of view rather than staying visible. Rather
                  // than risk the broader, already-tested layout,
                  // this pushes just the active edit field up by
                  // exactly the keyboard's real height, every frame
                  // it changes, so it's always sitting clear of it.
                  padding: EdgeInsets.only(top: 3, bottom: MediaQuery.of(context).viewInsets.bottom + 3),
                  child: Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      SizedBox(
                        width: 140,
                        child: TextField(
                          controller: _editController,
                          autofocus: true,
                          style: GoogleFonts.workSans(fontSize: 14, color: _paper),
                          decoration: const InputDecoration(isDense: true, border: UnderlineInputBorder()),
                          onSubmitted: (v) => _submit(change.field, value: v),
                        ),
                      ),
                      IconButton(
                        tooltip: 'Save',
                        icon: const Icon(Icons.check, size: 16, color: _confirmedGreen),
                        onPressed: () => _submit(change.field, value: _editController.text),
                      ),
                    ],
                  ),
                )
              : _dottedValue(change),
      ],
    );
  }
}


class _ActivityRoomContent extends StatefulWidget {
  final Map<String, String> authHeaders;
  final bool isOwner;
  const _ActivityRoomContent({required this.authHeaders, required this.isOwner});

  @override
  State<_ActivityRoomContent> createState() => _ActivityRoomContentState();
}

class _ActivityRoomContentState extends State<_ActivityRoomContent> {
  String _scope = 'me'; // 'all' is the owner's view of everyone; the server refuses it for anyone else
  List<HistoryTurn> _turns = [];
  int? _next;
  bool _loading = true;
  bool _loadingMore = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    _fetch();
  }

  Future<void> _fetch({bool more = false}) async {
    final scopeAtStart = _scope;
    if (more) {
      if (_next == null || _loadingMore) return;
      setState(() => _loadingMore = true);
    } else {
      setState(() {
        _loading = true;
        _error = null;
      });
    }
    try {
      final before = more ? '&before=$_next' : '';
      final response = await http.get(Uri.parse('$officeApiBase/history?who=$scopeAtStart&limit=20$before'), headers: widget.authHeaders);
      if (!mounted || _scope != scopeAtStart) return;
      if (response.statusCode == 200) {
        final page = parseHistory(jsonDecode(response.body));
        setState(() {
          _loading = false;
          _loadingMore = false;
          if (page == null) {
            _error = 'This record is in a format this version of the app cannot read yet.';
          } else {
            _error = null;
            _turns = more ? [..._turns, ...page.turns] : page.turns;
            _next = page.next;
          }
        });
      } else {
        setState(() {
          _loading = false;
          _loadingMore = false;
          _error = response.statusCode == 403 ? 'Only the owner can see everyone\'s activity.' : 'Could not load the activity record right now.';
        });
      }
    } catch (_) {
      if (!mounted || _scope != scopeAtStart) return;
      setState(() {
        _loading = false;
        _loadingMore = false;
        _error = 'Could not load the activity record right now.';
      });
    }
  }

  void _setScope(String scope) {
    if (_scope == scope) return;
    setState(() {
      _scope = scope;
      _turns = [];
      _next = null;
    });
    _fetch();
  }

  Widget _line(String tag, String text, Color color) {
    return Padding(
      padding: const EdgeInsets.only(top: 8),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(tag, style: GoogleFonts.ibmPlexMono(color: _textTertiary, fontSize: 9.5, letterSpacing: 1)),
          const SizedBox(height: 2),
          Text(text, style: GoogleFonts.workSans(color: color, fontSize: 14, height: 1.35)),
        ],
      ),
    );
  }

  Widget _turnCard(HistoryTurn t) {
    final when = parseTurnTime(t.at);
    final heading = [
      if (when != null) formatShort(when.toLocal()),
      if (t.source != null) t.source!,
      if (_scope == 'all' && t.actor != null) t.actor!,
    ].join('  \u00b7  ');
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 14),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          if (heading.isNotEmpty) Text(heading.toUpperCase(), style: GoogleFonts.ibmPlexMono(color: _textTertiary, fontSize: 10.5, letterSpacing: 1)),
          _line('HEARD', t.heard ?? '(the recording is no longer on file)', _paper),
          if (t.viewing != null) _line('ON SCREEN (WHAT THE APP SAID)', t.viewing!, _muted),
          if (t.replied != null && t.replied!.isNotEmpty) _line('THE OFFICE SAID', t.replied!, _muted),
          for (final p in t.proposed) _line('HELD', '${p.type ?? 'action'}  \u00b7  ${p.status ?? 'unknown'}', _muted),
          for (final d in t.decisions) _line('DECISION', decisionLine(d), _muted),
          if (t.recordsWritten.isNotEmpty) _line('CREATED', recordsLine(t.recordsWritten), _muted),
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    return Container(
      width: double.infinity,
      height: double.infinity,
      color: _void,
      child: SafeArea(
        child: Padding(
          padding: const EdgeInsets.all(20),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  Text('ACTIVITY', style: GoogleFonts.ibmPlexMono(color: _paper, fontSize: 14, fontWeight: FontWeight.w700, letterSpacing: 1.6)),
                  IconButton(
                    tooltip: 'Close',
                    icon: const Icon(Icons.close, size: 18),
                    color: _muted,
                    onPressed: () => Navigator.of(context).pop(),
                  ),
                ],
              ),
              if (widget.isOwner) ...[
                const SizedBox(height: 10),
                Row(
                  children: [
                    _FilterChip(label: 'MINE', selected: _scope == 'me', onTap: () => _setScope('me')),
                    const SizedBox(width: 8),
                    _FilterChip(label: 'EVERYONE', selected: _scope == 'all', onTap: () => _setScope('all')),
                  ],
                ),
              ],
              const SizedBox(height: 8),
              if (_loading)
                const Padding(padding: EdgeInsets.only(top: 24), child: Center(child: CircularProgressIndicator(strokeWidth: 2)))
              else if (_error != null)
                Padding(padding: const EdgeInsets.only(top: 24), child: Text(_error!, style: GoogleFonts.workSans(color: _muted, fontStyle: FontStyle.italic)))
              else if (_turns.isEmpty)
                Padding(
                  padding: const EdgeInsets.only(top: 24),
                  child: Text(
                    _scope == 'all' ? 'Nothing has been recorded yet.' : 'Nothing recorded yet. Each time you talk to The Office, the turn appears here.',
                    style: GoogleFonts.workSans(color: _muted, fontStyle: FontStyle.italic),
                  ),
                )
              else
                Expanded(
                  child: ListView.separated(
                    padding: const EdgeInsets.only(top: 4),
                    itemCount: _turns.length + (_next != null ? 1 : 0),
                    separatorBuilder: (_, __) => Divider(height: 1, color: _textTertiary.withOpacity(0.1)),
                    itemBuilder: (context, index) {
                      if (index >= _turns.length) {
                        return Padding(
                          padding: const EdgeInsets.symmetric(vertical: 14),
                          child: _loadingMore
                              ? const Center(child: SizedBox(height: 16, width: 16, child: CircularProgressIndicator(strokeWidth: 2)))
                              : A11yButton(
                                  label: 'Show older activity',
                                  onTap: () => _fetch(more: true),
                                  child: GestureDetector(
                                    onTap: () => _fetch(more: true),
                                    child: Text('SHOW OLDER', style: GoogleFonts.ibmPlexMono(color: _emberBlue, fontSize: 11, letterSpacing: 1.2)),
                                  ),
                                ),
                        );
                      }
                      return _turnCard(_turns[index]);
                    },
                  ),
                ),
            ],
          ),
        ),
      ),
    );
  }
}


class _AnalysisSheet extends StatefulWidget {
  final Map<String, String> authHeaders;
  final VoidCallback onClose;
  final void Function(WorkspaceContext?) onViewing;
  const _AnalysisSheet({required this.authHeaders, required this.onClose, required this.onViewing});

  @override
  State<_AnalysisSheet> createState() => _AnalysisSheetState();
}

class _AnalysisSheetState extends State<_AnalysisSheet> {
  String _topic = 'expenses';
  String _preset = 'last_month';
  Analysis? _analysis;
  bool _loading = true;
  String? _error;
  int _seq = 0;
  final Set<String> _open = {};
  // Front-end slice 9: the drill-down from a customer on the revenue analysis to THAT customer's outstanding invoices.
  ({int id, String name})? _drill;
  CustomerReceivables? _recv;
  bool _drillLoading = false;
  String? _drillError;
  int _drillSeq = 0;

  @override
  void initState() {
    super.initState();
    _fetch();
  }

  Future<void> _fetch() async {
    final seq = ++_seq;
    final span = presetPeriod(_preset, DateTime.now());
    if (span == null) return;
    widget.onViewing(null); // nothing is on screen until the new analysis has loaded
    setState(() {
      _loading = true;
      _error = null;
      _open.clear();
      _drill = null;
      _recv = null;
      _drillError = null;
      _drillLoading = false;
    });
    try {
      final uri = Uri.parse('$officeApiBase/reports/analysis?topic=$_topic&from=${span.from}&to=${span.to}');
      final response = await http.get(uri, headers: widget.authHeaders);
      if (!mounted || seq != _seq) return;
      if (response.statusCode == 200) {
        final parsed = parseAnalysis(jsonDecode(response.body));
        // What is now on screen, as the server built it (its own period and comparison, not the preset asked for).
        widget.onViewing(parsed == null ? null : WorkspaceContext(room: 'analysis', report: 'profit_and_loss', period: parsed.period, compare: parsed.compare, filters: {'topic': parsed.topic}));
        setState(() {
          _loading = false;
          _analysis = parsed;
          _error = parsed == null ? 'This analysis is in a format this version of the app cannot read yet.' : null;
        });
      } else {
        String? reason;
        try {
          final body = jsonDecode(response.body);
          if (body is Map && body['error'] is String) reason = body['error'] as String;
        } catch (_) {}
        setState(() {
          _loading = false;
          _analysis = null;
          _error = response.statusCode == 403 ? 'Your role cannot see profit figures.' : (reason ?? 'Could not build the analysis right now.');
        });
      }
    } catch (_) {
      if (!mounted || seq != _seq) return;
      setState(() {
        _loading = false;
        _analysis = null;
        _error = 'Could not build the analysis right now.';
      });
    }
  }

  void _choose({String? topic, String? preset}) {
    if ((topic == null || topic == _topic) && (preset == null || preset == _preset)) return;
    setState(() {
      _topic = topic ?? _topic;
      _preset = preset ?? _preset;
    });
    _fetch();
  }

  @override
  void dispose() {
    widget.onViewing(null); // the sheet is closing: nothing is on screen any more
    super.dispose();
  }

  // What the analysis itself shows (used when coming back from a customer's view).
  WorkspaceContext? _analysisViewing() {
    final a = _analysis;
    return a == null ? null : WorkspaceContext(room: 'analysis', report: 'profit_and_loss', period: a.period, compare: a.compare, filters: {'topic': a.topic});
  }

  Future<void> _openCustomer(int id, String name) async {
    final seq = ++_drillSeq;
    widget.onViewing(null); // nothing is on screen until the customer's view has loaded
    setState(() {
      _drill = (id: id, name: name);
      _recv = null;
      _drillError = null;
      _drillLoading = true;
    });
    try {
      final response = await http.get(Uri.parse('$officeApiBase/reports/aged-debtors?customer=$id'), headers: widget.authHeaders);
      if (!mounted || seq != _drillSeq) return;
      if (response.statusCode == 200) {
        final parsed = parseReceivables(jsonDecode(response.body));
        // What is now on screen: the aged debtors view with this customer selected (only if the server answered for this customer).
        widget.onViewing(parsed == null || parsed.customerId != id ? null : WorkspaceContext(room: 'analysis', report: 'aged_debtors', selection: [ContextSelection('customer', id)]));
        setState(() {
          _drillLoading = false;
          _recv = parsed;
          _drillError = parsed == null ? 'This view is in a format this version of the app cannot read yet.' : null;
        });
      } else {
        setState(() {
          _drillLoading = false;
          _recv = null;
          _drillError = response.statusCode == 403 ? 'Only the owner can see who owes what.' : response.statusCode == 404 ? 'That customer was not found.' : 'Could not load their invoices right now.';
        });
      }
    } catch (_) {
      if (!mounted || seq != _drillSeq) return;
      setState(() {
        _drillLoading = false;
        _recv = null;
        _drillError = 'Could not load their invoices right now.';
      });
    }
  }

  void _closeCustomer() {
    _drillSeq++;
    setState(() {
      _drill = null;
      _recv = null;
      _drillError = null;
      _drillLoading = false;
    });
    widget.onViewing(_analysisViewing()); // back to what the analysis shows
  }

  Widget _breadcrumb() {
    return A11yButton(
      label: 'Back to the revenue analysis',
      onTap: _closeCustomer,
      child: GestureDetector(
        behavior: HitTestBehavior.opaque,
        onTap: _closeCustomer,
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            const Icon(Icons.arrow_back, size: 16, color: _muted),
            const SizedBox(width: 6),
            Text('REVENUE', style: GoogleFonts.ibmPlexMono(color: _textTertiary, fontSize: 11, letterSpacing: 1.2)),
            Text('  \u203a  ', style: GoogleFonts.ibmPlexMono(color: _textTertiary, fontSize: 11)),
            Flexible(child: Text(_drill!.name.toUpperCase(), overflow: TextOverflow.ellipsis, style: GoogleFonts.ibmPlexMono(color: _paper, fontSize: 12, fontWeight: FontWeight.w700, letterSpacing: 1))),
          ],
        ),
      ),
    );
  }

  Widget _drillButton(AnalysisContributor c) {
    return A11yButton(
      label: 'Show ${c.label}\'s outstanding invoices',
      onTap: () => _openCustomer(c.customerId!, c.label),
      child: GestureDetector(
        behavior: HitTestBehavior.opaque,
        onTap: () => _openCustomer(c.customerId!, c.label),
        child: Padding(
          padding: const EdgeInsets.only(bottom: 10),
          child: Text('OUTSTANDING INVOICES \u203a', style: GoogleFonts.ibmPlexMono(color: _emberBlue, fontSize: 10.5, letterSpacing: 1)),
        ),
      ),
    );
  }

  Widget _drillBody() {
    if (_drillLoading) return const Center(child: SizedBox(height: 18, width: 18, child: CircularProgressIndicator(strokeWidth: 2)));
    if (_drillError != null) return Padding(padding: const EdgeInsets.all(16), child: Text(_drillError!, style: GoogleFonts.workSans(color: _muted, fontStyle: FontStyle.italic)));
    final r = _recv;
    if (r == null) return const SizedBox.shrink();
    return ListView(padding: const EdgeInsets.fromLTRB(16, 12, 16, 0), children: _receivablesBody(r));
  }

  List<Widget> _receivablesBody(CustomerReceivables r) {
    final line = bucketsLine(r.buckets);
    return [
      Text('AS AT ${r.asAt}', style: GoogleFonts.ibmPlexMono(color: _textTertiary, fontSize: 10.5, letterSpacing: 0.6)),
      const SizedBox(height: 8),
      Text('OUTSTANDING', style: GoogleFonts.ibmPlexMono(color: _textTertiary, fontSize: 10.5, letterSpacing: 1.2)),
      Text(formatRand(r.buckets.total), style: GoogleFonts.workSans(color: _paper, fontSize: 24, fontWeight: FontWeight.w600)),
      if (line.isNotEmpty) Text(line, style: GoogleFonts.workSans(color: _muted, fontSize: 13)),
      const SizedBox(height: 8),
      _tag('CALCULATED'),
      const SizedBox(height: 2),
      Text(r.allocationNote, style: GoogleFonts.workSans(color: _muted, fontSize: 13, height: 1.35)),
      if (r.unapplied > 0) Padding(padding: const EdgeInsets.only(top: 6), child: Text('${formatRand(r.unapplied)} of payments is not applied to any invoice.', style: GoogleFonts.workSans(color: _paper, fontSize: 13, height: 1.35))),
      Padding(padding: const EdgeInsets.only(top: 6), child: Text('Payments received: ${formatRand(r.paymentsTotal)} (${r.paymentsCount}).', style: GoogleFonts.workSans(color: _muted, fontSize: 13))),
      if (!r.reconciles) Padding(padding: const EdgeInsets.only(top: 6), child: Text('These invoices do not add up to the total shown, so treat them as incomplete.', style: GoogleFonts.workSans(color: _stampRed, fontSize: 13, height: 1.35))),
      _heading('OUTSTANDING INVOICES'),
      if (r.invoices.isEmpty)
        Text('Nothing is outstanding for ${r.customerName}.', style: GoogleFonts.workSans(color: _muted, fontStyle: FontStyle.italic))
      else ...[
        Text('${r.outstandingCount} outstanding of ${r.invoiceCount} invoices, oldest first.', style: GoogleFonts.workSans(color: _muted, fontSize: 13)),
        for (final i in r.invoices)
          Padding(
            padding: const EdgeInsets.only(top: 10),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text('${i.date}  \u00b7  ${i.description}', style: GoogleFonts.workSans(color: _paper, fontSize: 14, height: 1.3)),
                Text('Invoice ${formatRand(i.amount)}${i.applied > 0 ? '  \u00b7  applied ${formatRand(i.applied)}' : ''}  \u00b7  outstanding ${formatRand(i.outstanding)}', style: GoogleFonts.workSans(color: _muted, fontSize: 13)),
                Text('${ageText(i.ageDays)}  \u00b7  ${bucketLabel(i.bucket)}', style: GoogleFonts.workSans(color: _muted, fontSize: 12.5)),
              ],
            ),
          ),
        if (r.truncated) Padding(padding: const EdgeInsets.only(top: 10), child: Text('Showing ${r.invoices.length} of ${r.outstandingCount}.', style: GoogleFonts.workSans(color: _muted, fontSize: 13))),
      ],
      if (r.notEstablished.isNotEmpty) _heading('WHAT THIS CANNOT TELL YOU'),
      for (final k in r.notEstablished) Padding(padding: const EdgeInsets.only(bottom: 4), child: Text(notEstablishedLine(k), style: GoogleFonts.workSans(color: _muted, fontSize: 13, height: 1.35))),
      const SizedBox(height: 16),
    ];
  }

  Widget _tag(String text) => Text(text, style: GoogleFonts.ibmPlexMono(color: _textTertiary, fontSize: 9.5, letterSpacing: 1));

  Widget _heading(String text) => Padding(
        padding: const EdgeInsets.only(top: 18, bottom: 6),
        child: Text(text, style: GoogleFonts.ibmPlexMono(color: _textTertiary, fontSize: 10.5, letterSpacing: 1.2)),
      );

  Widget _evidenceBlock(AnalysisEvidence e) {
    final addsUp = e.reconciled ? 'adds up to the report' : 'does NOT add up to the report, so treat it as incomplete';
    return Padding(
      padding: const EdgeInsets.only(top: 6, left: 10),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text('${e.count} records, ${formatRand(e.total)}, $addsUp', style: GoogleFonts.workSans(color: e.reconciled ? _muted : _stampRed, fontSize: 12.5)),
          if (e.truncated) Text('Showing ${e.records.length} of ${e.count}.', style: GoogleFonts.workSans(color: _muted, fontSize: 12.5)),
          for (final r in e.records)
            Padding(
              padding: const EdgeInsets.only(top: 4),
              child: Text('${r.date}  \u00b7  ${formatRand(r.amount)}  \u00b7  ${r.description}', style: GoogleFonts.workSans(color: _paper, fontSize: 13)),
            ),
        ],
      ),
    );
  }

  Widget _contributor(AnalysisContributor c) {
    final hasEvidence = c.evidence != null;
    final isOpen = _open.contains(c.label);
    final share = c.shareOfChange == null ? '' : '  \u00b7  ${c.shareOfChange!.toStringAsFixed(1)}% of the change';
    final row = Padding(
      padding: const EdgeInsets.symmetric(vertical: 8),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Expanded(child: Text(c.label, style: GoogleFonts.workSans(color: _paper, fontSize: 14, fontWeight: FontWeight.w600))),
              if (c.part != 'none') _tag(c.part.toUpperCase()),
              if (hasEvidence) Icon(isOpen ? Icons.expand_less : Icons.expand_more, size: 18, color: _muted),
            ],
          ),
          Text('${changeText(c.change)}$share', style: GoogleFonts.workSans(color: _muted, fontSize: 13)),
          if (isOpen && hasEvidence) _evidenceBlock(c.evidence!),
        ],
      ),
    );
    void toggle() => setState(() => isOpen ? _open.remove(c.label) : _open.add(c.label));
    final Widget main = hasEvidence
        ? A11yButton(
            label: '${c.label}, ${changeText(c.change)}. ${isOpen ? 'Hide' : 'Show'} the records.',
            onTap: toggle,
            child: GestureDetector(behavior: HitTestBehavior.opaque, onTap: toggle, child: row),
          )
        : row;
    if (_analysis?.topic != 'revenue' || c.customerId == null) return main;
    return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [main, _drillButton(c)]);
  }

  List<Widget> _body(Analysis a) {
    return [
      Text('${spanText(a.period)}  vs  ${spanText(a.compare)}', style: GoogleFonts.ibmPlexMono(color: _textTertiary, fontSize: 10.5, letterSpacing: 0.6)),
      const SizedBox(height: 8),
      Text(metricLabel(a.metric).toUpperCase(), style: GoogleFonts.ibmPlexMono(color: _textTertiary, fontSize: 10.5, letterSpacing: 1.2)),
      Text(formatRand(a.current), style: GoogleFonts.workSans(color: _paper, fontSize: 24, fontWeight: FontWeight.w600)),
      Text('${changeText(a.change)} on ${formatRand(a.previous)} before', style: GoogleFonts.workSans(color: _muted, fontSize: 13)),
      if (a.findings.isNotEmpty) _heading('WHAT THE FIGURES SHOW'),
      for (final f in a.findings)
        Padding(
          padding: const EdgeInsets.only(bottom: 8),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [_tag(f.certainty == 'fact' ? 'FACT' : 'CALCULATED'), const SizedBox(height: 2), Text(f.statement, style: GoogleFonts.workSans(color: _paper, fontSize: 14, height: 1.35))],
          ),
        ),
      if (a.contributors.isNotEmpty) _heading('WHERE IT CAME FROM'),
      for (final c in a.contributors) _contributor(c),
      if (a.notEstablished.isNotEmpty) _heading('WHAT THIS CANNOT TELL YOU'),
      for (final k in a.notEstablished)
        Padding(padding: const EdgeInsets.only(bottom: 4), child: Text(notEstablishedLine(k), style: GoogleFonts.workSans(color: _muted, fontSize: 13, height: 1.35))),
      const SizedBox(height: 16),
    ];
  }

  @override
  Widget build(BuildContext context) {
    return Container(
      decoration: BoxDecoration(
        color: _charcoal,
        borderRadius: const BorderRadius.vertical(top: Radius.circular(16)),
        border: Border(top: BorderSide(color: _textTertiary.withOpacity(0.2))),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          GestureDetector(
            behavior: HitTestBehavior.opaque,
            onVerticalDragEnd: (d) {
              if ((d.primaryVelocity ?? 0) > 300) widget.onClose();
            },
            child: Padding(
              padding: const EdgeInsets.fromLTRB(16, 8, 4, 0),
              child: Column(
                children: [
                  Container(width: 32, height: 3, decoration: BoxDecoration(color: _textTertiary.withOpacity(0.35), borderRadius: BorderRadius.circular(2))),
                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      Flexible(child: _drill == null ? Text('ANALYSIS', style: GoogleFonts.ibmPlexMono(color: _paper, fontSize: 13, fontWeight: FontWeight.w700, letterSpacing: 1.6)) : _breadcrumb()),
                      IconButton(tooltip: 'Close analysis', icon: const Icon(Icons.close, size: 18), color: _muted, onPressed: widget.onClose),
                    ],
                  ),
                ],
              ),
            ),
          ),
          if (_drill == null)
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: 16),
            child: Wrap(
              spacing: 8,
              runSpacing: 6,
              children: [
                _FilterChip(label: 'EXPENSES', selected: _topic == 'expenses', onTap: () => _choose(topic: 'expenses')),
                _FilterChip(label: 'PROFIT', selected: _topic == 'profit', onTap: () => _choose(topic: 'profit')),
                _FilterChip(label: 'REVENUE', selected: _topic == 'revenue', onTap: () => _choose(topic: 'revenue')),
                _FilterChip(label: 'THIS MONTH', selected: _preset == 'this_month', onTap: () => _choose(preset: 'this_month')),
                _FilterChip(label: 'LAST MONTH', selected: _preset == 'last_month', onTap: () => _choose(preset: 'last_month')),
                _FilterChip(label: 'LAST 90 DAYS', selected: _preset == 'last_90', onTap: () => _choose(preset: 'last_90')),
              ],
            ),
          ),
          Expanded(
            child: _drill != null
                ? _drillBody()
                : _loading
                ? const Center(child: SizedBox(height: 18, width: 18, child: CircularProgressIndicator(strokeWidth: 2)))
                : _error != null
                    ? Padding(padding: const EdgeInsets.all(16), child: Text(_error!, style: GoogleFonts.workSans(color: _muted, fontStyle: FontStyle.italic)))
                    : _analysis == null
                        ? const SizedBox.shrink()
                        : ListView(padding: const EdgeInsets.fromLTRB(16, 12, 16, 0), children: _body(_analysis!)),
          ),
        ],
      ),
    );
  }
}


class _AssistantsRoomContent extends StatefulWidget {
  final Map<String, String> authHeaders;
  const _AssistantsRoomContent({required this.authHeaders});

  @override
  State<_AssistantsRoomContent> createState() => _AssistantsRoomContentState();
}

class _AssistantsRoomContentState extends State<_AssistantsRoomContent> {
  List<McpKey> _keys = [];
  bool _loading = true;
  bool _busy = false;
  String? _error;
  String? _notice;

  @override
  void initState() {
    super.initState();
    _fetch();
  }

  Map<String, String> get _json => {...widget.authHeaders, 'Content-Type': 'application/json'};

  String _reasonFor(http.Response response, String fallback) {
    if (response.statusCode == 403) return 'Only the owner can manage keys.';
    try {
      final body = jsonDecode(response.body);
      if (body is Map && body['error'] is String) return body['error'] as String;
    } catch (_) {}
    return fallback;
  }

  Future<void> _fetch() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final response = await http.get(Uri.parse('$officeApiBase/mcp-keys'), headers: widget.authHeaders);
      if (!mounted) return;
      final keys = response.statusCode == 200 ? parseKeyList(jsonDecode(response.body)) : null;
      setState(() {
        _loading = false;
        if (keys == null) {
          _error = response.statusCode == 200 ? 'This list is in a format this version of the app cannot read yet.' : _reasonFor(response, 'Could not load your keys right now.');
        } else {
          _keys = keys;
        }
      });
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _loading = false;
        _error = 'Could not load your keys right now.';
      });
    }
  }

  Future<void> _create() async {
    final typed = await showDialog<String>(context: context, builder: (_) => const _NameKeyDialog());
    final label = typed == null ? null : tidyLabel(typed);
    if (label == null || !mounted) return;
    setState(() {
      _busy = true;
      _notice = null;
    });
    try {
      final response = await http.post(Uri.parse('$officeApiBase/mcp-keys'), headers: _json, body: jsonEncode({'label': label}));
      if (!mounted) return;
      final issued = response.statusCode == 201 ? parseIssued(jsonDecode(response.body)) : null;
      setState(() => _busy = false);
      if (issued == null) {
        setState(() => _notice = response.statusCode == 201 ? 'The key could not be read. Revoke it below and make another.' : _reasonFor(response, 'Could not make a key right now.'));
      } else {
        await showDialog<void>(context: context, barrierDismissible: false, builder: (_) => _KeyShownDialog(issued: issued));
      }
      if (mounted) await _fetch();
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _busy = false;
        _notice = 'Could not make a key right now.';
      });
    }
  }

  Future<void> _revoke(McpKey k) async {
    final sure = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        backgroundColor: _charcoal,
        title: Text('Revoke "${k.label}"?', style: GoogleFonts.workSans(color: _paper, fontSize: 16, fontWeight: FontWeight.w600)),
        content: Text('Anything using this key stops working at once. This cannot be undone: you would make a new key.', style: GoogleFonts.workSans(color: _muted, fontSize: 14, height: 1.4)),
        actions: [
          TextButton(onPressed: () => Navigator.of(context).pop(false), child: Text('KEEP IT', style: GoogleFonts.ibmPlexMono(color: _muted, fontSize: 12, letterSpacing: 1))),
          TextButton(onPressed: () => Navigator.of(context).pop(true), child: Text('REVOKE', style: GoogleFonts.ibmPlexMono(color: _stampRed, fontSize: 12, letterSpacing: 1))),
        ],
      ),
    );
    if (sure != true || !mounted) return;
    setState(() {
      _busy = true;
      _notice = null;
    });
    try {
      final response = await http.post(Uri.parse('$officeApiBase/mcp-keys/revoke'), headers: _json, body: jsonEncode({'id': k.id}));
      if (!mounted) return;
      setState(() {
        _busy = false;
        if (response.statusCode != 200) _notice = _reasonFor(response, 'Could not revoke that key right now.');
      });
      await _fetch();
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _busy = false;
        _notice = 'Could not revoke that key right now.';
      });
    }
  }

  void _openCreated() {
    Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => _CreatedByAssistantsPage(authHeaders: widget.authHeaders)));
  }

  Widget _keyRow(McpKey k) {
    final lines = [if (createdLine(k).isNotEmpty) createdLine(k), useLine(k)];
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 12),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(k.label, style: GoogleFonts.workSans(color: k.active ? _paper : _muted, fontSize: 14, fontWeight: FontWeight.w600)),
                const SizedBox(height: 2),
                Text(lines.join('  \u00b7  '), style: GoogleFonts.workSans(color: _muted, fontSize: 12.5, height: 1.35)),
                if (!k.active) Text('REVOKED ${(parseTurnTime(k.revokedAt) != null) ? formatShort(parseTurnTime(k.revokedAt)!.toLocal()) : ''}', style: GoogleFonts.ibmPlexMono(color: _stampRed, fontSize: 10, letterSpacing: 1)),
              ],
            ),
          ),
          if (k.active)
            A11yButton(
              label: 'Revoke ${k.label}',
              onTap: _busy ? null : () => _revoke(k),
              child: GestureDetector(
                behavior: HitTestBehavior.opaque,
                onTap: _busy ? null : () => _revoke(k),
                child: Padding(padding: const EdgeInsets.all(8), child: Text('REVOKE', style: GoogleFonts.ibmPlexMono(color: _stampRed, fontSize: 11, letterSpacing: 1))),
              ),
            ),
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final address = mcpAddress(officeApiBase);
    return Container(
      width: double.infinity,
      height: double.infinity,
      color: _void,
      child: SafeArea(
        child: Padding(
          padding: const EdgeInsets.all(20),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  Text('ASSISTANTS', style: GoogleFonts.ibmPlexMono(color: _paper, fontSize: 14, fontWeight: FontWeight.w700, letterSpacing: 1.6)),
                  IconButton(tooltip: 'Close', icon: const Icon(Icons.close, size: 18), color: _muted, onPressed: () => Navigator.of(context).pop()),
                ],
              ),
              const SizedBox(height: 4),
              Text(
                'Let an AI assistant such as Claude or Cursor read your figures. A key lets it READ your figures. A connection you allow to "Read and create" can also record invoices, quotes, jobs, expenses, tasks and payments, which you can undo under WHAT ASSISTANTS CREATED. It can never delete anything or send anything. Anyone who holds a key can use it until you revoke it, so keep keys private.',
                style: GoogleFonts.workSans(color: _muted, fontSize: 13, height: 1.4),
              ),
              const SizedBox(height: 10),
              Text('ADDRESS TO GIVE THE ASSISTANT', style: GoogleFonts.ibmPlexMono(color: _textTertiary, fontSize: 10, letterSpacing: 1)),
              Row(
                children: [
                  Expanded(child: SelectableText(address, style: GoogleFonts.ibmPlexMono(color: _paper, fontSize: 12))),
                  IconButton(
                    tooltip: 'Copy the address',
                    icon: const Icon(Icons.copy, size: 16),
                    color: _muted,
                    onPressed: () async {
                      await Clipboard.setData(ClipboardData(text: address));
                      if (mounted) setState(() => _notice = 'Address copied.');
                    },
                  ),
                ],
              ),
              const SizedBox(height: 6),
              A11yButton(
                label: 'Make a new key',
                onTap: _busy ? null : _create,
                child: GestureDetector(
                  behavior: HitTestBehavior.opaque,
                  onTap: _busy ? null : _create,
                  child: Container(
                    padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
                    decoration: BoxDecoration(border: Border.all(color: _emberBlue.withOpacity(_busy ? 0.25 : 0.7)), borderRadius: BorderRadius.circular(20)),
                    child: Text(_busy ? 'ONE MOMENT\u2026' : 'MAKE A NEW KEY', style: GoogleFonts.ibmPlexMono(color: _emberBlue, fontSize: 11, letterSpacing: 1.2)),
                  ),
                ),
              ),
              const SizedBox(height: 8),
              A11yButton(
                label: 'See what assistants created',
                onTap: () => _openCreated(),
                child: GestureDetector(
                  behavior: HitTestBehavior.opaque,
                  onTap: () => _openCreated(),
                  child: Container(
                    padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
                    decoration: BoxDecoration(border: Border.all(color: _textTertiary.withOpacity(0.5)), borderRadius: BorderRadius.circular(20)),
                    child: Text('WHAT ASSISTANTS CREATED', style: GoogleFonts.ibmPlexMono(color: _paper, fontSize: 11, letterSpacing: 1.2)),
                  ),
                ),
              ),
              if (_notice != null) Padding(padding: const EdgeInsets.only(top: 8), child: Text(_notice!, style: GoogleFonts.workSans(color: _paper, fontSize: 13))),
              const SizedBox(height: 8),
              if (_loading)
                const Padding(padding: EdgeInsets.only(top: 24), child: Center(child: CircularProgressIndicator(strokeWidth: 2)))
              else if (_error != null)
                Padding(padding: const EdgeInsets.only(top: 16), child: Text(_error!, style: GoogleFonts.workSans(color: _muted, fontStyle: FontStyle.italic)))
              else if (_keys.isEmpty)
                Padding(padding: const EdgeInsets.only(top: 16), child: Text('No keys yet.', style: GoogleFonts.workSans(color: _muted, fontStyle: FontStyle.italic)))
              else
                Expanded(
                  child: ListView.separated(
                    padding: const EdgeInsets.only(top: 4),
                    itemCount: _keys.length,
                    separatorBuilder: (_, __) => Divider(height: 1, color: _textTertiary.withOpacity(0.1)),
                    itemBuilder: (context, index) => _keyRow(_keys[index]),
                  ),
                ),
            ],
          ),
        ),
      ),
    );
  }
}

class _CreatedByAssistantsPage extends StatefulWidget {
  final Map<String, String> authHeaders;
  const _CreatedByAssistantsPage({required this.authHeaders});

  @override
  State<_CreatedByAssistantsPage> createState() => _CreatedByAssistantsPageState();
}

class _CreatedByAssistantsPageState extends State<_CreatedByAssistantsPage> {
  List<McpCreated> _items = [];
  List<McpChange> _changes = [];
  List<McpHeld> _held = [];
  bool _loading = true;
  bool _busy = false;
  String? _error;
  String? _notice;

  @override
  void initState() {
    super.initState();
    _fetch();
  }

  Map<String, String> get _json => {...widget.authHeaders, 'Content-Type': 'application/json'};

  Future<void> _fetch() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final response = await http.get(Uri.parse('$officeApiBase/mcp-created?limit=100'), headers: widget.authHeaders);
      if (!mounted) return;
      final decoded = response.statusCode == 200 ? jsonDecode(response.body) : null;
      final items = decoded == null ? null : parseCreatedList(decoded);
      setState(() {
        _loading = false;
        if (items == null) {
          _error = response.statusCode == 403 ? 'Only the owner can see this.' : 'Could not load this list right now.';
        } else {
          _items = items;
          _changes = parseChangeList(decoded);
          _held = parseHeldList(decoded).where((h) => h.waiting).toList();
        }
      });
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _loading = false;
        _error = 'Could not load this list right now.';
      });
    }
  }

  Future<void> _undo(McpCreated c) async {
    final isInvoice = c.kind == 'invoice';
    final sure = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        backgroundColor: _charcoal,
        title: Text(isInvoice ? 'Void this invoice?' : 'Remove this ${c.kind}?', style: GoogleFonts.workSans(color: _paper, fontSize: 16, fontWeight: FontWeight.w600)),
        content: Text(
          isInvoice
              ? '${createdTitle(c)}\n\nIt keeps its number and is marked VOID, and its amount no longer counts anywhere. If a payment was recorded against it, you will be told to remove the payment first.'
              : '${createdTitle(c)}\n\nIt is removed, and a copy is kept. If something else depends on it, you will be told and nothing changes.',
          style: GoogleFonts.workSans(color: _muted, fontSize: 14, height: 1.4),
        ),
        actions: [
          TextButton(onPressed: () => Navigator.of(context).pop(false), child: Text('KEEP IT', style: GoogleFonts.ibmPlexMono(color: _muted, fontSize: 12, letterSpacing: 1))),
          TextButton(onPressed: () => Navigator.of(context).pop(true), child: Text(isInvoice ? 'VOID IT' : 'REMOVE IT', style: GoogleFonts.ibmPlexMono(color: _stampRed, fontSize: 12, letterSpacing: 1))),
        ],
      ),
    );
    if (sure != true || !mounted) return;
    setState(() {
      _busy = true;
      _notice = null;
    });
    try {
      final response = await http.post(Uri.parse('$officeApiBase/mcp-created/undo'), headers: _json, body: jsonEncode({'id': c.id}));
      if (!mounted) return;
      Object? decoded;
      try {
        decoded = jsonDecode(response.body);
      } catch (_) {
        decoded = null;
      }
      setState(() {
        _busy = false;
        _notice = undoMessage(response.statusCode, decoded);
      });
      await _fetch();
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _busy = false;
        _notice = 'Could not undo that right now.';
      });
    }
  }

  Future<void> _revert(McpChange c) async {
    final sure = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        backgroundColor: _charcoal,
        title: Text('Put this back?', style: GoogleFonts.workSans(color: _paper, fontSize: 16, fontWeight: FontWeight.w600)),
        content: Text('${changeTitle(c)}\n\nThe old value is restored. If it was changed again since, it is left as it is and you are told.', style: GoogleFonts.workSans(color: _muted, fontSize: 14, height: 1.4)),
        actions: [
          TextButton(onPressed: () => Navigator.of(context).pop(false), child: Text('LEAVE IT', style: GoogleFonts.ibmPlexMono(color: _muted, fontSize: 12, letterSpacing: 1))),
          TextButton(onPressed: () => Navigator.of(context).pop(true), child: Text('PUT BACK', style: GoogleFonts.ibmPlexMono(color: _stampRed, fontSize: 12, letterSpacing: 1))),
        ],
      ),
    );
    if (sure != true || !mounted) return;
    setState(() {
      _busy = true;
      _notice = null;
    });
    try {
      final response = await http.post(Uri.parse('$officeApiBase/mcp-created/undo'), headers: _json, body: jsonEncode({'change_id': c.id}));
      if (!mounted) return;
      Object? decoded;
      try {
        decoded = jsonDecode(response.body);
      } catch (_) {
        decoded = null;
      }
      setState(() {
        _busy = false;
        _notice = revertMessage(response.statusCode, decoded);
      });
      await _fetch();
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _busy = false;
        _notice = 'Could not revert that right now.';
      });
    }
  }

  Widget _sectionHeader(String text) => Padding(
        padding: const EdgeInsets.only(top: 14, bottom: 2),
        child: Text(text, style: GoogleFonts.ibmPlexMono(color: _textTertiary, fontSize: 10, letterSpacing: 1)),
      );

  Widget _heldRow(McpHeld h) => Padding(
        padding: const EdgeInsets.symmetric(vertical: 12),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(heldTitle(h), style: GoogleFonts.workSans(color: _paper, fontSize: 14, fontWeight: FontWeight.w600)),
            const SizedBox(height: 2),
            Text('${heldSubtitle(h)}\nHeld until you confirm or reject it, here in your actions, or by asking Claude.', style: GoogleFonts.workSans(color: _muted, fontSize: 12.5, height: 1.35)),
          ],
        ),
      );

  Widget _changeRow(McpChange c) {
    final label = changeStateLabel(c);
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 12),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(changeTitle(c), style: GoogleFonts.workSans(color: c.canRevert ? _paper : _muted, fontSize: 14, fontWeight: FontWeight.w600)),
                const SizedBox(height: 2),
                Text(changeSubtitle(c), style: GoogleFonts.workSans(color: _muted, fontSize: 12.5, height: 1.35)),
              ],
            ),
          ),
          if (c.canRevert)
            A11yButton(
              label: 'Put this change back',
              onTap: _busy ? null : () => _revert(c),
              child: GestureDetector(
                behavior: HitTestBehavior.opaque,
                onTap: _busy ? null : () => _revert(c),
                child: Padding(padding: const EdgeInsets.all(8), child: Text('REVERT', style: GoogleFonts.ibmPlexMono(color: _stampRed, fontSize: 11, letterSpacing: 1))),
              ),
            )
          else if (label.isNotEmpty)
            Padding(padding: const EdgeInsets.all(8), child: Text(label, style: GoogleFonts.ibmPlexMono(color: _muted, fontSize: 10, letterSpacing: 1))),
        ],
      ),
    );
  }

  Widget _row(McpCreated c) {
    final label = stateLabel(c);
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 12),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(createdTitle(c), style: GoogleFonts.workSans(color: c.canUndo ? _paper : _muted, fontSize: 14, fontWeight: FontWeight.w600)),
                const SizedBox(height: 2),
                Text(createdSubtitle(c), style: GoogleFonts.workSans(color: _muted, fontSize: 12.5, height: 1.35)),
              ],
            ),
          ),
          if (c.canUndo)
            A11yButton(
              label: c.kind == 'invoice' ? 'Void this invoice' : 'Remove this ${c.kind}',
              onTap: _busy ? null : () => _undo(c),
              child: GestureDetector(
                behavior: HitTestBehavior.opaque,
                onTap: _busy ? null : () => _undo(c),
                child: Padding(padding: const EdgeInsets.all(8), child: Text(c.kind == 'invoice' ? 'VOID' : 'UNDO', style: GoogleFonts.ibmPlexMono(color: _stampRed, fontSize: 11, letterSpacing: 1))),
              ),
            )
          else if (label.isNotEmpty)
            Padding(padding: const EdgeInsets.all(8), child: Text(label, style: GoogleFonts.ibmPlexMono(color: _muted, fontSize: 10, letterSpacing: 1))),
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: _void,
      body: SafeArea(
        child: Padding(
          padding: const EdgeInsets.all(20),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  Text('WHAT ASSISTANTS CREATED', style: GoogleFonts.ibmPlexMono(color: _paper, fontSize: 14, fontWeight: FontWeight.w700, letterSpacing: 1.6)),
                  IconButton(tooltip: 'Close', icon: const Icon(Icons.close, size: 18), color: _muted, onPressed: () => Navigator.of(context).pop()),
                ],
              ),
              const SizedBox(height: 4),
              Text(
                'Everything a connected assistant recorded or changed for you, newest first. You can undo any of it: an invoice is voided and keeps its number, anything else is removed and a copy is kept, and a change is put back to what it was.',
                style: GoogleFonts.workSans(color: _muted, fontSize: 13, height: 1.4),
              ),
              if (_notice != null) Padding(padding: const EdgeInsets.only(top: 8), child: Text(_notice!, style: GoogleFonts.workSans(color: _paper, fontSize: 13))),
              const SizedBox(height: 8),
              if (_loading)
                const Padding(padding: EdgeInsets.only(top: 24), child: Center(child: CircularProgressIndicator(strokeWidth: 2)))
              else if (_error != null)
                Padding(padding: const EdgeInsets.only(top: 16), child: Text(_error!, style: GoogleFonts.workSans(color: _muted, fontStyle: FontStyle.italic)))
              else if (_items.isEmpty && _changes.isEmpty && _held.isEmpty)
                Padding(padding: const EdgeInsets.only(top: 16), child: Text('Nothing yet.', style: GoogleFonts.workSans(color: _muted, fontStyle: FontStyle.italic)))
              else
                Expanded(
                  child: Builder(builder: (context) {
                    final rows = <Widget>[
                      if (_held.isNotEmpty) _sectionHeader('WAITING FOR YOUR OK'),
                      for (final h in _held) _heldRow(h),
                      if (_held.isNotEmpty && (_items.isNotEmpty || _changes.isNotEmpty)) _sectionHeader('CREATED'),
                      if (_held.isEmpty && _items.isNotEmpty && _changes.isNotEmpty) _sectionHeader('CREATED'),
                      for (final c in _items) _row(c),
                      if (_changes.isNotEmpty) _sectionHeader('CHANGED'),
                      for (final c in _changes) _changeRow(c),
                    ];
                    return ListView.separated(
                      padding: const EdgeInsets.only(top: 4),
                      itemCount: rows.length,
                      separatorBuilder: (_, __) => Divider(height: 1, color: _textTertiary.withOpacity(0.1)),
                      itemBuilder: (context, index) => rows[index],
                    );
                  }),
                ),
            ],
          ),
        ),
      ),
    );
  }
}

class _NameKeyDialog extends StatefulWidget {
  const _NameKeyDialog();

  @override
  State<_NameKeyDialog> createState() => _NameKeyDialogState();
}

class _NameKeyDialogState extends State<_NameKeyDialog> {
  final TextEditingController _controller = TextEditingController(text: 'My assistant');

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return AlertDialog(
      backgroundColor: _charcoal,
      title: Text('Name this key', style: GoogleFonts.workSans(color: _paper, fontSize: 16, fontWeight: FontWeight.w600)),
      content: TextField(
        controller: _controller,
        autofocus: true,
        maxLength: 60,
        style: GoogleFonts.workSans(color: _paper, fontSize: 15),
        decoration: const InputDecoration(hintText: 'Claude on my phone'),
        onSubmitted: (v) => Navigator.of(context).pop(v),
      ),
      actions: [
        TextButton(onPressed: () => Navigator.of(context).pop(), child: Text('CANCEL', style: GoogleFonts.ibmPlexMono(color: _muted, fontSize: 12, letterSpacing: 1))),
        TextButton(onPressed: () => Navigator.of(context).pop(_controller.text), child: Text('MAKE KEY', style: GoogleFonts.ibmPlexMono(color: _emberBlue, fontSize: 12, letterSpacing: 1))),
      ],
    );
  }
}

class _KeyShownDialog extends StatefulWidget {
  final IssuedKey issued;
  const _KeyShownDialog({required this.issued});

  @override
  State<_KeyShownDialog> createState() => _KeyShownDialogState();
}

class _KeyShownDialogState extends State<_KeyShownDialog> {
  bool _copied = false;

  @override
  Widget build(BuildContext context) {
    return AlertDialog(
      backgroundColor: _charcoal,
      title: Text('Your key for "${widget.issued.label}"', style: GoogleFonts.workSans(color: _paper, fontSize: 16, fontWeight: FontWeight.w600)),
      content: SingleChildScrollView(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text('Copy it now. It is shown ONCE and cannot be shown again: if you lose it, revoke it and make another. Give it only to the assistant you trust.', style: GoogleFonts.workSans(color: _muted, fontSize: 13, height: 1.4)),
            const SizedBox(height: 12),
            SelectableText(widget.issued.key, style: GoogleFonts.ibmPlexMono(color: _paper, fontSize: 11.5, height: 1.4)),
          ],
        ),
      ),
      actions: [
        TextButton(
          onPressed: () async {
            await Clipboard.setData(ClipboardData(text: widget.issued.key));
            if (mounted) setState(() => _copied = true);
          },
          child: Text(_copied ? 'COPIED' : 'COPY KEY', style: GoogleFonts.ibmPlexMono(color: _emberBlue, fontSize: 12, letterSpacing: 1)),
        ),
        TextButton(onPressed: () => Navigator.of(context).pop(), child: Text('DONE', style: GoogleFonts.ibmPlexMono(color: _muted, fontSize: 12, letterSpacing: 1))),
      ],
    );
  }
}


// Front-end slice 12: a refusal is a boundary, not an error, so it is never red: a dimmed ember (a hollow ring), a quiet heading, the topic as a small chip, the server's own words, and where there is a way forward one line saying so. A WHOLE refusal replaces the answer; a PART refusal leaves the real answer exactly as it was and adds only the quiet note beneath it. Static: nothing here moves, so reduced motion needs nothing from it.
class _RefusalReply extends StatelessWidget {
  final ChatMessage message;
  const _RefusalReply({required this.message});

  static const Color _amber = Color(0xFFC58A3A);

  Widget _note(BuildContext context) {
    final topics = refusalTopics(message.refusals);
    return Column(
      mainAxisSize: MainAxisSize.min,
      children: [
        Row(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            Container(width: 9, height: 9, decoration: BoxDecoration(shape: BoxShape.circle, border: Border.all(color: _amber, width: 1.5))),
            const SizedBox(width: 7),
            Flexible(child: Text(refusalHeading(message.refusals, whole: message.refusalWhole), textAlign: TextAlign.center, style: GoogleFonts.ibmPlexMono(color: _amber, fontSize: 10.5, letterSpacing: 1.1))),
          ],
        ),
        if (topics.isNotEmpty)
          Padding(
            padding: const EdgeInsets.only(top: 8),
            child: Wrap(
              alignment: WrapAlignment.center,
              spacing: 6,
              runSpacing: 6,
              children: [
                for (final t in topics)
                  Container(
                    padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 3),
                    decoration: BoxDecoration(border: Border.all(color: _amber.withOpacity(0.35), width: 0.6), borderRadius: BorderRadius.circular(10)),
                    child: Text(t, style: GoogleFonts.ibmPlexMono(color: _muted, fontSize: 10, letterSpacing: 1)),
                  ),
              ],
            ),
          ),
      ],
    );
  }

  @override
  Widget build(BuildContext context) {
    final whole = message.refusalWhole;
    final hint = refusalHint(whole: whole);
    final words = Text(
      message.text,
      textAlign: TextAlign.center,
      // a real answer keeps its ordinary look; the refusal's own words are quieter (no red glow)
      style: whole ? GoogleFonts.workSans(fontSize: 15, color: _paper.withOpacity(0.85), height: 1.45) : GoogleFonts.workSans(fontSize: 16.5, color: _paper, height: 1.45, shadows: [Shadow(color: _pulse.withOpacity(0.55), blurRadius: 26), Shadow(color: _pulse.withOpacity(0.22), blurRadius: 54)]),
    );
    return Semantics(
      liveRegion: true,
      container: true,
      label: refusalSpeech(message.refusals, message.text, whole: whole),
      excludeSemantics: true,
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: whole
            ? [_note(context), const SizedBox(height: 12), words, if (hint != null) Padding(padding: const EdgeInsets.only(top: 10), child: Text(hint, textAlign: TextAlign.center, style: GoogleFonts.workSans(fontSize: 12.5, color: _muted, height: 1.4)))]
            : [words, const SizedBox(height: 14), _note(context)],
      ),
    );
  }
}

