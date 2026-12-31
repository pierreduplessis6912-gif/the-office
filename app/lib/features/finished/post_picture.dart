// The picture of a post, drawn from the photos of the job (docs/decisions/sign-off.md, section 3): the before and after beside each other for Facebook, under each other for Instagram, and tall with a line of words for WhatsApp Status. What is seen on the page is this very picture, so nothing else is ever shared. It holds the business's name, and never the customer's.
import 'dart:typed_data';
import 'dart:ui' as ui;

import 'package:flutter/painting.dart';

enum PostPlace { facebook, instagram, whatsapp }

const Map<PostPlace, String> placeNames = <PostPlace, String>{PostPlace.facebook: 'Facebook', PostPlace.instagram: 'Instagram', PostPlace.whatsapp: 'WhatsApp'};
const Map<PostPlace, Size> placeSizes = <PostPlace, Size>{PostPlace.facebook: Size(1080, 1080), PostPlace.instagram: Size(1080, 1350), PostPlace.whatsapp: Size(1080, 1920)};

typedef PostDrawer = Future<Uint8List> Function({required Uint8List? before, required Uint8List after, required PostPlace place, required String business, required String line});

Future<ui.Image> _read(Uint8List b) async => (await (await ui.instantiateImageCodec(b, targetWidth: 1440)).getNextFrame()).image;

/// Fills [to] with the middle of the photo.
void _fill(Canvas c, ui.Image i, Rect to) {
  final from = applyBoxFit(BoxFit.cover, Size(i.width.toDouble(), i.height.toDouble()), to.size).source;
  c.drawImageRect(i, Alignment.center.inscribe(from, Offset.zero & Size(i.width.toDouble(), i.height.toDouble())), to, Paint()..filterQuality = FilterQuality.medium);
}

TextPainter _words(String t, double size, double wide, {int lines = 1, FontWeight weight = FontWeight.w600}) => TextPainter(text: TextSpan(text: t, style: TextStyle(fontFamily: 'DM Sans', fontSize: size, height: 1.25, fontWeight: weight, color: const Color(0xFFFFFFFF))), textDirection: TextDirection.ltr, maxLines: lines, ellipsis: '…')..layout(maxWidth: wide);

void _tag(Canvas c, String t, Offset at) {
  final w = _words(t, 34, 400), box = RRect.fromRectAndRadius(Rect.fromLTWH(at.dx, at.dy, w.width + 40, w.height + 20), const Radius.circular(16));
  c.drawRRect(box, Paint()..color = const Color(0x99000000));
  w.paint(c, at + const Offset(20, 10));
}

Future<Uint8List> drawPost({required Uint8List? before, required Uint8List after, required PostPlace place, required String business, required String line}) async {
  final size = placeSizes[place]!, recorder = ui.PictureRecorder(), c = Canvas(recorder), b = before == null ? null : await _read(before), a = await _read(after), whole = Offset.zero & size;
  c.drawRect(whole, Paint()..color = const Color(0xFFFFFFFF));
  if (b == null) {
    _fill(c, a, whole);
  } else if (place == PostPlace.facebook) {
    _fill(c, b, Rect.fromLTWH(0, 0, size.width / 2 - 4, size.height));
    _fill(c, a, Rect.fromLTWH(size.width / 2 + 4, 0, size.width / 2 - 4, size.height));
    _tag(c, 'Before', const Offset(28, 28));
    _tag(c, 'After', Offset(size.width / 2 + 32, 28));
  } else {
    _fill(c, b, Rect.fromLTWH(0, 0, size.width, size.height / 2 - 4));
    _fill(c, a, Rect.fromLTWH(0, size.height / 2 + 4, size.width, size.height / 2 - 4));
    // the top of a status is under WhatsApp's own bar
    _tag(c, 'Before', Offset(28, place == PostPlace.whatsapp ? 190 : 28));
    _tag(c, 'After', Offset(28, size.height / 2 + 32));
  }
  final foot = place == PostPlace.whatsapp ? 520.0 : 190.0, under = Rect.fromLTWH(0, size.height - foot, size.width, foot);
  c.drawRect(under, Paint()..shader = const LinearGradient(begin: Alignment.topCenter, end: Alignment.bottomCenter, colors: <Color>[Color(0x00000000), Color(0xB3000000)]).createShader(under));
  final name = _words(business, 40, size.width - 80, weight: FontWeight.w700), low = size.height - (place == PostPlace.whatsapp ? 190 : 40);
  name.paint(c, Offset(40, low - name.height));
  if (place == PostPlace.whatsapp && line.isNotEmpty) {
    final w = _words(line, 54, size.width - 80, lines: 3);
    w.paint(c, Offset(40, low - name.height - 24 - w.height));
  }
  final picture = recorder.endRecording(), image = await picture.toImage(size.width.toInt(), size.height.toInt()), bytes = await image.toByteData(format: ui.ImageByteFormat.png);
  picture.dispose();
  image.dispose();
  a.dispose();
  b?.dispose();
  return bytes!.buffer.asUint8List();
}
