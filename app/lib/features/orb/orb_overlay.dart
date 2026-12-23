// The small orb on every tagged inner page (docs/decisions/ui-target.md, "small orb"; app-architecture.md, "orb above navigator"). Tap it and a panel says what page the question is about and offers the questions that page can answer; an answer is drawn as figures with the records behind each (tap a line to open them), the owner can switch between views (with labour, materials only), and what the answer did not factor in is stated. No microphone yet: the questions are tapped, not spoken. Facts only; nothing is recorded.
import 'package:flutter/material.dart';

import '../../core/office_theme.dart';
import '../../core/orb_answer.dart';
import '../../core/page_scope.dart';
import '../../core/ui/approval_here.dart';
import '../../core/unprompted.dart';
import '../../accessibility.dart' show reducedMotion;

const Color _orbRed = OfficeColors.orb;
const Color _ink = OfficeColors.ink;
const Color _quiet = OfficeColors.quiet;

/// The words for the scope line: "Asking about Invoice #1".
String askingAbout(PageInfo page) => 'Asking about ${page.label}';

/// Wraps the navigator. Put it in MaterialApp.builder: it owns the registry, so every page below can tag itself.
class OrbOverlay extends StatefulWidget {
  final Widget child;
  final EmberHub? hub;
  final DateTime Function() clock;
  OrbOverlay({super.key, required this.child, this.hub, DateTime Function()? clock}) : clock = clock ?? DateTime.now;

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

  final PageScopeRegistry _registry = PageScopeRegistry();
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
    _forPage = pageKey;
    _asked = null;
    _answer = null;
    _loading = false;
    _failed = false;
    _view = 0;
    _opened.clear();
    _last = null;
    _lastAt = null;
  }

  final TextEditingController _typed = TextEditingController();
  String? _last;          // the capability that answered the last question on this page
  DateTime? _lastAt;

  Future<void> _ask(PageInfo page, String sentence) async {
    final ask = page.ask;
    if (ask == null || sentence.trim().isEmpty) return;
    final key = '${page.kind}/${page.id}';
    final q = sentence;
    setState(() { _asked = q; _answer = null; _loading = true; _failed = false; _view = 0; _opened.clear(); });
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
  void dispose() {
    _typed.dispose();
    _redraw.dispose();
    _registry.dispose();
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
      Text(askingAbout(page), key: const Key('orb-scope'), style: const TextStyle(color: _ink, fontWeight: FontWeight.w600)),
      const SizedBox(height: 8),
      if (page.ask == null)
        const Text('Talking to the orb is not connected yet. Nothing is listened to and nothing is recorded.', key: Key('orb-stub-note'), style: grey)
      else ...[
        for (final q in page.questions)
          Padding(
            padding: const EdgeInsets.only(bottom: 6),
            child: OutlinedButton(key: Key('orb-q-${q.id}'), onPressed: _loading ? null : () => _ask(page, q.sentence), child: Align(alignment: Alignment.centerLeft, child: Text(q.label))),
          ),
        Row(children: [
          Expanded(child: TextField(key: const Key('orb-typed'), controller: _typed, enabled: !_loading, textInputAction: TextInputAction.send, onSubmitted: (s) { _ask(page, s); _typed.clear(); }, decoration: const InputDecoration(hintText: 'Ask about this, or anything in the business', isDense: true))),
          IconButton(key: const Key('orb-send'), onPressed: _loading ? null : () { _ask(page, _typed.text); _typed.clear(); }, icon: const Icon(Icons.arrow_upward, size: 20)),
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
      for (final w in a.approvals) Padding(padding: const EdgeInsets.only(top: 8), child: ApprovalHere(key: ValueKey('here-${w.actionId}'), approvable: w)),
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
    ]);
    return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      Padding(
        padding: const EdgeInsets.symmetric(vertical: 4),
        child: has ? InkWell(key: Key('orb-row-$key'), onTap: () => setState(() { open ? _opened.remove(key) : _opened.add(key); }), child: line) : line,
      ),
      if (open)
        for (final c in r.sources)
          Padding(
            padding: const EdgeInsets.only(left: 18, bottom: 2),
            child: Row(children: [
              Expanded(child: Text(c.label, style: const TextStyle(color: _quiet, fontSize: 12))),
              if (c.value.isNotEmpty) Text(c.value, style: const TextStyle(color: _quiet, fontSize: 12)),
            ]),
          ),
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
    final pageKey = '${page.kind}/${page.id}';
    if (_forPage != pageKey) _reset(pageKey);
    // never during input: with the keyboard up the orb steps out of the way entirely (it never covers what is being typed)
    final inputOpen = MediaQuery.of(context).viewInsets.bottom > 0;
    if (inputOpen) return const SizedBox.shrink();
    final e = _hub.offered;
    final glow = e != null && !_open && _hub.gate.allow(e, widget.clock(), inputOpen: false);
    if (glow && !_emberCounted) { _emberCounted = true; _hub.gate.shown(widget.clock()); }
    if (e == null) _emberCounted = false;
    return Positioned(
      right: 16,
      bottom: 16,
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
                  constraints: BoxConstraints(maxHeight: MediaQuery.of(context).size.height * 0.6),
                  margin: const EdgeInsets.only(bottom: 10),
                  padding: const EdgeInsets.all(14),
                  decoration: BoxDecoration(color: OfficeColors.paper, borderRadius: BorderRadius.circular(20), border: Border.all(color: OfficeColors.line), boxShadow: const [BoxShadow(color: Color(0x1F2B2623), blurRadius: 24, offset: Offset(0, 8))]),
                  child: SingleChildScrollView(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [if (e != null && _emberCounted) _emberLine(e), _panel(page)])),
                ),
              Semantics(
                button: true,
                label: _open ? 'Close the orb' : 'Ask about ${page.label}',
                child: GestureDetector(
                  key: const Key('orb-button'),
                  onTap: () => setState(() => _open = !_open),
                  child: Container(
                    width: 56,
                    height: 56,
                    key: glow ? const Key('orb-ember') : null,
                    decoration: BoxDecoration(shape: BoxShape.circle, color: _orbRed, boxShadow: <BoxShadow>[BoxShadow(color: Color(glow ? 0xAAC0452B : 0x55C0452B), blurRadius: glow && !reducedMotion(context) ? 26 : 14)]),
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
