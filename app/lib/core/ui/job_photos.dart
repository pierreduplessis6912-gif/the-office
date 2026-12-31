// Photos on a job (docs/decisions/job-photos.md): before, during and after, each with its own camera button. A photo is kept with the job as soon as it is taken; it opens full size and can be taken off again. Pierre, 2026-12-30: "There is nowhere to take before, during and after fotos on a job".
import 'package:flutter/material.dart';

import '../../data/approvable.dart';
import '../../data/job_photos.dart';
import '../../engine/assistant_panel.dart' show EngineCaptureFile;
import '../../engine/engine_api.dart';
import '../office_theme.dart';
import 'evidence_photos.dart';
import 'kept_file.dart';

class JobPhotos extends StatefulWidget {
  const JobPhotos({super.key, required this.api, required this.jobId, required this.photos, required this.open, this.onChanged});
  final EngineApi api;
  final int jobId;
  final List<JobPhoto> photos;

  /// Photos can still be added: the job is not cancelled.
  final bool open;
  final VoidCallback? onChanged;

  @override
  State<JobPhotos> createState() => _JobPhotosState();
}

class _JobPhotosState extends State<JobPhotos> {
  JobPhase? _busy;
  JobPhase _of = JobPhase.before;
  String? _problem;
  static const TextStyle _quiet = TextStyle(fontSize: 14, color: OfficeColors.quiet);

  @override
  void initState() {
    super.initState();
    _of = _likely;
  }

  /// Where the last photo stopped: the next one is most likely of the same.
  JobPhase get _likely => widget.photos.isEmpty ? JobPhase.before : widget.photos.map((p) => p.of).reduce((a, b) => a.index > b.index ? a : b);

  Future<String?> _keep(EngineCaptureFile f, JobPhase of) async {
    final kept = await widget.api.captureImage(f.bytes, kind: 'photo', intent: 'evidence', idempotencyKey: 'job-${widget.jobId}-${DateTime.now().microsecondsSinceEpoch}', filename: f.filename, contentType: f.contentType), k = kept.body, id = kept.status == 200 && k is Map ? k['captureId'] : null;
    if (id is! int) return k is Map && k['message'] is String ? k['message'] as String : 'The photo could not be sent. Try again.';
    return _say(<String, Object?>{'jobId': widget.jobId, 'photoId': id, 'of': of.name}, 'The photo could not be kept. Try again.');
  }

  Future<String?> _say(Map<String, Object?> body, String failed) async {
    final r = await (widget.api as JobPhotoApi).jobPhoto(body), b = r.body;
    return r.status == 200 ? null : b is Map && b['message'] is String ? b['message'] as String : failed;
  }

  Future<void> _do(JobPhase of, Future<String?> Function() act) async {
    if (_busy != null) return;
    setState(() {
      _busy = of;
      _problem = null;
    });
    String? why = 'The photo could not be sent. Try again when there is signal.';
    try {
      why = await act();
    } catch (_) {/* said below */}
    if (!mounted) return;
    setState(() {
      _busy = null;
      _problem = why;
    });
    if (why == null) widget.onChanged?.call();
  }

  Future<void> _add(bool camera) async {
    final of = _of, file = await pickEvidence(camera);
    if (file != null && mounted) await _do(of, () => _keep(file, of));
  }

  Future<void> _open(JobPhoto p) => Navigator.of(context).push(MaterialPageRoute<void>(
        builder: (c) => Scaffold(
          appBar: AppBar(title: Text(phaseWords[p.of]!), actions: [
            if (widget.open)
              IconButton(
                key: const Key('job-photo-off'),
                tooltip: 'Take this photo off the job',
                icon: const Icon(Icons.delete_outline),
                onPressed: () async {
                  final sure = await showDialog<bool>(context: c, builder: (d) => AlertDialog(title: const Text('Take this photo off the job?'), actions: [TextButton(onPressed: () => Navigator.of(d).pop(false), child: const Text('Keep it')), TextButton(key: const Key('job-photo-off-yes'), onPressed: () => Navigator.of(d).pop(true), child: const Text('Take it off'))]));
                  if (sure != true || !c.mounted) return;
                  Navigator.of(c).pop();
                  await _do(p.of, () => _say(<String, Object?>{'jobId': widget.jobId, 'photoId': p.photoId, 'remove': true}, 'It could not be taken off. Try again.'));
                },
              ),
          ]),
          body: KeptFile(whole: true, load: () => (widget.api as HeldEdits).evidencePhoto(p.photoId)),
        ),
      ));

  @override
  Widget build(BuildContext context) {
    if (widget.api is! JobPhotoApi || widget.api is! HeldEdits) return const SizedBox.shrink();
    final mine = widget.photos.where((p) => p.of == _of).toList();
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      Wrap(spacing: 8, runSpacing: 4, children: [
        for (final w in JobPhase.values)
          ChoiceChip(
            key: Key('job-photos-${w.name}'),
            label: Text(() {
              final n = widget.photos.where((p) => p.of == w).length;
              return n == 0 ? phaseWords[w]! : '${phaseWords[w]} $n';
            }()),
            selected: _of == w,
            onSelected: (_) => setState(() => _of = w),
          ),
      ]),
      const SizedBox(height: 10),
      if (mine.isEmpty) Text(switch (_of) { JobPhase.before => 'No photos from before the work.', JobPhase.during => 'No photos of the work under way.', JobPhase.after => 'No photos of the finished work.' }, style: _quiet),
      if (mine.isNotEmpty)
        Wrap(spacing: 8, runSpacing: 8, children: [
          for (final p in mine)
            Semantics(
              button: true,
              label: 'Open the photo, ${phaseWords[p.of]!.toLowerCase()} the work',
              child: InkWell(
                key: Key('job-photo-${p.photoId}'),
                onTap: () => _open(p),
                child: ClipRRect(borderRadius: BorderRadius.circular(12), child: SizedBox(width: 96, height: 96, child: KeptFile(key: ValueKey<int>(p.photoId), load: () => (widget.api as HeldEdits).evidencePhoto(p.photoId)))),
              ),
            ),
        ]),
      if (_problem != null) Padding(padding: const EdgeInsets.only(top: 8), child: Text(_problem!, key: const Key('job-photo-problem'), style: const TextStyle(color: OfficeColors.care))),
      if (widget.open)
        Padding(
          padding: const EdgeInsets.only(top: 8),
          child: _busy != null
              ? const Padding(padding: EdgeInsets.symmetric(vertical: 12), child: Text('One moment…', style: _quiet))
              : Wrap(spacing: 4, crossAxisAlignment: WrapCrossAlignment.center, children: [
                  OutlinedButton.icon(key: const Key('job-photo-take'), onPressed: () => _add(true), icon: const Icon(Icons.photo_camera_outlined, size: 18), label: Text('Take a photo ${phaseWords[_of]!.toLowerCase()}')),
                  TextButton(key: const Key('job-photo-choose'), onPressed: () => _add(false), child: const Text('Choose one')),
                ]),
        ),
    ]);
  }
}
