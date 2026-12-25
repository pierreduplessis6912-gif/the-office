// Take the photo of every page, then approve or correct what it is and where it belongs (docs/decisions/papers.md): one button, wherever it stands. On an order or a job it sends that place along, so the card opens with it filled in. Nothing is recorded until
// the card is approved.
import 'package:flutter/material.dart';

import '../../data/approvable.dart';
import '../../data/papers.dart';
import '../../engine/assistant_panel.dart' show EngineCaptureFile;
import '../../engine/engine_api.dart';
import '../office_theme.dart';
import 'approval_here.dart';
import 'evidence_photos.dart';
import 'paper_pages.dart';

class PaperButton extends StatefulWidget {
  const PaperButton({super.key, required this.api, this.place, this.onDone, this.words = 'Photograph a paper', this.choose = 'Choose a photo or PDF', this.reading = 'Reading the paper…'});
  final EngineApi api;

  final String words, choose, reading;

  /// "order:3" or "job:7", or "people:supplier" from a list of people; null when it is not taken from a record's page.
  final String? place;

  /// After a card was approved.
  final VoidCallback? onDone;

  @override
  State<PaperButton> createState() => _PaperButtonState();
}

/// Sends something that becomes a paper's card, and opens that card. Shared by every way in.
mixin _Files<T extends StatefulWidget> on State<T> {
  bool _reading = false;
  String? _said;

  /// What did not get through, kept with its pages and its key: sending it again can never file it twice.
  VoidCallback? _again;

  Future<void> _file(EngineApi api, Future<EngineResponse> Function() send, VoidCallback? onDone) async {
    if (_reading) return;
    setState(() {
      _reading = true;
      _said = null;
      _again = null;
    });
    String? said;
    VoidCallback? again;
    var kept = false;
    int? held;
    try {
      final r = await send();
      final body = r.body;
      final id = r.status == 200 && body is Map && body['status'] == 'held' ? body['actionId'] : null;
      final words = body is Map ? body['message'] : null;
      if (id is int) {
        held = id;
      } else {
        kept = r.status == 200 && body is Map && body['status'] == 'kept';
        said = words is String && words.isNotEmpty ? words : 'The paper could not be sent. Try again.';
      }
    } catch (_) {
      // it may have arrived all the same: its card would then be waiting
      said = 'The Office did not answer in time. Your photos are still here: send them again, and it will not be filed twice.';
      again = () => _file(api, send, onDone);
    }
    if (!mounted) return;
    setState(() {
      _reading = false;
      _said = said;
      _again = again;
    });
    if (kept) onDone?.call();
    if (held == null) return;
    final sent = await decideHere(context, api, held);
    if (!mounted) return;
    setState(() => _said = sent.said);
    if (sent.approved) onDone?.call();
  }

  Widget _words() => _said == null ? const SizedBox.shrink() : Padding(padding: const EdgeInsets.only(top: 6), child: Column(crossAxisAlignment: CrossAxisAlignment.start, mainAxisSize: MainAxisSize.min, children: [
        Text(_said!, key: const Key('paper-said'), style: const TextStyle(color: OfficeColors.quiet)),
        if (_again != null) TextButton(key: const Key('paper-again'), onPressed: _reading ? null : _again, child: const Text('Send it again')),
      ]));
}

class _PaperButtonState extends State<PaperButton> with _Files<PaperButton> {
  Future<void> _take(bool camera) async {
    final engine = widget.api;
    if (_reading || engine is! PapersApi) return;
    final one = camera ? await pickEvidence(true) : null;
    final start = camera ? <EngineCaptureFile>[if (one != null) one] : await pickPaperFiles();
    if (start.isEmpty || !mounted) return;
    final paper = await showPaperPages(context, start);
    if (paper == null || !mounted) return;
    final key = 'paper-${DateTime.now().microsecondsSinceEpoch}';
    await _file(engine, () => (engine as PapersApi).sendPaper(paper.pages, idempotencyKey: key, place: widget.place, note: paper.note), widget.onDone);
  }

  @override
  Widget build(BuildContext context) {
    if (widget.api is! PapersApi || widget.api is! HeldEdits) return const SizedBox.shrink();
    return Column(crossAxisAlignment: CrossAxisAlignment.start, mainAxisSize: MainAxisSize.min, children: [
      Wrap(spacing: 8, crossAxisAlignment: WrapCrossAlignment.center, children: [
        OutlinedButton.icon(
          key: const Key('paper-take'),
          onPressed: _reading ? null : () => _take(true),
          icon: const Icon(Icons.photo_camera_outlined),
          label: Text(_reading ? widget.reading : widget.words),
        ),
        if (!_reading) TextButton(key: const Key('paper-choose'), onPressed: () => _take(false), child: Text(widget.choose)),
      ]),
      _words(),
    ]);
  }
}

/// Photographs a page of a paper that was already approved: it is kept with the paper and changes no figure.
class AddPaperPage extends StatefulWidget {
  const AddPaperPage({super.key, required this.api, required this.paperId, this.onDone});
  final EngineApi api;
  final int paperId;
  final VoidCallback? onDone;

  @override
  State<AddPaperPage> createState() => _AddPaperPageState();
}

class _AddPaperPageState extends State<AddPaperPage> with _Files<AddPaperPage> {
  Future<void> _take() async {
    final engine = widget.api;
    if (engine is! PapersApi) return;
    final file = await pickEvidence(true);
    if (file == null || !mounted) return;
    final key = 'later-${widget.paperId}-${DateTime.now().microsecondsSinceEpoch}';
    await _file(engine, () => (engine as PapersApi).sendPaper(<EngineCaptureFile>[file], idempotencyKey: key, paper: widget.paperId), widget.onDone);
  }

  @override
  Widget build(BuildContext context) => widget.api is! PapersApi
      ? const SizedBox.shrink()
      : Column(crossAxisAlignment: CrossAxisAlignment.start, mainAxisSize: MainAxisSize.min, children: [
          TextButton(key: Key('paper-later-${widget.paperId}'), onPressed: _reading ? null : _take, child: Text(_reading ? 'Sending the page…' : 'Add a page')),
          _words(),
        ]);
}

/// Files something that came with a message as a paper, because the person says so.
class FileMessagePaper extends StatefulWidget {
  const FileMessagePaper({super.key, required this.api, required this.messageId, this.file});
  final EngineApi api;
  final int messageId;
  final int? file;

  @override
  State<FileMessagePaper> createState() => _FileMessagePaperState();
}

class _FileMessagePaperState extends State<FileMessagePaper> with _Files<FileMessagePaper> {
  @override
  Widget build(BuildContext context) {
    final engine = widget.api;
    if (engine is! PapersApi || engine is! HeldEdits) return const SizedBox.shrink();
    return Column(mainAxisSize: MainAxisSize.min, children: [
      SizedBox(
        width: double.infinity,
        child: FilledButton(
          key: const Key('message-paper'),
          onPressed: _reading ? null : () => _file(engine, () => (engine as PapersApi).fileMessage(widget.messageId, file: widget.file), null),
          child: Text(_reading ? 'Reading the paper…' : 'File this as a paper'),
        ),
      ),
      _words(),
    ]);
  }
}

/// The papers of one job, with the button to add one: it reads them itself, so a new one shows as soon as it is approved.
class PaperShelf extends StatefulWidget {
  const PaperShelf({super.key, required this.api, required this.jobId});
  final EngineApi api;
  final int jobId;

  @override
  State<PaperShelf> createState() => _PaperShelfState();
}

class _PaperShelfState extends State<PaperShelf> {
  List<int> _photos = const <int>[];

  @override
  void initState() {
    super.initState();
    _read();
  }

  Future<void> _read() async {
    final engine = widget.api;
    if (engine is! PapersApi) return;
    List<KeptPaper>? all;
    try {
      final r = await (engine as PapersApi).papers();
      all = parsePapers(r.status, r.body);
    } catch (_) {
      all = null;
    }
    if (!mounted || all == null) return;
    final mine = <int>[for (final p in all) if (p.jobIds.contains(widget.jobId)) ...p.photos];
    setState(() => _photos = mine);
  }

  @override
  Widget build(BuildContext context) {
    final engine = widget.api;
    return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      PaperButton(api: engine, place: 'job:${widget.jobId}', onDone: _read),
      if (_photos.isNotEmpty && engine is HeldEdits) EvidencePhotos(photos: _photos, engine: engine as HeldEdits),
    ]);
  }
}
