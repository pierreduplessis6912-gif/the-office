// The small orb, on every page above Home (docs/decisions/orb-everywhere.md; ui-target.md, "small orb"). Tap it and talk; tap again to finish. It says which page it is asking about, offers that page's own questions, and takes typed words too; the same question may be about anything else in the business. An answer is drawn as figures with the records behind each: a line opens the record it is about, a statement opens as a PDF, a change waits for approval on the spot. It never covers what is being typed on the page, or a decision.
import 'dart:async';

import 'package:flutter/material.dart';

import '../../core/office_theme.dart';
import '../../core/orb_answer.dart';
import '../../core/page_scope.dart';
import '../../core/ui/live_words.dart';
import '../../core/ui/voice_switch.dart';
import '../../core/spoken_answer.dart';
import '../../core/unprompted.dart';
import '../../core/voice_mode.dart';
import '../../data/no_signal.dart';
import '../../data/sent_once.dart' show NoAnswer;
import '../../data/speech_input.dart';
import 'office_bar.dart';
import 'orb_answer_view.dart';

const Color _orbRed = OfficeColors.orb;
const Color _ink = OfficeColors.ink;
const Color _quiet = OfficeColors.quiet;

/// The words for the scope line: "Asking about Invoice #1".
String askingAbout(PageInfo page) => page.kind == 'business' ? 'Ask anything about the business' : 'Asking about ${page.label}';

/// Wraps the navigator. Put it in MaterialApp.builder: it owns the registry, so every page below can tag itself.
class OrbOverlay extends StatefulWidget {
  final Widget child;
  final EmberHub? hub;

  /// The pages open now, shared with what watches the navigator (OrbRoutes); without it the orb keeps its own and knows tagged pages only.
  final PageScopeRegistry? pages;
  final DateTime Function() clock;
  OrbOverlay({super.key, required this.child, this.hub, this.pages, DateTime Function()? clock}) : clock = clock ?? DateTime.now;

  @override
  State<OrbOverlay> createState() => _OrbOverlayState();
}

/// Tells the orb's own overlay to draw again when this state changes (an overlay entry does not rebuild with its parent).
class _Redraw extends ChangeNotifier {
  void poke() => notifyListeners();
}

class _OrbOverlayState extends State<OrbOverlay> {
  final _Redraw _redraw = _Redraw();
  late final OverlayEntry _entry = OverlayEntry(builder: (context) => ListenableBuilder(
        listenable: Listenable.merge(<Listenable>[_registry, _redraw, _hub]),
        builder: (context, _) {
          final page = _registry.current, bar = _barShown;
          return Stack(textDirection: TextDirection.ltr, children: [if (bar) _bar(page), if (page != null && !page.quiet) _orb(page, bar: bar)]);
        },
      ));

  @override
  void setState(VoidCallback fn) {
    super.setState(fn);
    _redraw.poke();
  }

  late final PageScopeRegistry _registry = widget.pages ?? PageScopeRegistry();
  EmberHub get _hub => widget.hub ?? EmberHub.instance;
  bool _emberCounted = false;
  bool _open = false;
  String? _forPage;      // which page the answer on show belongs to
  String? _asked;        // the question being shown
  OrbAnswer? _answer;
  bool _loading = false;
  bool _failed = false;

  void _reset(String pageKey) {
    if (_listening) unawaited(_registry.house?.speech?.stop());
    _listening = false;
    _turn += 1;
    _forPage = pageKey;
    _asked = null;
    _answer = null;
    _loading = false;
    _failed = false;
    _unheard = false;
    _last = null;
    _lastAt = null;
  }

  bool _listening = false;
  bool _unheard = false;
  bool _deaf = false;     // nothing was heard because there is no signal
  int _turn = 0;          // a question asked, or a page left, since: what comes back late is dropped
  final FocusNode _typing = FocusNode();
  bool _ours = false;     // the keyboard came up for the panel: it stays until the keyboard is down again, so nothing typed on a card is lost between
  bool _within = false;   // something in the panel is being typed in: its own box, a card being corrected, a message being changed

  OrbAsk? _way(PageInfo page) => page.ask ?? _registry.house?.ask(page);

  /// Tap: open and listen; tap while it listens: that was all; tap when it is done: ask again. Without a microphone a tap opens and closes the panel.
  void _tapped(PageInfo page) {
    final mic = _registry.house?.speech;
    if (_open && !_listening && !_loading && _way(page) != null && _typed.text.trim().isNotEmpty) {
      _send(page);   // words are waiting in the box: the tap sends them, it does not listen over them
    } else if (mic == null || _way(page) == null) {
      setState(() => _open = !_open);
    } else if (_listening) {
      unawaited(mic.stop());
    } else if (!_loading) {
      unawaited(_listen(page, mic));
    }
  }

  VoiceMode? get _voice => _registry.house?.voice;

  /// [byItself]: voice mode goes on listening after its answer.
  Future<void> _listen(PageInfo page, SpeechInput mic, {bool byItself = false}) async {
    final turn = ++_turn;
    _voice?.hush();   // a tap while it talks: it stops, and listens
    _voice?.stir();
    _typing.unfocus();
    setState(() { _open = true; _listening = true; _unheard = false; _failed = false; _deaf = false; });
    String? words;
    try {
      words = await mic.listen();
    } catch (e) {
      words = null;
      _deaf = e is NoSignalToHear;
    }
    if (!mounted || turn != _turn || _registry.current?.at != page.at) return;
    final heard = words?.trim() ?? '';
    setState(() { _listening = false; _unheard = heard.isEmpty && (!byItself || _deaf); });
    if ((_voice?.on ?? false) && endsTheTalk(heard)) return _close();
    if (heard.isNotEmpty) await _ask(page, heard, spoken: true);
  }

  /// Voice mode: says the answer on show, then listens for the next thing.
  Future<void> _sayIt(PageInfo page) async {
    final a = _answer, v = _voice, mic = _registry.house?.speech, turn = _turn;
    if (a == null || v == null) return;
    final goOn = await v.tell(a);
    if (goOn && mic != null && mounted && _open && turn == _turn && identical(_answer, a) && _registry.current?.at == page.at) await _listen(page, mic, byItself: true);
  }

  /// Whatever was being listened to no longer counts.
  void _hush() {
    _voice?.hush();
    if (!_listening) return;
    _turn += 1;
    unawaited(_registry.house?.speech?.stop());
    setState(() => _listening = false);
  }

  /// The page was left while it listened; and at Home there is nothing for the panel to stand on.
  void _moved() {
    if (!mounted) return;
    if (_registry.current?.at != _forPage && (_listening || _open)) _hush();
    if (_open && _registry.atHome) setState(() => _open = false);
  }

  void _close() {
    _hush();
    _typing.unfocus();
    setState(() => _open = false);
  }

  void _send(PageInfo page) {
    final words = _typed.text;
    _typed.clear();
    _typing.unfocus();
    _ask(page, words);
  }

  void _openRow(AnswerRow row) {
    final at = _registry.navigator?.context, open = _registry.house?.open;
    if (at == null || open == null) return;
    _close();
    open(at, row);
  }

  final TextEditingController _typed = TextEditingController();
  bool _lost = false;     // the last thing said never got its answer: it is back in the box
  String? _last;          // the capability that answered the last question on this page
  DateTime? _lastAt;

  Future<void> _ask(PageInfo page, String sentence, {bool spoken = false, Future<OrbAnswer?> Function()? pick}) async {
    final ask = _way(page);
    if (ask == null || sentence.trim().isEmpty) return;
    _hush();
    final key = page.at;
    final q = sentence;
    setState(() { _asked = q; _answer = null; _loading = true; _failed = false; _unheard = false; });
    OrbAnswer? got;
    var lost = false;
    try {
      got = pick != null ? await pick() : await ask(q, _lastAt != null && DateTime.now().difference(_lastAt!) < const Duration(minutes: 5) ? _last : null);
    } catch (e) {
      got = null;
      lost = e is NoAnswer;
    }
    if (!mounted || _forPage != key || _asked != q) return;
    final go = got?.go, door = _registry.house?.go, nav = _registry.navigator, to = go == null || nav == null ? null : door?.call(go);
    if (to != null) {
      _reset(key);
      _close();
      unawaited(nav!.push(MaterialPageRoute<void>(builder: (_) => to)));
      if (spoken) unawaited(_voice?.say('Here is ${go!.title}.'));
      return;
    }
    if (got != null && got.onPage) {
      _reset(key);
      _close();
      if (spoken) unawaited(_voice?.say(got.notes.join(' ')));
      return;
    }
    _last = got?.capability;
    _lastAt = got?.capability == null ? null : DateTime.now();
    if (lost && _typed.text.trim().isEmpty) _typed.text = q;   // the words are kept where they can be sent again with one tap
    setState(() { _answer = got; _failed = got == null; _lost = lost; _loading = false; });
    if (spoken) await (got == null ? _voice?.say(lost ? 'I could not reach your Office. Your words are kept. Tap the orb to send them again.' : 'I could not answer that. Tap the orb to try again.') : _sayIt(page));
  }

  @override
  void initState() {
    super.initState();
    _registry.addListener(_moved);
    // tapping into the box ends the listening, and keeps the panel up while the keyboard is
    _typing.addListener(() {
      if (!mounted) return;
      if (_typing.hasFocus) _hush();
      setState(() {});
    });
  }

  /// The orb draws in an overlay of its own, which does not hear of the keyboard coming up: it is told here.
  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    MediaQuery.viewInsetsOf(context);
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted) _redraw.poke();
    });
  }

  @override
  void dispose() {
    _typing.dispose();
    _typed.dispose();
    _redraw.dispose();
    _registry.removeListener(_moved);
    if (widget.pages == null) _registry.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return PageScopeHost(
      registry: _registry,
      child: Stack(
        textDirection: TextDirection.ltr,
        children: [
          Positioned.fill(child: AboveBar(pages: _registry, shown: () => _barShown, child: widget.child)),
          // the orb draws in an overlay of its own: it sits above the navigator, and a text box needs an Overlay above it
          Positioned.fill(child: Overlay(initialEntries: <OverlayEntry>[_entry])),
        ],
      ),
    );
  }

  /// Not while the keyboard is up: what is typed needs the room.
  bool get _barShown => _registry.barShown && MediaQuery.viewInsetsOf(context).bottom == 0;

  /// The keyboard for the page that is open: the panel, ready to type in.
  void _type() {
    setState(() => _open = true);
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted) _typing.requestFocus();
    });
  }

  Widget _bar(PageInfo? page) {
    final ways = _registry.bar!, home = _registry.atHome, key = page?.scope?['key'], able = page != null && !page.quiet;
    VoidCallback leave(VoidCallback go) => () {
          if (_open) _close();
          go();
        };
    return Positioned(
      key: const ValueKey<String>('the-bar'),
      left: 0, right: 0, bottom: 0,
      child: Directionality(
        textDirection: TextDirection.ltr,
        child: OfficeBar(
          at: home ? 'today' : key == 'find' ? 'find' : 'rooms',
          waits: _registry.covered,
          onToday: leave(ways.today),
          onRooms: leave(key == 'everything' ? () {} : ways.rooms),
          onFind: ways.find == null ? null : leave(key == 'find' ? () {} : ways.find!),
          onType: home ? ways.type : able && _way(page) != null ? _type : () {},
          orb: home
              ? Semantics(button: true, label: 'Talk to The Office', child: GestureDetector(key: const Key('home-orb'), onTap: ways.speak, child: const OrbDisc()))
              : able ? _button(page) : const Opacity(opacity: 0.35, child: OrbDisc()),
        ),
      ),
    );
  }

  Widget _button(PageInfo page, {double? size, bool glow = false}) => Semantics(
        button: true,
        label: _listening ? 'Listening. Tap when you are done' : (_open && _registry.house?.speech == null ? 'Close the orb' : 'Ask about ${page.label}'),
        child: GestureDetector(
          key: const Key('orb-button'),
          onTap: () => _tapped(page),
          child: VoicePulse(mic: _registry.house?.speech, listening: _listening, child: OrbDisc(key: glow ? const Key('orb-ember') : null, size: size ?? 60, listening: _listening, glow: glow)),
        ),
      );

  static const TextStyle _grey = TextStyle(color: _quiet, fontSize: 13);

  Widget _head(PageInfo page) => Row(children: [
        Expanded(child: Text(askingAbout(page), key: const Key('orb-scope'), style: const TextStyle(color: _ink, fontWeight: FontWeight.w600))),
        if (_way(page) != null) VoiceSwitch(voice: _voice, small: true, onTurnedOn: () => unawaited(_sayIt(page))),
        IconButton(key: const Key('orb-close'), tooltip: 'Close', visualDensity: VisualDensity.compact, onPressed: _close, icon: const Icon(Icons.close, size: 18, color: _quiet)),
      ]);

  /// What was said and what came back; the page's own questions while nothing has been asked. This part scrolls.
  Widget _talk(PageInfo page) => Column(crossAxisAlignment: CrossAxisAlignment.start, mainAxisSize: MainAxisSize.min, children: [
        if (_way(page) == null)
          const Text('Talking to the orb is not connected yet. Nothing is listened to and nothing is recorded.', key: Key('orb-stub-note'), style: _grey)
        else ...[
          if (_listening) const Padding(padding: EdgeInsets.only(bottom: 8), child: Text('Listening. Tap the orb when you are done.', key: Key('orb-listening'), style: TextStyle(color: _orbRed, fontSize: 14))),
          if (_listening) Padding(padding: const EdgeInsets.only(bottom: 8), child: LiveWords(mic: _registry.house?.speech, style: const TextStyle(color: _ink, fontSize: 16, height: 1.35))),
          if (_voice != null) ListenableBuilder(listenable: _voice!, builder: (_, __) => _voice!.speaking ? const Padding(padding: EdgeInsets.only(bottom: 8), child: Text('Speaking. Tap the orb to cut in.', key: Key('orb-speaking'), style: TextStyle(color: _orbRed, fontSize: 14))) : const SizedBox.shrink()),
          if (_unheard) Padding(padding: const EdgeInsets.only(bottom: 8), child: Text(_deaf ? 'There is no signal, so I cannot hear you. Type it below, and I keep it until you have signal.' : 'I did not hear anything. Tap the orb to try again, or type it.', key: const Key('orb-unheard'), style: _grey)),
          if (_asked != null) AskedBubble(_asked!, key: const Key('orb-heard')),
          if (_loading) const Text('Looking at the records…', key: Key('orb-loading'), style: _grey),
          if (_failed) Text(_lost ? 'I could not reach your Office. Your words are kept below: tap the orb to send them again. Nothing is done twice.' : 'I could not read that just now. Try again.', key: const Key('orb-failed'), style: _grey),
          if (_answer != null) OrbAnswerView(key: ValueKey(_answer), answer: _answer!, house: _registry.navigator == null ? null : _registry.house, navigator: _registry.navigator, onOpen: _openRow, onPick: (said, go) => unawaited(_ask(page, said, pick: go)))
          else if (!_loading)
            for (final q in page.questions)
              Padding(
                padding: const EdgeInsets.only(bottom: 6),
                child: OutlinedButton(key: Key('orb-q-${q.id}'), onPressed: () => _ask(page, q.sentence), child: Align(alignment: Alignment.centerLeft, child: Text(q.label))),
              ),
        ],
      ]);

  /// Where it is typed: always in sight under the talk, however long the answer is.
  Widget _box(PageInfo page) => Row(children: [
        Expanded(child: TextField(key: const Key('orb-typed'), controller: _typed, focusNode: _typing, enabled: !_loading, minLines: 1, maxLines: 3, keyboardType: TextInputType.text, textInputAction: TextInputAction.send, onSubmitted: (_) => _send(page), decoration: InputDecoration(hintText: page.kind == 'business' ? 'Or type it here' : 'Ask this, or anything', isDense: true))),
        IconButton(key: const Key('orb-send'), tooltip: 'Send', onPressed: _loading ? null : () => _send(page), icon: const Icon(Icons.arrow_upward, size: 20)),
      ]);

  /// The panel, and in the corner the orb itself where there is no bar to stand on.
  Widget _orb(PageInfo page, {required bool bar}) {
    final pageKey = page.at;
    if (_forPage != pageKey) _reset(pageKey);
    // never during input: with the keyboard up for the page, the orb steps out of the way entirely (it never covers what is being typed); up for something in the orb's own panel, it stands on it
    final keyboard = MediaQuery.of(context).viewInsets.bottom, inputOpen = keyboard > 0;
    if (_open && _within) { _ours = true; } else if (!inputOpen) { _ours = false; }
    if (inputOpen && !_ours) return const SizedBox.shrink();
    final e = _hub.offered, here = page.id == null;   // a hint is about the business: never under the name of one customer, job or paper (Pierre's picture, 2027-01-01)
    final glow = e != null && here && !_open && _hub.gate.allow(e, widget.clock(), inputOpen: false);
    if (glow && !_emberCounted) { _emberCounted = true; _hub.gate.shown(widget.clock()); }
    if (e == null) _emberCounted = false;
    // a name of its own: when the keyboard comes up the bar goes, and without it the panel would take the bar's place and be made anew, with its box, which drops the keyboard (found on the phone, 2027-01-01)
    return Positioned(
      key: const ValueKey<String>('the-orb'), right: 16,
      left: bar || _registry.bar != null ? 16 : null,   // also while the keyboard is up: as wide as the screen needs an edge to hold to
      bottom: 16 + (inputOpen ? keyboard : MediaQuery.paddingOf(context).bottom + (bar ? officeBarHeight : 0)),
      child: Directionality(
        textDirection: TextDirection.ltr,
        child: Material(
          type: MaterialType.transparency,
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.end,
            children: [
              if (_open)
                Container(
                  key: const Key('orb-panel'),
                  width: bar || _registry.bar != null ? double.infinity : 320,
                  constraints: BoxConstraints(maxHeight: (MediaQuery.of(context).size.height - keyboard) * 0.68),
                  margin: const EdgeInsets.only(bottom: 10),
                  padding: const EdgeInsets.all(14),
                  decoration: BoxDecoration(color: OfficeColors.paper, borderRadius: BorderRadius.circular(20), border: Border.all(color: OfficeColors.line), boxShadow: const [BoxShadow(color: Color(0x1F2B2623), blurRadius: 24, offset: Offset(0, 8))]),
                  child: Focus(
                    canRequestFocus: false,
                    skipTraversal: true,
                    onFocusChange: (within) { _within = within; if (mounted) _redraw.poke(); },
                    child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
                      _head(page),
                      Flexible(child: SingleChildScrollView(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [if (e != null && here && _emberCounted) EmberLine(evidence: e.evidence, onDismiss: () => setState(() { _hub.gate.dismissed(e.kind); _hub.clear(); })), _talk(page)]))),
                      if (_way(page) != null) _box(page),
                    ]),
                  ),
                ),
              if (!bar && _registry.bar == null) _button(page, size: 56, glow: glow),
            ],
          ),
        ),
      ),
    );
  }
}
