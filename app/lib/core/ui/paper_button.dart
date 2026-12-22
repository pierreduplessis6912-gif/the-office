// Take the photo, then approve or correct what it is and where it belongs (docs/decisions/papers.md): one button, wherever it stands. On an order or a job it sends that place along, so the card opens with it filled in. Nothing is recorded until
// the card is approved.
import 'package:flutter/material.dart';

import '../../data/approvable.dart';
import '../../data/papers.dart';
import '../../engine/engine_api.dart';
import '../office_theme.dart';
import 'approval_here.dart';
import 'evidence_photos.dart';

class PaperButton extends StatefulWidget {
  const PaperButton({super.key, required this.api, this.place, this.onDone});
  final EngineApi api;

  /// "order:3" or "job:7"; null when it is not taken from a record's page.
  final String? place;

  /// After a card was approved.
  final VoidCallback? onDone;

  @override
  State<PaperButton> createState() => _PaperButtonState();
}

class _PaperButtonState extends State<PaperButton> {
  bool _reading = false;
  String? _said;

  Future<void> _take(bool camera) async {
    final engine = widget.api;
    if (_reading || engine is! PapersApi) return;
    final file = await pickEvidence(camera);
    if (file == null || !mounted) return;
    setState(() {
      _reading = true;
      _said = null;
    });
    String? problem;
    int? held;
    try {
      final r = await (engine as PapersApi).sendPaper(file.bytes, idempotencyKey: 'paper-${DateTime.now().microsecondsSinceEpoch}', place: widget.place, filename: file.filename, contentType: file.contentType);
      final body = r.body;
      final id = r.status == 200 && body is Map && body['status'] == 'held' ? body['actionId'] : null;
      final said = body is Map ? body['message'] : null;
      if (id is int) {
        held = id;
      } else {
        problem = said is String && said.isNotEmpty ? said : 'The photo could not be sent. Try again.';
      }
    } catch (_) {
      // the photo may have arrived all the same: its card would then be waiting
      problem = 'The Office did not answer in time. If the photo arrived, its card is waiting under Approve on Home.';
    }
    if (!mounted) return;
    setState(() {
      _reading = false;
      _said = problem;
    });
    if (held == null) return;
    final sent = await decideHere(context, widget.api, held);
    if (!mounted) return;
    setState(() => _said = sent.said);
    if (sent.approved) widget.onDone?.call();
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
          label: Text(_reading ? 'Reading the paper…' : 'Photograph a paper'),
        ),
        if (!_reading) TextButton(key: const Key('paper-choose'), onPressed: () => _take(false), child: const Text('Choose a photo')),
      ]),
      if (_said != null) Padding(padding: const EdgeInsets.only(top: 6), child: Text(_said!, key: const Key('paper-said'), style: const TextStyle(color: OfficeColors.quiet))),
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
    final mine = <int>[for (final p in all) if (p.jobId == widget.jobId) ...p.photos];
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
