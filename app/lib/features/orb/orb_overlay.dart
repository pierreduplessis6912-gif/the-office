// The small orb, on every page above Home (docs/decisions/orb-everywhere.md; ui-target.md, "small orb"). Tap it and talk; tap again to finish. It says which page it is asking about, offers that page's own questions, and takes typed words too; the same question may be about anything else in the business. An answer is drawn as figures with the records behind each: a line opens the record it is about, a statement opens as a PDF, a change waits for approval on the spot. It never covers what is being typed on the page, or a decision.
import 'dart:async';

import 'package:flutter/material.dart';

import '../../core/office_theme.dart';
import '../../core/orb_answer.dart';
import '../../core/page_scope.dart';
import '../../core/ui/approval_here.dart';
import '../../core/ui/letter_card.dart';
import '../../core/unprompted.dart';
import '../../data/speech_input.dart';
import '../../accessibility.dart' show reducedMotion;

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
          final page = _registry.current;
          return Stack(textDirection: TextDirection.ltr, children: [if (page != null && !page.quiet) _orb(page)]);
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
  int _view = 0;
  final Set<String> _opened = <String>{};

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
    _view = 0;
    _opened.clear();
    _last = null;
    _lastAt = null;
  }

  bool _listening = false;
  bool _unheard = false;
  int _turn = 0;          // a question asked, or a page left, since: what comes back late is dropped
  final FocusNode _typing = FocusNode();
  bool _ours = false;     // the keyboard came up for the panel: it stays until the keyboard is down again, so nothing typed on a card is lost between
  bool _within = false;   // something in the panel is being typed in: its own box, a card being corrected, a message being changed

  OrbAsk? _way(PageInfo page) => page.ask ?? _registry.house?.ask(page);

  /// Tap: open and listen; tap while it listens: that was all; tap when it is done: ask again. Without a microphone a tap opens and closes the panel.
  void _tapped(PageInfo page) {
    final mic = _registry.house?.speech;
    if (mic == null || _way(page) == null) {
      setState(() => _open = !_open);
    } else if (_listening) {
      unawaited(mic.stop());
    } else if (!_loading) {
      unawaited(_listen(page, mic));
    }
  }

  Future<void> _listen(PageInfo page, SpeechInput mic) async {
    final turn = ++_turn;
    _typing.unfocus();
    setState(() { _open = true; _listening = true; _unheard = false; _failed = false; });
    String? words;
    try {
      words = await mic.listen();
    } catch (_) {
      words = null;
    }
    if (!mounted || turn != _turn || _registry.current?.at != page.at) return;
    final heard = words?.trim() ?? '';
    setState(() { _listening = false; _unheard = heard.isEmpty; });
    if (heard.isNotEmpty) await _ask(page, heard);
  }

  /// Whatever was being listened to no longer counts.
  void _hush() {
    if (!_listening) return;
    _turn += 1;
    unawaited(_registry.house?.speech?.stop());
    setState(() => _listening = false);
  }

  /// The page was left while it listened; and at Home there is nothing for the panel to stand on.
  void _moved() {
    if (!mounted) return;
    if (_listening && _registry.current?.at != _forPage) _hush();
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

  bool _opens(AnswerRow row) => row.open != null && _registry.house?.open != null && _registry.navigator != null;

  final TextEditingController _typed = TextEditingController();
  String? _last;          // the capability that answered the last question on this page
  DateTime? _lastAt;

  Future<void> _ask(PageInfo page, String sentence) async {
    final ask = _way(page);
    if (ask == null || sentence.trim().isEmpty) return;
    _hush();
    final key = page.at;
    final q = sentence;
    setState(() { _asked = q; _answer = null; _loading = true; _failed = false; _unheard = false; _view = 0; _opened.clear(); });
    OrbAnswer? got;
    try {
      got = await ask(q, _lastAt != null && DateTime.now().difference(_lastAt!) < const Duration(minutes: 5) ? _last : null);
    } catch (_) {
      got = null;
    }
    if (!mounted || _forPage != key || _asked != q) return;
    _last = got?.capability;
    _lastAt = got?.capability == null ? null : DateTime.now();
    setState(() { _answer = got; _failed = got == null; _loading = false; });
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
          Positioned.fill(child: widget.child),
          // the orb draws in an overlay of its own: it sits above the navigator, and a text box needs an Overlay above it
          Positioned.fill(child: Overlay(initialEntries: <OverlayEntry>[_entry])),
        ],
      ),
    );
  }

  Widget _panel(PageInfo page) {
    const grey = TextStyle(color: _quiet, fontSize: 13);
    return Column(crossAxisAlignment: CrossAxisAlignment.start, mainAxisSize: MainAxisSize.min, children: [
      Row(children: [
        Expanded(child: Text(askingAbout(page), key: const Key('orb-scope'), style: const TextStyle(color: _ink, fontWeight: FontWeight.w600))),
        IconButton(key: const Key('orb-close'), tooltip: 'Close', visualDensity: VisualDensity.compact, onPressed: _close, icon: const Icon(Icons.close, size: 18, color: _quiet)),
      ]),
      const SizedBox(height: 8),
      if (_way(page) == null)
        const Text('Talking to the orb is not connected yet. Nothing is listened to and nothing is recorded.', key: Key('orb-stub-note'), style: grey)
      else ...[
        if (_listening) const Padding(padding: EdgeInsets.only(bottom: 8), child: Text('Listening. Tap the orb when you are done.', key: Key('orb-listening'), style: TextStyle(color: _orbRed, fontSize: 14))),
        if (_unheard) const Padding(padding: EdgeInsets.only(bottom: 8), child: Text('I did not hear anything. Tap the orb to try again, or type it.', key: Key('orb-unheard'), style: grey)),
        if (_asked != null) Padding(padding: const EdgeInsets.only(bottom: 8), child: Text('“$_asked”', key: const Key('orb-heard'), style: grey)),
        for (final q in page.questions)
          Padding(
            padding: const EdgeInsets.only(bottom: 6),
            child: OutlinedButton(key: Key('orb-q-${q.id}'), onPressed: _loading ? null : () => _ask(page, q.sentence), child: Align(alignment: Alignment.centerLeft, child: Text(q.label))),
          ),
        Row(children: [
          Expanded(child: TextField(key: const Key('orb-typed'), controller: _typed, focusNode: _typing, enabled: !_loading, textInputAction: TextInputAction.send, onSubmitted: (_) => _send(page), decoration: InputDecoration(hintText: page.kind == 'business' ? 'Or type it here' : 'Ask about this, or anything else', isDense: true))),
          IconButton(key: const Key('orb-send'), onPressed: _loading ? null : () => _send(page), icon: const Icon(Icons.arrow_upward, size: 20)),
        ]),
        if (_loading) const Text('Looking at the records…', key: Key('orb-loading'), style: grey),
        if (_failed) const Text('I could not read that just now. Try again.', key: Key('orb-failed'), style: grey),
        if (_answer != null) _answerBody(_answer!),
      ],
    ]);
  }

  Widget _answerBody(OrbAnswer a) {
    const grey = TextStyle(color: _quiet, fontSize: 13);
    final view = a.views.isEmpty ? null : a.views[_view.clamp(0, a.views.length - 1)];
    return Column(key: const Key('orb-answer'), crossAxisAlignment: CrossAxisAlignment.start, children: [
      const SizedBox(height: 6),
      Text(a.title, style: const TextStyle(color: _ink, fontWeight: FontWeight.w600)),
      if (a.views.length > 1)
        Padding(
          padding: const EdgeInsets.symmetric(vertical: 8),
          child: Row(children: [
            for (var i = 0; i < a.views.length; i++)
              Expanded(
                child: Padding(
                  padding: EdgeInsets.only(right: i == a.views.length - 1 ? 0 : 8),
                  child: GestureDetector(
                    key: Key('orb-view-$i'),
                    onTap: () => setState(() { _view = i; _opened.clear(); }),
                    child: Container(
                      padding: const EdgeInsets.symmetric(vertical: 10),
                      alignment: Alignment.center,
                      decoration: BoxDecoration(color: i == _view ? _ink : Colors.transparent, borderRadius: BorderRadius.circular(22), border: Border.all(color: i == _view ? _ink : OfficeColors.line)),
                      child: Text(a.views[i].label, style: TextStyle(fontSize: 13, fontWeight: FontWeight.w600, color: i == _view ? OfficeColors.paper : _ink)),
                    ),
                  ),
                ),
              ),
          ]),
        ),
      if (a.words != null && view != null) Padding(padding: const EdgeInsets.symmetric(vertical: 4), child: Text(a.words!, key: const Key('orb-words'), style: const TextStyle(color: _ink, fontSize: 15, height: 1.35))),
      if (view != null) ...[
        Padding(padding: const EdgeInsets.symmetric(vertical: 4), child: Text(view.headline, key: const Key('orb-headline'), style: officeFigure(size: 22))),
        for (var i = 0; i < view.rows.length; i++) _row(view.rows[i], '${view.label}/$i'),
      ],
      for (final n in (a.approvals.isEmpty ? a.notes : a.beside).where((n) => view == null || n != a.words))
        Padding(padding: const EdgeInsets.only(top: 8), child: Text(n, key: const Key('orb-note'), style: const TextStyle(color: _orbRed, fontSize: 13))),
      if (a.letter != null && _registry.house?.send != null) LetterCard(key: ValueKey(a.letter), letter: a.letter!, send: _registry.house!.send!),
      for (final w in a.approvals) Padding(padding: const EdgeInsets.only(top: 8), child: ApprovalHere(key: ValueKey('here-${w.actionId}'), approvable: w)),
      if (a.print != null && _registry.house?.print != null && _registry.navigator != null) TextButton.icon(key: const Key('orb-print'), onPressed: () => _registry.house!.print!(_registry.navigator!.context, a.print!), icon: const Icon(Icons.picture_as_pdf_outlined, size: 18), label: Text(a.printWords ?? 'Open as a PDF')),
      if (a.approvals.isEmpty) Padding(padding: const EdgeInsets.only(top: 8), child: Text(a.footer ?? 'These are facts from your records. Nothing has been recorded.', style: grey)),
    ]);
  }

  Widget _row(AnswerRow r, String key) {
    final open = _opened.contains(key);
    final has = r.sources.isNotEmpty;
    final line = Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
      if (has) Icon(open ? Icons.expand_less : Icons.expand_more, size: 16, color: _quiet),
      Expanded(child: Text(r.label, style: const TextStyle(color: _ink, fontSize: 13))),
      if (r.value.isNotEmpty) Text(r.value, style: const TextStyle(color: _ink, fontSize: 13, fontWeight: FontWeight.w600)),
      if (!has && _opens(r)) const Icon(Icons.chevron_right, size: 16, color: _quiet),
    ]);
    return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      Padding(
        padding: const EdgeInsets.symmetric(vertical: 4),
        child: has ? InkWell(key: Key('orb-row-$key'), onTap: () => setState(() { open ? _opened.remove(key) : _opened.add(key); }), child: line) : (_opens(r) ? InkWell(key: Key('orb-open-$key'), onTap: () => _openRow(r), child: line) : line),
      ),
      if (open)
        for (final c in r.sources)
          Padding(
            padding: const EdgeInsets.only(left: 18, bottom: 2),
            child: InkWell(
              onTap: _opens(c) ? () => _openRow(c) : null,
              child: Row(children: [
                Expanded(child: Text(c.label, style: const TextStyle(color: _quiet, fontSize: 12))),
                if (c.value.isNotEmpty) Text(c.value, style: const TextStyle(color: _quiet, fontSize: 12)),
                if (_opens(c)) const Icon(Icons.chevron_right, size: 14, color: _quiet),
              ]),
            ),
          ),
      if (open && _opens(r)) TextButton(key: Key('orb-open-$key'), onPressed: () => _openRow(r), child: const Text('Open it')),
    ]);
  }

  /// The one unprompted line: what it noticed, with its evidence, and a way to say not now. Dismissing twice stops that kind until the owner asks for it.
  Widget _emberLine(Ember e) => Padding(
        padding: const EdgeInsets.only(bottom: 10),
        child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Expanded(child: Text(e.evidence, key: const Key('orb-ember-line'), style: const TextStyle(color: _ink, fontSize: 13))),
          TextButton(key: const Key('orb-ember-dismiss'), onPressed: () => setState(() { _hub.gate.dismissed(e.kind); _hub.clear(); }), child: const Text('Not now')),
        ]),
      );

  Widget _orb(PageInfo page) {
    final pageKey = page.at;
    if (_forPage != pageKey) _reset(pageKey);
    // never during input: with the keyboard up for the page, the orb steps out of the way entirely (it never covers what is being typed); up for something in the orb's own panel, it stands on it
    final keyboard = MediaQuery.of(context).viewInsets.bottom, inputOpen = keyboard > 0;
    if (_open && _within) { _ours = true; } else if (!inputOpen) { _ours = false; }
    if (inputOpen && !_ours) return const SizedBox.shrink();
    final e = _hub.offered;
    final glow = e != null && !_open && _hub.gate.allow(e, widget.clock(), inputOpen: false);
    if (glow && !_emberCounted) { _emberCounted = true; _hub.gate.shown(widget.clock()); }
    if (e == null) _emberCounted = false;
    return Positioned(
      right: 16,
      bottom: 16 + (inputOpen ? keyboard : MediaQuery.paddingOf(context).bottom),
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
                  width: 320,
                  constraints: BoxConstraints(maxHeight: (MediaQuery.of(context).size.height - keyboard) * 0.6),
                  margin: const EdgeInsets.only(bottom: 10),
                  padding: const EdgeInsets.all(14),
                  decoration: BoxDecoration(color: OfficeColors.paper, borderRadius: BorderRadius.circular(20), border: Border.all(color: OfficeColors.line), boxShadow: const [BoxShadow(color: Color(0x1F2B2623), blurRadius: 24, offset: Offset(0, 8))]),
                  child: Focus(
                    canRequestFocus: false,
                    skipTraversal: true,
                    onFocusChange: (within) { _within = within; if (mounted) _redraw.poke(); },
                    child: SingleChildScrollView(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [if (e != null && _emberCounted) _emberLine(e), _panel(page)])),
                  ),
                ),
              Semantics(
                button: true,
                label: _listening ? 'Listening. Tap when you are done' : (_open && _registry.house?.speech == null ? 'Close the orb' : 'Ask about ${page.label}'),
                child: GestureDetector(
                  key: const Key('orb-button'),
                  onTap: () => _tapped(page),
                  child: Container(
                    width: 56,
                    height: 56,
                    key: glow ? const Key('orb-ember') : null,
                    decoration: BoxDecoration(shape: BoxShape.circle, color: _orbRed, border: _listening ? Border.all(color: OfficeColors.paper, width: 4) : null, boxShadow: <BoxShadow>[BoxShadow(color: Color(glow || _listening ? 0xAAC0452B : 0x55C0452B), blurRadius: (glow || _listening) && !reducedMotion(context) ? 26 : 14)]),
                    child: _listening ? const Icon(Icons.mic, color: OfficeColors.paper, size: 22) : null,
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
