// The photos a customer will see with a quote (docs/decisions/quote-page.md): the product's own sample is there by itself; "+ Photo" adds another, from the camera, the phone, or work done before. A photo of somebody's place goes on only with their yes, and says the room and the product, never whose it is.
import 'package:flutter/material.dart';

import '../../core/office_theme.dart';
import '../../core/ui/evidence_photos.dart' show pickEvidence;
import '../../core/ui/kept_file.dart';
import '../../data/approvable.dart' show HeldEdits;
import '../../data/quote_draft.dart' show DraftRow;
import '../../data/quote_photos.dart';
import '../../engine/assistant_panel.dart' show EngineCaptureFile;
import '../../engine/engine_api.dart';
import 'maker_words.dart';
import 'making.dart';
import 'making_next.dart';

const TextStyle _quiet = TextStyle(fontSize: 14, color: OfficeColors.quiet, height: 1.35);

Widget _picture(EngineApi api, int id, {bool whole = false}) => KeptFile(key: ValueKey<String>('p$id$whole'), whole: whole, load: () async => api is HeldEdits ? await (api as HeldEdits).evidencePhoto(id) : null);

Future<T?> _sheet<T>(BuildContext context, Widget child) => showModalBottomSheet<T>(
      context: context,
      isScrollControlled: true,
      backgroundColor: OfficeColors.paper,
      shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(26))),
      constraints: BoxConstraints(maxWidth: 560, maxHeight: MediaQuery.sizeOf(context).height * 0.9),
      builder: (_) => SafeArea(child: child),
    );

class MakerPhotos extends StatelessWidget {
  const MakerPhotos({super.key, required this.making, required this.locked});
  final Making making;
  final bool locked;

  @override
  Widget build(BuildContext context) {
    final photos = making.quote.option.photos;
    if (photos.isEmpty && locked) return const SizedBox.shrink();
    return Padding(
      padding: const EdgeInsets.fromLTRB(20, 18, 0, 0),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text('Photos ${making.who} will see', style: _quiet),
        const SizedBox(height: 8),
        SizedBox(
          height: 86 + MediaQuery.textScalerOf(context).scale(34),
          child: ListView(scrollDirection: Axis.horizontal, children: [
            for (final p in photos) _thumb(context, p),
            if (!locked && photos.length < mostPhotos)
              Align(
                alignment: Alignment.topLeft,
                child: Material(
                  color: OfficeColors.paper,
                  shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14), side: const BorderSide(color: OfficeColors.edge)),
                  child: InkWell(
                    key: const Key('maker-photo-add'),
                    borderRadius: BorderRadius.circular(14),
                    onTap: () => _add(context),
                    child: const SizedBox(width: 92, height: 80, child: Column(mainAxisAlignment: MainAxisAlignment.center, children: [Icon(Icons.add_a_photo_outlined, color: OfficeColors.act), SizedBox(height: 4), Text('Photo', style: TextStyle(fontSize: 14))])),
                  ),
                ),
              ),
          ]),
        ),
      ]),
    );
  }

  Widget _thumb(BuildContext context, QuotePhoto p) => Padding(
        padding: const EdgeInsets.only(right: 10),
        child: SizedBox(
          width: 104,
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Semantics(
              button: true,
              label: 'Open the photo: ${p.caption}',
              child: InkWell(key: Key('maker-photo-${p.photoId}'), onTap: () => _open(context, p), child: ClipRRect(borderRadius: BorderRadius.circular(14), child: SizedBox(width: 104, height: 80, child: _picture(making.api, p.photoId)))),
            ),
            const SizedBox(height: 4),
            Text(p.caption.isEmpty ? (p.work ? 'Work we have done' : 'The sample') : p.caption, maxLines: 2, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 13, height: 1.2, color: OfficeColors.quiet)),
          ]),
        ),
      );

  Future<void> _open(BuildContext context, QuotePhoto p) async {
    final off = await _sheet<bool>(
      context,
      Builder(
        builder: (c) => Padding(
          padding: const EdgeInsets.fromLTRB(16, 16, 16, 8),
          child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            Flexible(child: ClipRRect(borderRadius: BorderRadius.circular(16), child: SizedBox(height: 360, child: _picture(making.api, p.photoId, whole: true)))),
            Padding(padding: const EdgeInsets.symmetric(vertical: 10), child: Text(p.caption, style: const TextStyle(fontSize: 16))),
            Wrap(alignment: WrapAlignment.spaceBetween, children: [
              if (!locked) TextButton(key: const Key('maker-photo-off'), onPressed: () => Navigator.of(c).pop(true), child: const Text('Take it off this quote')),
              TextButton(key: const Key('maker-photo-close'), onPressed: () => Navigator.of(c).pop(), child: const Text('Close', style: TextStyle(color: OfficeColors.quiet))),
            ]),
          ]),
        ),
      ),
    );
    if (off == true) making.hidePhoto(p);
  }

  Future<void> _add(BuildContext context) async {
    final p = await _sheet<QuotePhoto>(context, _AddPhoto(making: making));
    if (p != null) making.showPhoto(p);
  }
}

class _AddPhoto extends StatefulWidget {
  const _AddPhoto({required this.making});
  final Making making;

  @override
  State<_AddPhoto> createState() => _AddPhotoState();
}

class _AddPhotoState extends State<_AddPhoto> {
  static const List<String> _rooms = <String>['Lounge', 'Bedroom', 'Kitchen', 'Bathroom', 'Stairs', 'Outside', 'Office', 'Shop'];
  final TextEditingController _words = TextEditingController();
  List<QuotePhoto>? _work;
  EngineCaptureFile? _file;
  bool _ours = false, _busy = false;
  String? _problem;

  /// The products on the quote a photo can be of.
  late final List<({int itemId, String name})> _products = <({int itemId, String name})>[for (final r in widget.making.view?.rows ?? const <DraftRow>[]) if (r.of == null && r.itemId != null) (itemId: r.itemId!, name: shortName(r.description))];

  @override
  void initState() {
    super.initState();
    _read();
  }

  @override
  void dispose() {
    _words.dispose();
    super.dispose();
  }

  Future<void> _read() async {
    final api = widget.making.api;
    List<QuotePhoto>? got;
    try {
      final r = api is QuotePhotosApi ? await (api as QuotePhotosApi).quotePhotos() : null;
      got = r == null ? null : parseWork(r.status, r.body);
    } on Object {
      got = null;
    }
    final on = <int>{for (final p in widget.making.quote.option.photos) p.photoId};
    if (mounted) setState(() => _work = got?.where((p) => !on.contains(p.photoId)).toList());
  }

  Future<void> _take(bool camera) async {
    final f = await pickEvidence(camera);
    if (f != null && mounted) setState(() => _file = f);
  }

  Future<void> _keep({required bool work, required String caption, int? itemId}) async {
    final f = _file;
    if (f == null || _busy) return;
    setState(() {
      _busy = true;
      _problem = null;
    });
    final kept = await keepPhoto(widget.making.api, f.bytes, filename: f.filename, contentType: f.contentType, act: (id) => work ? <String, Object?>{'do': 'work', 'photoId': id, 'caption': caption, 'mayShow': true, if (itemId != null) 'itemId': itemId} : <String, Object?>{'do': 'sample', 'itemId': itemId, 'photoId': id});
    if (!mounted) return;
    if (kept.id != null) return Navigator.of(context).pop(QuotePhoto(kept.id!, work: work, caption: caption));
    setState(() {
      _busy = false;
      _problem = kept.problem;
    });
  }

  @override
  Widget build(BuildContext context) => SingleChildScrollView(
        padding: EdgeInsets.fromLTRB(20, 22, 20, 12 + MediaQuery.viewInsetsOf(context).bottom),
        child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          ..._file == null ? _choose() : _ours ? _permission() : _what(),
          if (_problem != null) Padding(padding: const EdgeInsets.only(top: 10), child: Text(_problem!, key: const Key('photo-kept-problem'), style: const TextStyle(color: OfficeColors.care))),
          if (_busy) const Padding(padding: EdgeInsets.only(top: 10), child: Text('One moment…', style: _quiet)),
        ]),
      );

  Widget _big(String key, IconData icon, String words, VoidCallback? tap) => ListTile(key: Key(key), contentPadding: EdgeInsets.zero, minTileHeight: 56, leading: Icon(icon, color: OfficeColors.act), title: Text(words), onTap: tap);

  List<Widget> _choose() => <Widget>[
        Text('Add a photo', style: officeFigure(size: 22)),
        _big('quote-photo-take', Icons.photo_camera_outlined, 'Take a photo', () => _take(true)),
        _big('quote-photo-choose', Icons.photo_library_outlined, 'Choose one from this phone', () => _take(false)),
        if (_work?.isNotEmpty ?? false) ...[
          const Padding(padding: EdgeInsets.only(top: 10, bottom: 8), child: Text('Work you may show', style: _quiet)),
          Wrap(spacing: 10, runSpacing: 10, children: [
            for (final p in _work!.take(12))
              Semantics(
                button: true,
                label: p.caption,
                child: InkWell(
                  key: Key('quote-photo-work-${p.photoId}'),
                  onTap: () => Navigator.of(context).pop(p),
                  child: SizedBox(width: 100, child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [ClipRRect(borderRadius: BorderRadius.circular(12), child: SizedBox(width: 100, height: 76, child: _picture(widget.making.api, p.photoId))), Text(p.caption, maxLines: 2, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 13, height: 1.25))])),
                ),
              ),
          ]),
        ],
      ];

  List<Widget> _what() => <Widget>[
        Text('What is this photo?', style: officeFigure(size: 22)),
        for (final p in _products) _big('quote-photo-sample-${p.itemId}', Icons.texture, 'The sample of ${p.name.toLowerCase()}', _busy ? null : () => _keep(work: false, caption: p.name, itemId: p.itemId)),
        _big('quote-photo-ours', Icons.home_outlined, 'Work we have done', _busy ? null : () => setState(() => _ours = true)),
        if (_products.isNotEmpty) const Text('A sample is kept with its product, and comes along on every quote with it.', style: _quiet),
      ];

  List<Widget> _permission() {
    void room(String r) => setState(() => _words.text = _products.isEmpty ? r : '$r, ${_products.first.name.toLowerCase()}');
    return <Widget>[
      Text('Work we have done', style: officeFigure(size: 22)),
      const SizedBox(height: 8),
      Wrap(spacing: 8, children: [for (final r in _rooms) ActionChip(key: Key('quote-photo-room-$r'), label: Text(r), onPressed: () => room(r))]),
      TextField(key: const Key('quote-photo-words'), controller: _words, maxLength: 60, onChanged: (_) => setState(() {}), decoration: const InputDecoration(labelText: 'The room and what was done', counterText: '')),
      const SizedBox(height: 14),
      const Text('Did the owner say you may show it to other customers?', style: TextStyle(fontSize: 16, fontWeight: FontWeight.w600)),
      const Text('Their name and address are never shown with it.', style: _quiet),
      const SizedBox(height: 10),
      Wrap(spacing: 8, children: [
        FilledButton(key: const Key('quote-photo-yes'), onPressed: _busy || _words.text.trim().isEmpty ? null : () => _keep(work: true, caption: _words.text.trim(), itemId: _products.firstOrNull?.itemId), child: const Text('Yes, they agreed')),
        TextButton(key: const Key('quote-photo-no'), onPressed: _busy ? null : () => Navigator.of(context).pop(), child: const Text('No, leave it out')),
      ]),
    ];
  }
}
