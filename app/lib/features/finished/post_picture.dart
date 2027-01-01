// The pictures of a post, drawn from the photos of the job as Pierre agreed them in "What you approve" (docs/decisions/sign-off.md, section 3): before and after beside each other for Facebook; the finished work large, with the one from before behind it, for Instagram; and tall, one above the other with a few words between, for WhatsApp Status. What is seen on the page are these very pictures, so nothing else is ever shared. They hold the business's name, and never the customer's.
import 'dart:typed_data';
import 'dart:ui' as ui;

import 'package:flutter/painting.dart';

import '../../core/office_theme.dart';

enum PostPlace { facebook, instagram, whatsapp }

const Map<PostPlace, String> placeNames = <PostPlace, String>{PostPlace.facebook: 'Facebook', PostPlace.instagram: 'Instagram', PostPlace.whatsapp: 'WhatsApp'};
const Map<PostPlace, Size> placeSizes = <PostPlace, Size>{PostPlace.facebook: Size(1200, 720), PostPlace.instagram: Size(1080, 1080), PostPlace.whatsapp: Size(1080, 1920)};

typedef PostDrawer = Future<List<Uint8List>> Function({required Uint8List? before, required Uint8List after, required PostPlace place, required String business, required String line});

Future<ui.Image> _read(Uint8List b) async => (await (await ui.instantiateImageCodec(b, targetWidth: 1440)).getNextFrame()).image;

/// Fills [to] with the middle of the photo.
void _fill(Canvas c, ui.Image i, Rect to) {
  final whole = Size(i.width.toDouble(), i.height.toDouble()), from = applyBoxFit(BoxFit.cover, whole, to.size).source;
  c.drawImageRect(i, Alignment.center.inscribe(from, Offset.zero & whole), to, Paint()..filterQuality = FilterQuality.medium);
}

TextPainter _words(String t, TextStyle style, double wide, {int lines = 1}) => TextPainter(text: TextSpan(text: t, style: style), textAlign: TextAlign.center, textDirection: TextDirection.ltr, maxLines: lines, ellipsis: '…')..layout(maxWidth: wide);

const Color _green = Color(0xFF23563A);

/// A few words on a plate; [at] is its lower left corner.
void _plate(Canvas c, String t, Offset at, {Color ground = const Color(0xE6FFFFFF), Color ink = OfficeColors.ink, double size = 36}) {
  final w = _words(t, TextStyle(fontFamily: 'DM Sans', fontSize: size, height: 1.25, fontWeight: FontWeight.w600, color: ink), 760), box = Rect.fromLTWH(at.dx, at.dy - w.height - 24, w.width + 48, w.height + 24);
  c.drawRRect(RRect.fromRectAndRadius(box, const Radius.circular(24)), Paint()..color = ground);
  w.paint(c, box.topLeft + const Offset(24, 12));
}

Future<Uint8List> _draw(Size size, void Function(Canvas c, Rect whole) paint) async {
  final recorder = ui.PictureRecorder(), c = Canvas(recorder), whole = Offset.zero & size;
  c.drawRect(whole, Paint()..color = const Color(0xFFFFFFFF));
  paint(c, whole);
  final picture = recorder.endRecording(), image = await picture.toImage(size.width.toInt(), size.height.toInt()), bytes = await image.toByteData(format: ui.ImageByteFormat.png);
  picture.dispose();
  image.dispose();
  return bytes!.buffer.asUint8List();
}

Future<List<Uint8List>> drawPost({required Uint8List? before, required Uint8List after, required PostPlace place, required String business, required String line}) async {
  final size = placeSizes[place]!, b = before == null ? null : await _read(before), a = await _read(after), low = size.height - 32;
  final out = <Uint8List>[
    await _draw(size, (c, whole) {
      if (place == PostPlace.facebook && b != null) {
        final half = size.width / 2 - 5;
        _fill(c, b, Rect.fromLTWH(0, 0, half, size.height));
        _fill(c, a, Rect.fromLTWH(half + 10, 0, half, size.height));
        _plate(c, 'Before', Offset(32, low));
        _plate(c, 'After', Offset(half + 42, low));
      } else if (place == PostPlace.whatsapp) {
        if (b == null) {
          _fill(c, a, whole);
        } else {
          _fill(c, b, Rect.fromLTWH(0, 0, size.width, size.height / 2));
          _fill(c, a, Rect.fromLTWH(0, size.height / 2, size.width, size.height / 2));
        }
        if (line.isNotEmpty) {
          final w = _words(line, officeFigure(size: 86).copyWith(height: 1.2), size.width - 220, lines: 3), box = Rect.fromCenter(center: Offset(size.width / 2, size.height / 2), width: w.width + 120, height: w.height + 72);
          c.drawRRect(RRect.fromRectAndRadius(box, const Radius.circular(60)), Paint()..color = const Color(0xFFFFFFFF));
          w.paint(c, box.topLeft + const Offset(60, 36));
        }
        // above the place where WhatsApp puts its own answer box
        if (business.isNotEmpty) _plate(c, business, Offset(48, size.height - 190), ground: _green, ink: const Color(0xFFFFFFFF), size: 44);
      } else {
        _fill(c, a, whole);
      }
    }),
    if (place == PostPlace.instagram && b != null)
      await _draw(size, (c, whole) {
        _fill(c, b, whole);
        _plate(c, 'Before', Offset(32, low));
      }),
  ];
  a.dispose();
  b?.dispose();
  return out;
}
