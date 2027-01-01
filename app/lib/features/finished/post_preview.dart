// How the post will look where it goes: on Facebook with its words above it, on Instagram with its words under it, as a status on its own. Only the frame is drawn here; the pictures are the very ones that are shared.
import 'dart:typed_data';

import 'package:flutter/material.dart';

import '../../core/office_theme.dart';
import 'post_picture.dart';

class PostPreview extends StatefulWidget {
  const PostPreview({super.key, required this.place, required this.pictures, required this.words, required this.business, this.area, this.link});
  final PostPlace place;

  /// Empty while they are being made.
  final List<Uint8List> pictures;
  final String words, business;
  final String? area, link;

  @override
  State<PostPreview> createState() => _PostPreviewState();
}

class _PostPreviewState extends State<PostPreview> {
  int _at = 0;

  String get _letters => widget.business.split(RegExp(r'\s+')).where((w) => w.isNotEmpty).take(2).map((w) => w[0].toUpperCase()).join();

  Widget _picture() {
    final size = placeSizes[widget.place]!, at = _at < widget.pictures.length ? _at : 0;
    return AspectRatio(
      aspectRatio: size.width / size.height,
      child: widget.pictures.isEmpty
          ? const ColoredBox(color: OfficeColors.chosen, child: Center(child: Text('Making it…', style: TextStyle(color: OfficeColors.quiet))))
          : GestureDetector(
              key: const Key('post-turn'),
              onTap: widget.pictures.length > 1 ? () => setState(() => _at = (at + 1) % widget.pictures.length) : null,
              child: Image.memory(widget.pictures[at], key: const Key('post-picture'), fit: BoxFit.cover, gaplessPlayback: true, semanticLabel: 'The picture for ${placeNames[widget.place]}'),
            ),
    );
  }

  Widget _who() => Padding(
        padding: const EdgeInsets.fromLTRB(15, 13, 15, 11),
        child: Row(children: [
          Container(width: 36, height: 36, alignment: Alignment.center, decoration: const BoxDecoration(color: Color(0xFF23563A), shape: BoxShape.circle), child: Text(_letters, textScaler: TextScaler.noScaling, style: const TextStyle(color: Colors.white, fontSize: 14, fontWeight: FontWeight.w600))),
          const SizedBox(width: 10),
          Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(widget.business, style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w600)),
            if (widget.area != null) Text(widget.area!, style: const TextStyle(fontSize: 13, color: OfficeColors.quiet)),
          ])),
        ]),
      );

  Widget _say() => Text(widget.words, key: const Key('post-reads'), style: const TextStyle(fontSize: 15, height: 1.4));

  @override
  Widget build(BuildContext context) {
    final status = widget.place == PostPlace.whatsapp;
    return Container(
      key: const Key('post-preview'),
      clipBehavior: Clip.antiAlias,
      decoration: BoxDecoration(color: status ? const Color(0xFF2A2622) : OfficeColors.paper, borderRadius: BorderRadius.circular(22), border: Border.all(color: OfficeColors.line)),
      child: switch (widget.place) {
        PostPlace.facebook => Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            _who(),
            Padding(padding: const EdgeInsets.fromLTRB(15, 0, 15, 12), child: _say()),
            _picture(),
            if (widget.link != null)
              const ColoredBox(
                color: OfficeColors.chosen,
                child: Padding(padding: EdgeInsets.symmetric(horizontal: 15, vertical: 11), child: Row(children: [Expanded(child: Text('Ask us for a quote', key: Key('post-link'), style: TextStyle(fontSize: 14, fontWeight: FontWeight.w600))), Icon(Icons.chevron_right, size: 20)])),
              ),
          ]),
        PostPlace.instagram => Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            _who(),
            _picture(),
            if (widget.pictures.length > 1)
              Padding(
                padding: const EdgeInsets.only(top: 8),
                child: Row(mainAxisAlignment: MainAxisAlignment.center, children: [for (var i = 0; i < widget.pictures.length; i++) Container(width: 7, height: 7, margin: const EdgeInsets.symmetric(horizontal: 2.5), decoration: BoxDecoration(shape: BoxShape.circle, color: i == _at ? OfficeColors.ink : OfficeColors.edge))]),
              ),
            Padding(padding: const EdgeInsets.fromLTRB(15, 8, 15, 14), child: _say()),
          ]),
        PostPlace.whatsapp => Center(child: ConstrainedBox(constraints: BoxConstraints(maxHeight: (MediaQuery.sizeOf(context).height * 0.5).clamp(280, 480)), child: _picture())),
      },
    );
  }
}
