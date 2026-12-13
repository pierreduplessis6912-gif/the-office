// What page the person is looking at, so the small orb can ask about it (docs/decisions/app-architecture.md, "orb above navigator with page tags"). A page wraps itself in PageTag; the orb reads the newest tag. A page that is not tagged has no orb. No network, no storage: a list of what is open right now.
import 'package:flutter/widgets.dart';

/// One tagged page: what kind of thing it shows, which one, and the words for it.
class PageInfo {
  final String kind;
  final int? id;
  final String label;
  const PageInfo(this.kind, this.id, this.label);
}

/// The tags of the pages open now, oldest first; the last is the one on top.
class PageScopeRegistry extends ChangeNotifier {
  final List<_Entry> _open = <_Entry>[];
  bool _disposed = false;

  @override
  void dispose() {
    _disposed = true;
    super.dispose();
  }

  void _changed() {
    if (!_disposed) notifyListeners();
  }

  PageInfo? get current => _open.isEmpty ? null : _open.last.info;
  int get depth => _open.length;

  Object add(PageInfo info) {
    final e = _Entry(info);
    _open.add(e);
    _changed();
    return e;
  }

  void update(Object token, PageInfo info) {
    final i = _open.indexWhere((e) => identical(e, token));
    if (i < 0) return;
    _open[i].info = info;
    _changed();
  }

  void remove(Object token) {
    _open.removeWhere((e) => identical(e, token));
    _changed();
  }
}

class _Entry {
  PageInfo info;
  _Entry(this.info);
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
  final Widget child;
  const PageTag({super.key, required this.kind, this.id, required this.label, required this.child});

  @override
  State<PageTag> createState() => _PageTagState();
}

class _PageTagState extends State<PageTag> {
  PageScopeRegistry? _registry;
  Object? _token;

  PageInfo get _info => PageInfo(widget.kind, widget.id, widget.label);

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    final found = PageScopeHost.of(context);
    if (identical(found, _registry)) return;
    _unregister();
    _registry = found;
    // Registering notifies listeners, which must not happen while the tree is being built.
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted || _registry == null || _token != null) return;
      _token = _registry!.add(_info);
    });
  }

  @override
  void didUpdateWidget(PageTag old) {
    super.didUpdateWidget(old);
    final t = _token;
    if (t != null && (old.kind != widget.kind || old.id != widget.id || old.label != widget.label)) {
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
