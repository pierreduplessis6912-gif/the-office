// What a photo of a delivery shows, chosen before it is taken (docs/decisions/deliveries.md, section 5): the signed delivery note, or the damage to one line. The same buttons stand on the card that still waits and on the page of a delivery that was recorded.
import 'package:flutter/material.dart';

import '../../data/approvable.dart';
import '../../data/papers.dart' show PapersApi;
import '../../engine/assistant_panel.dart' show EngineCaptureFile;
import '../../engine/engine_api.dart';
import '../office_theme.dart';
import '../plain_words.dart';
import 'evidence_photos.dart';
import 'paper_button.dart';

typedef PhotoKind = ({String value, String label});

List<PhotoKind> photoKindsFrom(Object? v) => <PhotoKind>[
      if (v is List)
        for (final k in v)
          if (k is Map && k['value'] is String && k['label'] is String) (value: k['value'] as String, label: k['label'] as String),
    ];

/// Keeps a photo with a delivery that was already recorded.
abstract class DeliveryPhotoApi {
  /// POST /engine/deliveries/photo {documentId, photoId, of}.
  Future<EngineResponse> deliveryPhoto(Map<String, Object?> body);
}

class PhotoKinds extends StatelessWidget {
  const PhotoKinds({super.key, required this.kinds, required this.onAdd});
  final List<PhotoKind> kinds;
  final void Function(EngineCaptureFile file, String of) onAdd;

  Future<PhotoKind?> _which(BuildContext context, String title, List<PhotoKind> among) async {
    if (among.length == 1) return among.single;
    return showModalBottomSheet<PhotoKind>(
          context: context,
          isScrollControlled: true,
          builder: (c) => SafeArea(
            child: SingleChildScrollView(
              padding: const EdgeInsets.fromLTRB(20, 20, 20, 12),
              child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                Text(title, style: officeFigure(size: 20)),
                for (final k in among) ListTile(key: Key('photo-of-${k.value}'), contentPadding: EdgeInsets.zero, title: Text(plain(k.label)), onTap: () => Navigator.of(c).pop(k)),
              ]),
            ),
          ),
        );
  }

  Future<void> _take(BuildContext context, List<PhotoKind> among) async {
    final k = await _which(context, 'Damage to what?', among);
    if (k == null) return;
    final file = await pickEvidence(true);
    if (file != null) onAdd(file, k.value);
  }

  Future<void> _choose(BuildContext context) async {
    final file = await pickEvidence(false);
    if (file == null || !context.mounted) return;
    final k = await _which(context, 'What does it show?', kinds);
    if (k != null) onAdd(file, k.value);
  }

  @override
  Widget build(BuildContext context) {
    final signed = kinds.where((k) => k.value == 'signed').toList(), damage = kinds.where((k) => k.value != 'signed').toList();
    return Wrap(spacing: 8, runSpacing: 4, crossAxisAlignment: WrapCrossAlignment.center, children: [
      if (signed.isNotEmpty) OutlinedButton.icon(key: const Key('photo-signed'), onPressed: () => _take(context, signed), icon: const Icon(Icons.photo_camera_outlined, size: 18), label: const Text('Signed delivery note')),
      if (damage.isNotEmpty) OutlinedButton.icon(key: const Key('photo-damage'), onPressed: () => _take(context, damage), icon: const Icon(Icons.photo_camera_outlined, size: 18), label: const Text('Damage')),
      TextButton(key: const Key('photo-choose'), onPressed: () => _choose(context), child: const Text('Choose one from the phone')),
    ]);
  }
}

/// The photos of a delivery that was recorded, with a way to add the signed note, or damage that was only found when the box was opened.
class DeliveryPhotos extends StatefulWidget {
  const DeliveryPhotos({super.key, required this.api, required this.documentId, required this.rows, required this.kinds, this.onAdded});
  final EngineApi api;

  /// The goods receipt, or the order.
  final int documentId;

  /// As the record gives them: {photoId, on, label?}.
  final List<Map<String, Object?>> rows;
  final List<PhotoKind> kinds;
  final VoidCallback? onAdded;

  @override
  State<DeliveryPhotos> createState() => _DeliveryPhotosState();
}

class _DeliveryPhotosState extends State<DeliveryPhotos> {
  bool _busy = false;
  String? _problem;

  Future<void> _add(EngineCaptureFile f, String of) async {
    final api = widget.api;
    if (_busy || api is! DeliveryPhotoApi) return;
    setState(() {
      _busy = true;
      _problem = null;
    });
    String? why = 'The photo could not be sent. Try again.';
    try {
      final kept = await api.captureImage(f.bytes, kind: 'photo', intent: 'evidence', idempotencyKey: 'delivery-${widget.documentId}-${DateTime.now().microsecondsSinceEpoch}', filename: f.filename, contentType: f.contentType), k = kept.body;
      final id = kept.status == 200 && k is Map ? k['captureId'] : null;
      if (id is int) {
        final r = await (api as DeliveryPhotoApi).deliveryPhoto(<String, Object?>{'documentId': widget.documentId, 'photoId': id, 'of': of}), b = r.body;
        why = r.status == 200 ? null : b is Map && b['message'] is String ? b['message'] as String : why;
      } else if (k is Map && k['message'] is String) {
        why = k['message'] as String;
      }
    } catch (_) {/* said below */}
    if (!mounted) return;
    setState(() {
      _busy = false;
      _problem = why;
    });
    if (why == null) widget.onAdded?.call();
  }

  @override
  Widget build(BuildContext context) => EvidencePhotos(
        engine: widget.api as HeldEdits,
        photos: <int>[for (final r in widget.rows) if (r['photoId'] is int) r['photoId']! as int],
        labels: <int, String>{for (final r in widget.rows) if (r['photoId'] is int && r['label'] is String) r['photoId']! as int: r['label']! as String},
        kinds: widget.kinds,
        busy: _busy,
        problem: _problem,
        onAdd: widget.api is DeliveryPhotoApi ? (f, of) => _add(f, of ?? 'damage') : null,
      );
}

/// Asked when something came: read it from the delivery note, or take all of it as arrived. Both end on one card, where damage and photos are added. True when all of it came.
Future<bool> askWhatCame(BuildContext context, EngineApi api, int orderId) async {
  if (api is! PapersApi || api is! HeldEdits) return true;
  return await showModalBottomSheet<bool>(
        context: context,
        isScrollControlled: true,
        builder: (c) => SafeArea(
          child: SingleChildScrollView(
            padding: const EdgeInsets.fromLTRB(20, 22, 20, 16),
            child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              Text('What came?', style: officeFigure(size: 24)),
              const SizedBox(height: 14),
              FilledButton(key: const Key('came-all'), style: FilledButton.styleFrom(minimumSize: const Size.fromHeight(52)), onPressed: () => Navigator.of(c).pop(true), child: const Text('All of it came')),
              const Padding(padding: EdgeInsets.only(top: 6, bottom: 18), child: Text('Change what was short or damaged on the next card, and add photos there.', style: TextStyle(fontSize: 14, color: OfficeColors.quiet))),
              PaperButton(api: api, place: 'order:$orderId', words: 'Photograph the delivery note', reading: 'Reading the note…', onDone: () => Navigator.of(c).maybePop(false)),
              const Padding(padding: EdgeInsets.only(top: 2), child: Text('The Office fills in what arrived from the note, and keeps the photo.', style: TextStyle(fontSize: 14, color: OfficeColors.quiet))),
            ]),
          ),
        ),
      ) ??
      false;
}
