// Papers: every slip, bill, delivery note and other paper that was photographed, newest first, each opening the record it belongs to; and the button to photograph another (docs/decisions/papers.md).
import 'package:flutter/material.dart';

import '../../data/approvable.dart';
import '../../data/papers.dart';
import '../../engine/engine_api.dart';
import '../office_theme.dart';
import '../page_scope.dart';
import 'crumb.dart';
import 'drill_sheet.dart';
import 'evidence_photos.dart';
import 'paper_button.dart';
import 'paper_pages.dart' show mostPages;

class PapersPage extends StatefulWidget {
  const PapersPage({super.key, required this.api, required this.onOpen, this.only});

  /// Shows just this paper, when it was opened from a list of records.
  final int? only;
  final EngineApi api;

  /// Opens the record a paper belongs to.
  final void Function(String kind, int id) onOpen;

  @override
  State<PapersPage> createState() => _PapersPageState();
}

class _PapersPageState extends State<PapersPage> {
  List<KeptPaper>? _papers;
  bool _loading = true;

  @override
  void initState() {
    super.initState();
    _read();
  }

  Future<void> _read() async {
    final engine = widget.api;
    List<KeptPaper>? now;
    if (engine is PapersApi) {
      try {
        final r = await (engine as PapersApi).papers();
        now = parsePapers(r.status, r.body);
      } catch (_) {
        now = null;
      }
    }
    if (!mounted) return;
    setState(() {
      _papers = widget.only == null ? now : now?.where((p) => p.id == widget.only).toList();
      _loading = false;
    });
  }

  Widget _row(KeptPaper p) {
    final engine = widget.api;
    final home = p.home;
    final under = <String>[if (p.date.isNotEmpty) p.date, if (p.number.isNotEmpty) p.number].join(' · ');
    return Container(
      key: Key('paper-${p.id}'),
      padding: const EdgeInsets.symmetric(vertical: 12),
      decoration: const BoxDecoration(border: Border(bottom: BorderSide(color: OfficeColors.line, width: 0.8))),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text(p.title, style: const TextStyle(fontSize: 16, color: OfficeColors.ink)),
        if (under.isNotEmpty) Padding(padding: const EdgeInsets.only(top: 3), child: Text(under, style: const TextStyle(fontSize: 13, color: OfficeColors.quiet))),
        if (engine is HeldEdits) EvidencePhotos(photos: p.photos, engine: engine as HeldEdits),
        if (p.pages < mostPages) AddPaperPage(api: engine, paperId: p.id, onDone: _read),
        if (home != null) DrillAction('Open where it belongs', onTap: () => widget.onOpen(home.$1, home.$2)),
      ]),
    );
  }

  @override
  Widget build(BuildContext context) {
    final papers = _papers;
    return PageTag.room('papers', label: 'the papers', child: Scaffold(
      backgroundColor: OfficeColors.daylight,
      body: SafeArea(
        child: ListView(padding: const EdgeInsets.fromLTRB(20, 12, 20, 88), children: [
          Crumb(path: const <String>['Everything', 'Papers'], onBack: (_) => Navigator.of(context).maybePop()),
          const SizedBox(height: 18),
          if (widget.only == null) PaperButton(api: widget.api, onDone: _read),
          const SizedBox(height: 14),
          if (_loading)
            const Text('One moment…', style: TextStyle(color: OfficeColors.quiet))
          else if (papers == null)
            const Text('The papers could not be read. Try again in a moment.', key: Key('papers-problem'), style: TextStyle(color: OfficeColors.quiet))
          else if (papers.isEmpty)
            const Text('No papers yet. Photograph a slip, a bill or a delivery note, and approve what it is and where it belongs.', key: Key('papers-empty'), style: TextStyle(color: OfficeColors.quiet, height: 1.4))
          else
            for (final p in papers) _row(p),
        ]),
      ),
    ));
  }
}
