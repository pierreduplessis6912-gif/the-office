// The business card as a PICTURE, the shape of a printed one, for sending in a chat (docs/decisions/business-card.md, section 5). One painter draws it on the screen and into the file that is sent, so what is seen is what arrives.
// It is the same size and lettering on every phone: the phone's own text size does not change a picture somebody else receives.
import 'dart:typed_data';
import 'dart:ui' as ui;

import 'package:barcode/barcode.dart';
import 'package:flutter/material.dart';

import '../../data/business_card.dart';
import 'card_face.dart' show cardColour, cardLetters, inkOn;

/// What is written on the picture beside the business's name, in order.
List<String> cardPictureLines(CardForm form, {String? address}) {
  final phone = form.of('phone'), wa = form.of('whatsapp'), area = form.of('area');
  final place = area.isNotEmpty ? area : (form.showAddress ? (address ?? '').trim().replaceAll(RegExp(r'\s+'), ' ') : '');
  return <String>[
    if (phone.isNotEmpty) phone,
    if (wa.isNotEmpty && wa != phone) 'WhatsApp $wa',
    if (form.of('email').isNotEmpty && !form.hideEmail) form.of('email'),
    if (form.of('website').isNotEmpty) form.of('website').replaceFirst(RegExp(r'^https?://(www\.)?'), '').replaceFirst(RegExp(r'/$'), ''),
    if (place.isNotEmpty) place,
  ];
}

class CardPicturePainter extends CustomPainter {
  const CardPicturePainter({required this.name, required this.form, this.url, this.address, this.logo, this.tap = false});
  final String name;
  final CardForm form;
  final String? url, address;
  final ui.Image? logo;

  /// The card as it is under its link, where a tap opens it: it says so, and needs no code to scan.
  final bool tap;

  static const Size size = Size(1120, 640);
  static const double _edge = 52, _split = 604, _code = 156;
  static const Color _ink = Color(0xFF1C1917);

  static TextPainter _words(String text, double width, double size, Color color, {bool serif = false, FontWeight weight = FontWeight.w400, int lines = 2}) => TextPainter(
        text: TextSpan(text: text, style: TextStyle(fontFamily: serif ? 'Fraunces' : 'DM Sans', fontSize: size, height: serif ? 1.12 : 1.32, fontWeight: weight, color: color)),
        textDirection: TextDirection.ltr,
        maxLines: lines,
        ellipsis: '…',
      )..layout(maxWidth: width);

  /// As large as asked, and smaller only until every word fits whole.
  static TextPainter _fit(String text, double width, double size, Color color, {bool serif = false, FontWeight weight = FontWeight.w400, int lines = 2}) {
    var s = size;
    var p = _words(text, width, s, color, serif: serif, weight: weight, lines: lines);
    while (s > size * 0.55 && (p.didExceedMaxLines || p.minIntrinsicWidth > width)) {
      s -= 1;
      p = _words(text, width, s, color, serif: serif, weight: weight, lines: lines);
    }
    return p;
  }

  /// The texts one under the other, with a gap after each, made smaller together until they fit the height.
  static (List<(TextPainter, double)>, double) _column(double height, List<(TextPainter, double)> Function(double scale) make) {
    var scale = 1.0;
    while (true) {
      final all = make(scale), tall = all.fold<double>(0, (t, e) => t + e.$1.height + e.$2);
      if (tall <= height || scale <= 0.5) return (all, tall);
      scale -= 0.05;
    }
  }

  static void _write(Canvas canvas, List<(TextPainter, double)> column, double x, double y) {
    for (final (p, gap) in column) {
      p.paint(canvas, Offset(x, y));
      y += p.height + gap;
    }
  }

  @override
  void paint(Canvas canvas, Size on) {
    canvas.save();
    canvas.scale(on.width / size.width, on.height / size.height);
    canvas.clipRect(Offset.zero & size);
    final accent = cardColour(form.accent), onAccent = inkOn(accent), dark = form.design == 'dark', bold = form.design == 'bold', solid = dark || bold;
    final readable = onAccent == Colors.white ? accent : _ink;   // a pale colour is for the paper, never for the letters
    canvas.drawRect(Offset.zero & size, Paint()..color = dark ? accent : Colors.white);
    if (bold) canvas.drawRect(Rect.fromLTWH(0, 0, _split, size.height), Paint()..color = accent);
    if (!solid) canvas.drawRect(Rect.fromLTWH(0, size.height - 20, size.width, 20), Paint()..color = accent);

    // the business: its logo or first letters, then its name and what it does along the bottom
    final left = solid ? onAccent : readable, picture = logo;
    var top = _edge;
    if (picture != null) {
      const pad = 16.0;
      final room = solid ? const Size(360 - 2 * pad, 170 - 2 * pad) : const Size(400, 170);
      final fitted = applyBoxFit(BoxFit.contain, Size(picture.width.toDouble(), picture.height.toDouble()), room).destination;
      final at = Rect.fromLTWH(_edge + (solid ? pad : 0), _edge + (solid ? pad : 0), fitted.width, fitted.height);
      if (solid) canvas.drawRRect(RRect.fromRectAndRadius(at.inflate(pad), const Radius.circular(18)), Paint()..color = Colors.white);
      canvas.drawImageRect(picture, Rect.fromLTWH(0, 0, picture.width.toDouble(), picture.height.toDouble()), at, Paint()..filterQuality = FilterQuality.high);
      top = at.bottom + (solid ? pad : 0);
    } else {
      const r = 68.0;
      canvas.drawCircle(const Offset(_edge + r, _edge + r), r, Paint()..color = solid ? onAccent : accent);
      final letters = _words(cardLetters(name), 2 * r, 52, solid ? accent : onAccent, serif: true, weight: FontWeight.w600, lines: 1);
      letters.paint(canvas, Offset(_edge + r - letters.width / 2, _edge + r - letters.height / 2));
      top = _edge + 2 * r;
    }
    const wide = _split - _edge - 36;
    final called = name.isEmpty ? 'Your business name' : name, line = form.of('headline');
    final (words, tall) = _column(size.height - _edge - top - 28, (k) => <(TextPainter, double)>[
          (_fit(called, wide, 66 * k, left, serif: true, weight: FontWeight.w600, lines: 3), line.isEmpty ? 0 : 16 * k),
          if (line.isNotEmpty) (_fit(line, wide, 32 * k, solid ? onAccent : _ink, lines: 3), 0),
        ]);
    _write(canvas, words, _edge, size.height - _edge - tall);

    // how to reach it, above the code
    final right = dark ? onAccent : _ink, address = url;
    const x = _split + 40, across = 1120 - x - 40;
    final (ways, _) = _column(size.height - _edge * 2 - (address == null ? 0 : tap ? 78 : _code + 20), (k) => <(TextPainter, double)>[
          if (form.of('person').isNotEmpty) (_fit(form.of('person'), across, 40 * k, right, weight: FontWeight.w700), form.of('role').isEmpty ? 18 * k : 0),
          if (form.of('role').isNotEmpty) (_fit(form.of('role'), across, 30 * k, right.withAlpha(215)), 18 * k),
          for (final l in cardPictureLines(form, address: this.address)) (_fit(l, across, 32 * k, right), 8 * k),
        ]);
    _write(canvas, ways, x, _edge);
    if (address != null && tap) {
      final back = dark ? onAccent : accent, words = _words('Tap to call or save', 400, 26, dark ? accent : onAccent, weight: FontWeight.w700, lines: 1);
      final box = Rect.fromLTWH(size.width - 40 - words.width - 52, size.height - _edge - 58, words.width + 52, 58);
      canvas.drawRRect(RRect.fromRectAndRadius(box, const Radius.circular(29)), Paint()..color = back);
      words.paint(canvas, Offset(box.left + 26, box.center.dy - words.height / 2));
    } else if (address != null) {
      final box = Rect.fromLTWH(size.width - 40 - _code, size.height - _edge - _code, _code, _code);
      canvas.drawRRect(RRect.fromRectAndRadius(box, const Radius.circular(12)), Paint()..color = Colors.white);
      final ink = Paint()
        ..color = Colors.black
        ..isAntiAlias = false;
      const quiet = 14.0;   // a camera needs the white edge
      for (final e in Barcode.qrCode().make(address, width: _code - 2 * quiet, height: _code - 2 * quiet)) {
        if (e is BarcodeBar && e.black) canvas.drawRect(Rect.fromLTWH(box.left + quiet + e.left, box.top + quiet + e.top, e.width, e.height), ink);
      }
    }
    canvas.restore();
  }

  @override
  bool shouldRepaint(CardPicturePainter old) => true;

  /// The picture as a file's bytes.
  Future<Uint8List> png() async {
    final recorder = ui.PictureRecorder();
    const out = Size(1680, 960);
    paint(Canvas(recorder), out);
    final drawn = recorder.endRecording(), image = await drawn.toImage(out.width.toInt(), out.height.toInt());
    final bytes = await image.toByteData(format: ui.ImageByteFormat.png);
    drawn.dispose();
    image.dispose();
    return bytes!.buffer.asUint8List();
  }
}

class CardPicture extends StatelessWidget {
  const CardPicture({super.key, required this.painter});
  final CardPicturePainter painter;

  @override
  Widget build(BuildContext context) => Semantics(
        image: true,
        label: 'The card as it arrives in a chat',
        child: AspectRatio(
          aspectRatio: CardPicturePainter.size.width / CardPicturePainter.size.height,
          child: DecoratedBox(
            position: DecorationPosition.foreground,
            decoration: BoxDecoration(borderRadius: BorderRadius.circular(12), border: Border.all(color: const Color(0x1F000000))),
            child: ClipRRect(borderRadius: BorderRadius.circular(12), child: CustomPaint(key: const Key('card-picture'), painter: painter)),
          ),
        ),
      );
}
