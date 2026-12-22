// The photos kept with a delivery (docs/decisions/deliveries.md): small pictures that open full size, and, on a card that still waits, a way to add one with the camera or from the phone. A photo is kept the moment it is sent; it belongs to the
// delivery only once it is on the card.
import 'dart:typed_data';

import 'package:flutter/material.dart';

import '../../data/approvable.dart';
import '../../engine/assistant_panel.dart' show EngineCaptureFile;
import '../../engine/capture_picker.dart';
import '../office_theme.dart';

/// Where a photo comes from; tests put their own here.
Future<EngineCaptureFile?> Function(bool camera) pickEvidence = (camera) => camera ? pickFromCamera() : pickFromGallery();

/// One photo, full size.
void _showPhoto(BuildContext context, HeldEdits engine, int id) {
  Navigator.maybeOf(context)?.push(MaterialPageRoute<void>(
    builder: (_) => Scaffold(
      appBar: AppBar(title: const Text('Photo')),
      body: Center(child: InteractiveViewer(maxScale: 6, child: _Kept(id: id, engine: engine, fit: BoxFit.contain))),
    ),
  ));
}

/// The paper a card was read from, above its lines: what is on the card can be held against it, and a tap opens it full size.
class PaperPicture extends StatelessWidget {
  const PaperPicture({super.key, required this.id, required this.engine});
  final int id;
  final HeldEdits engine;

  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.only(bottom: 10),
        child: Semantics(
          button: true,
          label: 'Open the photo of the paper',
          child: InkWell(
            key: const Key('paper-picture'),
            onTap: () => _showPhoto(context, engine, id),
            child: ClipRRect(borderRadius: BorderRadius.circular(16), child: SizedBox(height: 180, width: double.infinity, child: _Kept(id: id, engine: engine, fit: BoxFit.cover))),
          ),
        ),
      );
}

class EvidencePhotos extends StatelessWidget {
  const EvidencePhotos({super.key, required this.photos, required this.engine, this.onAdd, this.onRemove, this.busy = false, this.problem});
  final List<int> photos;
  final HeldEdits engine;

  /// Null where nothing can be added (the photos of a delivery already recorded).
  final ValueChanged<EngineCaptureFile>? onAdd;
  final ValueChanged<int>? onRemove;
  final bool busy;
  final String? problem;

  Future<void> _take(bool camera) async {
    final file = await pickEvidence(camera);
    if (file != null) onAdd?.call(file);
  }

  @override
  Widget build(BuildContext context) {
    const link = TextStyle(color: OfficeColors.orb, fontWeight: FontWeight.w600);
    final adds = onAdd != null;
    return Padding(
      padding: const EdgeInsets.only(top: 12),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        if (photos.isNotEmpty)
          Wrap(spacing: 8, runSpacing: 8, children: [
            for (final id in photos)
              Stack(children: [
                Semantics(
                  button: true,
                  label: 'Open the photo',
                  child: InkWell(key: Key('photo-$id'), onTap: () => _showPhoto(context, engine, id), child: ClipRRect(borderRadius: BorderRadius.circular(12), child: SizedBox(width: 84, height: 84, child: _Kept(id: id, engine: engine, fit: BoxFit.cover)))),
                ),
                if (onRemove != null)
                  Positioned(
                    right: 0,
                    top: 0,
                    child: IconButton.filledTonal(key: Key('photo-remove-$id'), tooltip: 'Take this photo off', iconSize: 16, visualDensity: VisualDensity.compact, onPressed: busy ? null : () => onRemove!(id), icon: const Icon(Icons.close)),
                  ),
              ]),
          ]),
        if (problem != null) Padding(padding: const EdgeInsets.only(top: 6), child: Text(problem!, key: const Key('photo-problem'), style: const TextStyle(color: OfficeColors.orb))),
        if (adds && busy) const Padding(padding: EdgeInsets.symmetric(vertical: 12), child: Text('One moment…', style: TextStyle(color: OfficeColors.quiet))),
        if (adds && !busy)
          Wrap(spacing: 4, children: [
            TextButton.icon(key: const Key('photo-take'), onPressed: () => _take(true), icon: const Icon(Icons.photo_camera_outlined, color: OfficeColors.orb), label: const Text('Take a photo', style: link)),
            TextButton(key: const Key('photo-choose'), onPressed: () => _take(false), child: const Text('Choose one', style: link)),
          ]),
      ]),
    );
  }
}

class _Kept extends StatefulWidget {
  const _Kept({required this.id, required this.engine, required this.fit});
  final int id;
  final HeldEdits engine;
  final BoxFit fit;

  @override
  State<_Kept> createState() => _KeptState();
}

class _KeptState extends State<_Kept> {
  late final Future<List<int>?> _bytes = widget.engine.evidencePhoto(widget.id).catchError((Object _) => null);
  static const Widget _missing = ColoredBox(color: OfficeColors.line, child: Center(child: Icon(Icons.image_not_supported_outlined, color: OfficeColors.quiet)));

  @override
  Widget build(BuildContext context) => FutureBuilder<List<int>?>(
        future: _bytes,
        builder: (c, snap) {
          if (snap.connectionState != ConnectionState.done) return const ColoredBox(color: OfficeColors.line);
          final b = snap.data;
          if (b == null || b.isEmpty) return _missing;
          return Image.memory(Uint8List.fromList(b), fit: widget.fit, errorBuilder: (_, __, ___) => _missing);
        },
      );
}
