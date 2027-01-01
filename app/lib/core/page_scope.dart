// What page the person is looking at, so the small orb can ask about it (docs/decisions/app-architecture.md, "orb above navigator with page tags"). The orb is on every page above Home (docs/decisions/orb-everywhere.md): a page wraps itself in PageTag to say what it is, and a page that says nothing still has the orb, asking about the business. No network, no storage: a list of what is open right now.
import 'package:flutter/foundation.dart' show mapEquals;
import 'package:flutter/widgets.dart';

import '../data/speech_input.dart';
import 'orb_answer.dart';
import 'voice_mode.dart';

/// One tagged page: what kind of thing it shows, which one, and the words for it.
class PageInfo {
  final String kind;
  final int? id;
  final String label;

  /// What the engine is told about where the person is ({kind, id}, or {kind: room, key, open, text}); null when only the business is meant.
  final Map<String, Object?>? scope;

  /// What the orb offers to answer here, and how. Without a way of its own the page is asked about through the orb's own way (OrbHouse).
  final List<OrbQuestion> questions;
  final OrbAsk? ask;

  /// True while a decision is on the screen: the orb steps aside so it never covers Approve.
  final bool quiet;
  const PageInfo(this.kind, this.id, this.label, {this.questions = const <OrbQuestion>[], this.ask, this.quiet = false, this.scope});

  /// The page of nothing in particular: a form, a notice. The orb is there all the same.
  static const PageInfo business = PageInfo('business', null, 'the business');

  /// What stands above the page, as a person would name it: "Rooms", "Settings", "Invoice 17". Null for the page of nothing in particular.
  String? get onScreen {
    if (id == null && kind == business.kind) return null;
    final s = label == 'everything' ? 'Rooms' : label.startsWith('the ') ? label.substring(4) : label;
    return s.isEmpty ? null : '${s[0].toUpperCase()}${s.substring(1)}';
  }

  /// Which page this is, so an answer is never left standing on another one.
  String get at => '$kind/$id/${scope?['key'] ?? ''}';
}

/// What the orb can do anywhere once somebody is signed in: ask, listen, open the record an answer is about, and print. Given by the app's joining file (live_home.dart).
class OrbHouse {
  const OrbHouse({required this.ask, this.speech, this.voice, this.open, this.print, this.send, this.go});
  final OrbAsk Function(PageInfo page) ask;
  final SpeechInput? speech;

  /// Voice mode, shared with the big orb; null where the phone has no voice.
  final VoiceMode? voice;
  final void Function(BuildContext context, AnswerRow row)? open;
  final void Function(BuildContext context, String ask)? print;
  final SendLetter? send;

  /// The page the person asked to be taken to.
  final GoDoor? go;
}

/// What the bar at the bottom of every page does (docs/decisions/orb-everywhere.md, "One bar"). Given by Home itself while somebody is signed in: without it there is no bar.
class BarWays {
  const BarWays({required this.today, required this.rooms, required this.speak, required this.type, required this.resting, this.find});
  final VoidCallback today, rooms;
  final VoidCallback? find;

  /// The orb and the keyboard while Home itself is on the screen; on any other page they belong to that page.
  final VoidCallback speak, type;

  /// False while Home listens, thinks or answers: its own large orb is there then.
  final bool Function() resting;
}

/// The tags of the pages open now, oldest first; the last is the one on top.
class PageScopeRegistry extends ChangeNotifier {
  final List<_Entry> _open = <_Entry>[];

  /// The pages on the navigator, bottom first, as OrbRoutes saw them. Empty when nothing watches the navigator: the newest tag then speaks for the screen.
  final List<Route<dynamic>> _routes = <Route<dynamic>>[];
  NavigatorState? navigator;
  OrbHouse? house;
  BarWays? _bar;
  BarWays? get bar => _bar;

  /// Set and changed by Home while the tree may be building, so the bar is told after the frame.
  set bar(BarWays? ways) {
    _bar = ways;
    barChanged();
  }

  void barChanged() {
    WidgetsBinding.instance
      ..addPostFrameCallback((_) => _changed())
      ..ensureVisualUpdate();
  }

  bool get barShown => _bar != null && _routes.isNotEmpty && (!atHome || _bar!.resting());

  /// A dialog or a sheet stands over the page: the bar waits with it.
  bool get covered => _routes.isNotEmpty && _routes.last is PopupRoute;
  bool _disposed = false;

  @override
  void dispose() {
    _disposed = true;
    super.dispose();
  }

  void _changed() {
    if (!_disposed) notifyListeners();
  }

  /// What the person is looking at, or null where the orb does not belong: Home (which is the orb), the sign-in, and a dialog or a sheet over a page.
  PageInfo? get current {
    if (_routes.isEmpty) return _open.lastOrNull?.info;
    for (var i = _routes.length - 1; i >= 0; i--) {
      final here = _routes[i];
      final own = _open.where((e) => identical(e.route, here)).lastOrNull;
      if (own != null) return own.info;
      if (i == 0 || here is PopupRoute) return null;
      // a card that unfolds over a page belongs to the page behind it
      if (here is PageRoute && !here.opaque) continue;
      return house == null ? null : PageInfo.business;
    }
    return null;
  }

  /// The navigator moves while the tree may be building, so the orb is told after the frame.
  void routes(void Function(List<Route<dynamic>> open) change) {
    change(_routes);
    WidgetsBinding.instance
      ..addPostFrameCallback((_) => _changed())
      ..ensureVisualUpdate();
  }

  int get depth => _open.length;
  bool get atHome => _routes.length == 1;
  int get pagesOpen => _routes.length;

  Object add(PageInfo info, [Route<dynamic>? route]) {
    final e = _Entry(info, route);
    _open.add(e);
    _changed();
    return e;
  }

  void update(Object token, PageInfo info, {bool notify = true}) {
    final i = _open.indexWhere((e) => identical(e, token));
    if (i < 0) return;
    _open[i].info = info;
    if (notify) _changed();
  }

  void remove(Object token) {
    _open.removeWhere((e) => identical(e, token));
    _changed();
  }
}

class _Entry {
  PageInfo info;
  final Route<dynamic>? route;
  _Entry(this.info, this.route);
}

/// Watches the navigator so that a page nobody tagged still has the orb. Put it in MaterialApp.navigatorObservers with the registry the overlay uses.
class OrbRoutes extends NavigatorObserver {
  OrbRoutes(this.pages);
  final PageScopeRegistry pages;

  @override
  void didPush(Route<dynamic> route, Route<dynamic>? previousRoute) {
    pages.navigator = navigator;
    pages.routes((open) => open.add(route));
  }

  @override
  void didPop(Route<dynamic> route, Route<dynamic>? previousRoute) => pages.routes((open) => open.remove(route));

  @override
  void didRemove(Route<dynamic> route, Route<dynamic>? previousRoute) => pages.routes((open) => open.remove(route));

  @override
  void didReplace({Route<dynamic>? newRoute, Route<dynamic>? oldRoute}) => pages.routes((open) {
        final i = oldRoute == null ? -1 : open.indexOf(oldRoute);
        if (i >= 0) open.removeAt(i);
        if (newRoute != null) open.insert(i < 0 ? open.length : i, newRoute);
      });
}

/// Puts a registry where every page below can find it. The orb overlay and the tags both look it up here.
class PageScopeHost extends InheritedWidget {
  final PageScopeRegistry registry;
  const PageScopeHost({super.key, required this.registry, required super.child});

  static PageScopeRegistry? of(BuildContext context) => context.getInheritedWidgetOfExactType<PageScopeHost>()?.registry;

  @override
  bool updateShouldNotify(PageScopeHost old) => !identical(old.registry, registry);
}

/// Wrap a page in this and the orb knows what it is about. With no host above it (a test, a page shown alone) it does nothing.
class PageTag extends StatefulWidget {
  final String kind;
  final int? id;
  final String label;
  final List<OrbQuestion> questions;
  final OrbAsk? ask;
  final bool quiet;
  final Map<String, Object?>? scope;
  final Widget child;
  const PageTag({super.key, required this.kind, this.id, required this.label, this.questions = const <OrbQuestion>[], this.ask, this.quiet = false, this.scope, required this.child});

  /// A room or a list: its short key (worker/src/engine/page-look.ts ROOMS), whether only what is open shows, and the words it is narrowed to.
  PageTag.room(String key, {Key? tag, required String label, bool open = false, String text = '', required Widget child})
      : this(key: tag, kind: 'room', label: label, scope: <String, Object?>{'kind': 'room', 'key': key, if (open) 'open': true, if (text.isNotEmpty) 'text': text}, child: child);

  /// One record: what kind the engine calls it, and its number.
  PageTag.record(String kind, int id, {Key? tag, required String label, required Widget child}) : this(key: tag, kind: kind, id: id, label: label, scope: <String, Object?>{'kind': kind, 'id': id}, child: child);


  @override
  State<PageTag> createState() => _PageTagState();
}

class _PageTagState extends State<PageTag> {
  PageScopeRegistry? _registry;
  Object? _token;

  PageInfo get _info => PageInfo(widget.kind, widget.id, widget.label, questions: widget.questions, ask: widget.ask, quiet: widget.quiet, scope: widget.scope);

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    final found = PageScopeHost.of(context);
    if (identical(found, _registry)) return;
    _unregister();
    _registry = found;
    final route = ModalRoute.of(context);
    // Registering notifies listeners, which must not happen while the tree is being built.
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted || _registry == null || _token != null) return;
      _token = _registry!.add(_info, route);
    });
  }

  @override
  void didUpdateWidget(PageTag old) {
    super.didUpdateWidget(old);
    final t = _token;
    if (t == null) return;
    // The page rebuilds often and hands in a fresh callback each time: keep the newest one, and tell the orb only when what the page is about has changed.
    final moved = old.kind != widget.kind || old.id != widget.id || old.label != widget.label || old.questions.length != widget.questions.length || !mapEquals(old.scope, widget.scope);
    _registry?.update(t, _info, notify: false);
    if (moved) {
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted && _token != null) _registry?.update(_token!, _info);
      });
    }
  }

  void _unregister() {
    final t = _token;
    if (t != null) _registry?.remove(t);
    _token = null;
  }

  @override
  void dispose() {
    final r = _registry;
    final t = _token;
    _token = null;
    if (r != null && t != null) {
      // Removing notifies; do it after the frame so a listener is not rebuilt mid-teardown.
      WidgetsBinding.instance.addPostFrameCallback((_) => r.remove(t));
    }
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => widget.child;
}
