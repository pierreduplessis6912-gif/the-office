// A picture was taken of the app: "Something wrong here? Report it" (docs/decisions/reliability.md, "A fault, reported by a person"). Most pictures are only to share, so it is one quiet bar that goes away by itself. The app draws its own picture of the page at that moment: it never looks among the person's photos.
import 'dart:async';
import 'dart:typed_data';
import 'dart:ui' as ui;

import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';

import '../../core/office_theme.dart';
import '../../core/page_scope.dart';
import '../../data/fault_report.dart';
import '../../data/screen_taken.dart';
import 'fault_page.dart';

class FaultCatcher extends StatefulWidget {
  const FaultCatcher({super.key, required this.pages, required this.api, required this.child, this.taken = const ScreenTaken(), this.stays = const Duration(seconds: 9)});
  final PageScopeRegistry pages;

  /// Where a report goes; null while nobody is signed in.
  final FaultsApi? Function() api;
  final Widget child;
  final ScreenTaken taken;
  final Duration stays;

  @override
  State<FaultCatcher> createState() => _FaultCatcherState();
}

class _FaultCatcherState extends State<FaultCatcher> {
  final GlobalKey _all = GlobalKey();
  Uint8List? _picture;
  String? _page;
  Map<String, Object?> _facts = const <String, Object?>{};
  bool _shown = false;
  Timer? _away;

  @override
  void initState() {
    super.initState();
    widget.taken.listen(_taken);
    widget.pages.addListener(_moved);
  }

  @override
  void dispose() {
    widget.taken.stop();
    widget.pages.removeListener(_moved);
    _away?.cancel();
    super.dispose();
  }

  String? get _name => widget.pages.atHome ? 'Today' : widget.pages.current?.onScreen;

  void _moved() {
    final name = _name;
    if (name != null) LastSteps.instance.page(name);
  }

  Future<void> _taken() async {
    if (widget.api() == null || _shown) return;
    final page = _name, facts = LastSteps.instance.facts(page);
    Uint8List? png;
    try {
      final image = await (_all.currentContext!.findRenderObject()! as RenderRepaintBoundary).toImage(pixelRatio: 1.5);
      png = (await image.toByteData(format: ui.ImageByteFormat.png))?.buffer.asUint8List();
      image.dispose();
    } catch (_) {}   // the words alone are still worth sending
    if (!mounted) return;
    setState(() {
      _picture = png;
      _page = page;
      _facts = facts;
      _shown = true;
    });
    _away?.cancel();
    _away = Timer(widget.stays, _hide);
  }

  void _hide() {
    _away?.cancel();
    if (mounted) setState(() => _shown = false);
  }

  void _report() {
    final api = widget.api(), nav = widget.pages.navigator;
    _hide();
    if (api == null || nav == null) return;
    unawaited(nav.push(MaterialPageRoute<void>(builder: (_) => FaultPage(api: api, page: _page, facts: _facts, picture: _picture, speech: widget.pages.house?.speech))));
  }

  @override
  Widget build(BuildContext context) => Stack(textDirection: TextDirection.ltr, children: [
        Positioned.fill(child: RepaintBoundary(key: _all, child: widget.child)),
        if (_shown)
          Positioned(
            left: 16,
            right: 16,
            bottom: MediaQuery.paddingOf(context).bottom + 92,
            child: Directionality(
              textDirection: TextDirection.ltr,
              child: Material(
                key: const Key('fault-bar'),
                color: OfficeColors.ink,
                borderRadius: BorderRadius.circular(18),
                elevation: 6,
                child: Padding(
                  padding: const EdgeInsets.fromLTRB(18, 4, 4, 4),
                  child: Row(children: [
                    const Expanded(child: Text('Something wrong here?', style: TextStyle(color: OfficeColors.paper, fontSize: 15))),
                    TextButton(key: const Key('fault-report'), onPressed: _report, child: const Text('Report it', style: TextStyle(color: OfficeColors.paper, fontWeight: FontWeight.w600))),
                    Semantics(button: true, label: 'Close', child: InkResponse(key: const Key('fault-close'), onTap: _hide, child: const SizedBox(width: 44, height: 48, child: Icon(Icons.close, size: 18, color: OfficeColors.paper)))),
                  ]),
                ),
              ),
            ),
          ),
      ]);
}
