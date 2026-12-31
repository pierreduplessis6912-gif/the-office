// "I already have a card": the printed card, or the file its designer made, becomes the card on the phone (docs/decisions/business-card.md, section 6). Photographed or chosen, made straight, sent to be kept and read; what it says comes back for the person to check.
import 'dart:typed_data';
import 'dart:ui' as ui;

import 'package:flutter/material.dart';
import 'package:printing/printing.dart';

import '../../core/office_theme.dart';
import '../../core/ui/evidence_photos.dart' show pickEvidence;
import '../../core/ui/kept_file.dart' show isPdf;
import '../../core/ui/paper_pages.dart' show pickPaperFiles;
import '../../data/own_card.dart';
import '../../engine/engine_api.dart';
import 'straighten.dart';

/// The first page of a designer's PDF, sharp enough for a card on a whole sheet. Tests put their own here.
Future<Uint8List> Function(Uint8List pdf) cardFromPdf = (pdf) async => (await Printing.raster(pdf, pages: const <int>[0], dpi: 300).first).toPng();

class OwnCardOffer extends StatefulWidget {
  const OwnCardOffer({super.key, required this.api, required this.onCard, this.has = false});
  final EngineApi api;
  final void Function(OwnCard card) onCard;

  /// There is a photo already: another one can be taken.
  final bool has;

  @override
  State<OwnCardOffer> createState() => _OwnCardOfferState();
}

class _OwnCardOfferState extends State<OwnCardOffer> {
  bool _busy = false;
  String? _said;

  Future<void> _take(bool camera) async {
    final api = widget.api;
    if (_busy || api is! OwnCardApi) return;
    setState(() => _said = null);
    try {
      final picked = camera ? await pickEvidence(true) : (await pickPaperFiles()).firstOrNull;
      if (picked == null || !mounted) return;
      setState(() => _busy = true);
      var bytes = Uint8List.fromList(picked.bytes);
      if (isPdf(bytes)) bytes = await cardFromPdf(bytes);
      final photo = (await (await ui.instantiateImageCodec(bytes)).getNextFrame()).image;
      if (!mounted) return;
      final flat = await Navigator.of(context).push(MaterialPageRoute<({Uint8List jpeg, Uint8List rgba})>(builder: (_) => StraightenPage(photo: photo, whole: !camera)));
      if (flat == null || !mounted) return setState(() => _busy = false);
      final r = await (api as OwnCardApi).sendCardPhoto(flat.jpeg), got = parseOwnCard(r.status, r.body), picture = got.picture;
      if (!mounted) return;
      setState(() {
        _busy = false;
        if (picture == null) _said = got.message ?? 'The photo could not be sent. Try again.';
      });
      if (picture != null) widget.onCard(OwnCard(jpeg: flat.jpeg, picture: picture, read: got.read, colour: strongColour(flat.rgba)));
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _busy = false;
        _said = 'That did not work. Try again, or choose another picture.';
      });
    }
  }

  @override
  Widget build(BuildContext context) => widget.api is! OwnCardApi
      ? const SizedBox.shrink()
      : Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text(widget.has ? 'Take it again, or choose a sharper picture of it.' : 'Photograph it and it becomes your card here too, with what it says filled in for you. A picture or PDF from whoever designed it is sharper.', style: const TextStyle(fontSize: 14, color: OfficeColors.quiet, height: 1.4)),
          const SizedBox(height: 8),
          Wrap(spacing: 8, crossAxisAlignment: WrapCrossAlignment.center, children: [
            OutlinedButton.icon(key: const Key('own-card-take'), onPressed: _busy ? null : () => _take(true), icon: const Icon(Icons.photo_camera_outlined), label: Text(_busy ? 'Reading your card…' : 'Photograph my card')),
            if (!_busy) TextButton(key: const Key('own-card-choose'), onPressed: () => _take(false), child: const Text('Choose a picture or PDF')),
          ]),
          if (_said != null) Padding(padding: const EdgeInsets.only(top: 6), child: Text(_said!, key: const Key('own-card-said'), style: const TextStyle(color: OfficeColors.care))),
        ]);
}
