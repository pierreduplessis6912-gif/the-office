// The photos kept with a delivery (docs/decisions/deliveries.md): small pictures that open full size, and, on a card that still waits, a way to add one with the camera or from the phone. A photo is kept the moment it is sent; it belongs to the
// delivery only once it is on the card.
import 'package:flutter/material.dart';

import '../../data/approvable.dart';
import '../../engine/assistant_panel.dart' show EngineCaptureFile;
import '../../engine/capture_picker.dart';
import '../office_theme.dart';
import '../plain_words.dart';
import 'kept_file.dart';
import 'photo_kinds.dart';

/// Where a photo comes from; tests put their own here.
Future<EngineCaptureFile?> Function(bool camera) pickEvidence = (camera) => camera ? pickFromCamera() : pickFromGallery();

/// One photo, full size.
void _showPhoto(BuildContext context, HeldEdits engine, int id) {
  Navigator.maybeOf(context)?.push(MaterialPageRoute<void>(
    builder: (_) => Scaffold(
      appBar: AppBar(title: const Text('Photo')),
      body: KeptFile(whole: true, load: () => engine.evidencePhoto(id)),
    ),
  ));
}

/// The paper a card was read from, above its lines: what is on the card can be held against it. Several pages are swiped through; a tap opens one full size. [onAdd] photographs a page that was forgotten.
class PaperPicture extends StatefulWidget {
  const PaperPicture({super.key, required this.pages, required this.engine, this.onAdd, this.busy = false, this.problem});
  final List<int> pages;
  final HeldEdits engine;
  final VoidCallback? onAdd;
  final bool busy;
  final String? problem;

  @override
  State<PaperPicture> createState() => _PaperPictureState();
}

class _PaperPictureState extends State<PaperPicture> {
  int _at = 0;

  @override
  Widget build(BuildContext context) {
    final pages = widget.pages;
    final add = widget.onAdd;
    return Padding(
      padding: const EdgeInsets.only(bottom: 10),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        ClipRRect(
          borderRadius: BorderRadius.circular(16),
          child: SizedBox(
            height: 180,
            width: double.infinity,
            child: PageView(
              key: const Key('paper-picture'),
              onPageChanged: (i) => setState(() => _at = i),
              children: [
                for (final id in pages)
                  Semantics(
                    button: true,
                    label: 'Open the photo of the paper',
                    child: InkWell(key: Key('paper-page-$id'), onTap: () => _showPhoto(context, widget.engine, id), child: KeptFile(key: ValueKey<int>(id), load: () => widget.engine.evidencePhoto(id))),
                  ),
              ],
            ),
          ),
        ),
        Row(children: [
          Expanded(child: Text(pages.length > 1 ? 'Page ${_at + 1} of ${pages.length}, swipe for the next' : '', key: const Key('paper-page-of'), style: const TextStyle(fontSize: 13, color: OfficeColors.quiet))),
          if (widget.busy)
            const Padding(padding: EdgeInsets.symmetric(vertical: 14), child: Text('Reading the page…', style: TextStyle(color: OfficeColors.quiet)))
          else if (add != null)
            TextButton(key: const Key('paper-add-page'), onPressed: add, child: const Text('Add a page', style: TextStyle(color: OfficeColors.act, fontWeight: FontWeight.w600))),
        ]),
        if (widget.problem != null) Text(widget.problem!, key: const Key('paper-page-problem'), style: const TextStyle(color: OfficeColors.care)),
      ]),
    );
  }
}

class EvidencePhotos extends StatelessWidget {
  const EvidencePhotos({super.key, required this.photos, required this.engine, this.onAdd, this.onRemove, this.busy = false, this.problem, this.labels = const <int, String>{}, this.kinds = const <PhotoKind>[]});
  final List<int> photos;

  /// What each of them shows, under it; and what a new one can be said to show.
  final Map<int, String> labels;
  final List<PhotoKind> kinds;
  final HeldEdits engine;

  /// Null where nothing can be added (the photos of a delivery already recorded).
  final void Function(EngineCaptureFile file, String? of)? onAdd;
  final ValueChanged<int>? onRemove;
  final bool busy;
  final String? problem;

  Future<void> _take(bool camera) async {
    final file = await pickEvidence(camera);
    if (file != null) onAdd?.call(file, null);
  }

  @override
  Widget build(BuildContext context) {
    const link = TextStyle(color: OfficeColors.act, fontWeight: FontWeight.w600);
    final adds = onAdd != null;
    return Padding(
      padding: const EdgeInsets.only(top: 12),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        if (photos.isNotEmpty)
          Wrap(spacing: 8, runSpacing: 8, children: [
            for (final id in photos)
              Column(crossAxisAlignment: CrossAxisAlignment.start, children: [Stack(children: [
                Semantics(
                  button: true,
                  label: 'Open the photo',
                  child: InkWell(key: Key('photo-$id'), onTap: () => _showPhoto(context, engine, id), child: ClipRRect(borderRadius: BorderRadius.circular(12), child: SizedBox(width: 84, height: 84, child: KeptFile(key: ValueKey<int>(id), load: () => engine.evidencePhoto(id))))),
                ),
                if (onRemove != null)
                  Positioned(
                    right: 0,
                    top: 0,
                    child: IconButton.filledTonal(key: Key('photo-remove-$id'), tooltip: 'Take this photo off', iconSize: 16, visualDensity: VisualDensity.compact, onPressed: busy ? null : () => onRemove!(id), icon: const Icon(Icons.close)),
                  ),
              ]), if (labels[id] != null) SizedBox(width: 92, child: Padding(padding: const EdgeInsets.only(top: 3), child: Text(plain(labels[id]!), key: Key('photo-label-$id'), maxLines: 3, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 13, height: 1.25, color: OfficeColors.quiet))))]),
          ]),
        if (problem != null) Padding(padding: const EdgeInsets.only(top: 6), child: Text(problem!, key: const Key('photo-problem'), style: const TextStyle(color: OfficeColors.care))),
        if (adds && busy) const Padding(padding: EdgeInsets.symmetric(vertical: 12), child: Text('One moment…', style: TextStyle(color: OfficeColors.quiet))),
        if (adds && !busy && kinds.isNotEmpty) Padding(padding: const EdgeInsets.only(top: 8), child: PhotoKinds(kinds: kinds, onAdd: (f, of) => onAdd!(f, of))),
        if (adds && !busy && kinds.isEmpty)
          Wrap(spacing: 4, children: [
            TextButton.icon(key: const Key('photo-take'), onPressed: () => _take(true), icon: const Icon(Icons.photo_camera_outlined, color: OfficeColors.act), label: const Text('Take a photo', style: link)),
            TextButton(key: const Key('photo-choose'), onPressed: () => _take(false), child: const Text('Choose one', style: link)),
          ]),
      ]),
    );
  }
}
