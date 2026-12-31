// A photo of a printed card, made straight (docs/decisions/business-card.md, section 6): a dot on each corner, dragged onto the card's own corners, and what lies between them is drawn as a flat rectangle. All of it happens on the phone.
import 'dart:math' as math;
import 'dart:typed_data';
import 'dart:ui' as ui;

import 'package:flutter/foundation.dart' show compute;
import 'package:flutter/material.dart';
import 'package:image/image.dart' as img;

import '../../core/office_theme.dart';

/// The change that lays the four corners (top left, top right, bottom right, bottom left) on the corners of a flat [size].
Matrix4 flatten(List<Offset> c, Size size) {
  final [p0, p1, p2, p3] = c;
  final d1 = p1 - p2, d2 = p3 - p2, s = p0 - p1 + p2 - p3, det = d1.dx * d2.dy - d2.dx * d1.dy;
  final g = (s.dx * d2.dy - d2.dx * s.dy) / det, h = (d1.dx * s.dy - s.dx * d1.dy) / det;
  final unit = Matrix4(p1.dx - p0.dx + g * p1.dx, p1.dy - p0.dy + g * p1.dy, 0, g, p3.dx - p0.dx + h * p3.dx, p3.dy - p0.dy + h * p3.dy, 0, h, 0, 0, 1, 0, p0.dx, p0.dy, 0, 1);
  return Matrix4.diagonal3Values(size.width, size.height, 1)..multiply(Matrix4.inverted(unit));
}

/// Four corners that go round one way, none of them bent inwards or lying on another.
bool isCard(List<Offset> c) {
  for (var i = 0; i < 4; i++) {
    final a = c[(i + 1) % 4] - c[i], b = c[(i + 2) % 4] - c[(i + 1) % 4];
    if (a.distance < 40 || a.dx * b.dy - a.dy * b.dx <= a.distance * b.distance * 0.1) return false;
  }
  return true;
}

/// The size the flat card gets: as long as its longest sides were, within what a chat sends well.
Size cardSize(List<Offset> c) {
  final w = math.max((c[1] - c[0]).distance, (c[2] - c[3]).distance), h = math.max((c[3] - c[0]).distance, (c[2] - c[1]).distance), k = math.min(1.0, 1680 / math.max(w, h));
  return Size((w * k).roundToDouble().clamp(200, 1680), (h * k).roundToDouble().clamp(200, 1680));
}

Uint8List _jpeg((Uint8List, int, int) p) => img.encodeJpg(img.Image.fromBytes(width: p.$2, height: p.$3, bytes: p.$1.buffer, numChannels: 4, order: img.ChannelOrder.rgba), quality: 86);

/// The flat card as a file, with its pixels for finding its colour.
Future<({Uint8List jpeg, Uint8List rgba})> straightened(ui.Image photo, List<Offset> corners) async {
  final size = cardSize(corners), recorder = ui.PictureRecorder(), canvas = Canvas(recorder);
  canvas.clipRect(Offset.zero & size);
  canvas.drawRect(Offset.zero & size, Paint()..color = Colors.white);
  canvas.transform(flatten(corners, size).storage);
  canvas.drawImage(photo, Offset.zero, Paint()..filterQuality = FilterQuality.high);
  final drawn = recorder.endRecording(), flat = await drawn.toImage(size.width.toInt(), size.height.toInt()), data = await flat.toByteData(format: ui.ImageByteFormat.rawRgba);
  final rgba = data!.buffer.asUint8List();
  drawn.dispose();
  flat.dispose();
  return (jpeg: await compute(_jpeg, (rgba, size.width.toInt(), size.height.toInt())), rgba: rgba);
}

Future<ui.Image> _turned(ui.Image i) {
  final r = ui.PictureRecorder();
  Canvas(r)
    ..translate(i.height.toDouble(), 0)
    ..rotate(math.pi / 2)
    ..drawImage(i, Offset.zero, Paint());
  return r.endRecording().toImage(i.height, i.width);
}

/// Shows the photo with its four dots; closes with the flat card, or with nothing when the person leaves.
class StraightenPage extends StatefulWidget {
  const StraightenPage({super.key, required this.photo, this.whole = false});
  final ui.Image photo;

  /// A picture somebody designed is the card already: the dots start on its own corners.
  final bool whole;

  @override
  State<StraightenPage> createState() => _StraightenPageState();
}

class _StraightenPageState extends State<StraightenPage> {
  late ui.Image _photo = widget.photo;
  late List<Offset> _corners = _start(widget.whole ? 0 : 0.08);
  int? _held;
  bool _busy = false;
  String? _problem;

  List<Offset> _start(double inset) {
    final w = _photo.width.toDouble(), h = _photo.height.toDouble(), x = w * inset, y = h * inset;
    return <Offset>[Offset(x, y), Offset(w - x, y), Offset(w - x, h - y), Offset(x, h - y)];
  }

  Future<void> _turn() async {
    final now = await _turned(_photo);
    if (!mounted) return;
    setState(() {
      final h = _photo.height.toDouble();
      Offset at(Offset o) => Offset(h - o.dy, o.dx);
      final c = _corners.map(at).toList();
      _photo = now;
      _corners = <Offset>[c[3], c[0], c[1], c[2]];
    });
  }

  Future<void> _use() async {
    if (!isCard(_corners)) return setState(() => _problem = 'Put one dot on each corner of the card.');
    setState(() {
      _busy = true;
      _problem = null;
    });
    try {
      final flat = await straightened(_photo, _corners);
      if (mounted) Navigator.of(context).pop(flat);
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _busy = false;
        _problem = 'That picture could not be used. Try another photo.';
      });
    }
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        backgroundColor: OfficeColors.daylight,
        appBar: AppBar(title: const Text('Your printed card'), actions: [TextButton(key: const Key('straighten-turn'), onPressed: _busy ? null : _turn, child: const Text('Turn it'))]),
        body: SafeArea(
          child: Column(children: [
            const Padding(padding: EdgeInsets.fromLTRB(20, 4, 20, 10), child: Text('Drag each dot onto a corner of the card. I\'ll make it straight.', textAlign: TextAlign.center, style: TextStyle(fontSize: 15, color: OfficeColors.quiet))),
            Expanded(
              child: Padding(
                padding: const EdgeInsets.symmetric(horizontal: 24),
                child: LayoutBuilder(builder: (context, box) {
                  final k = math.min(box.maxWidth / _photo.width, box.maxHeight / _photo.height), size = Size(_photo.width * k, _photo.height * k);
                  return Center(
                    child: GestureDetector(
                      key: const Key('straighten'),
                      behavior: HitTestBehavior.opaque,
                      onPanDown: (d) {
                        var near = 0;
                        for (var i = 1; i < 4; i++) {
                          if ((_corners[i] * k - d.localPosition).distance < (_corners[near] * k - d.localPosition).distance) near = i;
                        }
                        setState(() => _held = near);
                      },
                      onPanUpdate: (d) => setState(() {
                        final i = _held;
                        if (i == null) return;
                        final to = _corners[i] + d.delta / k;
                        _corners = List<Offset>.of(_corners)..[i] = Offset(to.dx.clamp(0, _photo.width.toDouble()), to.dy.clamp(0, _photo.height.toDouble()));
                      }),
                      onPanEnd: (_) => setState(() => _held = null),
                      onPanCancel: () => setState(() => _held = null),
                      child: CustomPaint(size: size, painter: _Corners(_photo, _corners, k, _held)),
                    ),
                  );
                }),
              ),
            ),
            if (_problem != null) Padding(padding: const EdgeInsets.only(top: 8), child: Text(_problem!, key: const Key('straighten-problem'), style: const TextStyle(color: OfficeColors.care))),
            Padding(
              padding: const EdgeInsets.fromLTRB(20, 12, 20, 16),
              child: Wrap(alignment: WrapAlignment.spaceBetween, crossAxisAlignment: WrapCrossAlignment.center, spacing: 8, runSpacing: 4, children: [
                TextButton(key: const Key('straighten-whole'), onPressed: _busy ? null : () => setState(() => _corners = _start(0)), child: const Text('Use the whole picture')),
                FilledButton(key: const Key('straighten-use'), onPressed: _busy ? null : _use, style: FilledButton.styleFrom(backgroundColor: OfficeColors.act, minimumSize: const Size(0, 48)), child: Text(_busy ? 'One moment…' : 'This is my card')),
              ]),
            ),
          ]),
        ),
      );
}

class _Corners extends CustomPainter {
  const _Corners(this.photo, this.corners, this.k, this.held);
  final ui.Image photo;
  final List<Offset> corners;
  final double k;
  final int? held;

  @override
  void paint(Canvas canvas, Size size) {
    void draw() => canvas.drawImageRect(photo, Rect.fromLTWH(0, 0, photo.width.toDouble(), photo.height.toDouble()), Offset.zero & size, Paint()..filterQuality = FilterQuality.medium);
    draw();
    final c = <Offset>[for (final o in corners) o * k], card = Path()..addPolygon(c, true);
    canvas.drawPath(Path.combine(PathOperation.difference, Path()..addRect(Offset.zero & size), card), Paint()..color = const Color(0x8A000000));
    final line = Paint()
      ..color = Colors.white
      ..style = PaintingStyle.stroke
      ..strokeWidth = 2;
    canvas.drawPath(card, line);
    for (final o in c) {
      canvas.drawCircle(o, 13, Paint()..color = OfficeColors.act);
      canvas.drawCircle(o, 13, line);
    }
    // the finger hides the corner it holds, so it is shown larger, away from the finger
    final i = held;
    if (i == null) return;
    const r = 58.0, zoom = 2.5;
    final at = Offset(c[i].dx < size.width / 2 ? size.width - r - 8 : r + 8, r + 8);
    canvas.save();
    canvas.clipPath(Path()..addOval(Rect.fromCircle(center: at, radius: r)));
    canvas.drawColor(Colors.black, BlendMode.src);
    canvas.translate(at.dx, at.dy);
    canvas.scale(zoom);
    canvas.translate(-c[i].dx, -c[i].dy);
    draw();
    canvas.restore();
    canvas.drawCircle(at, r, line);
    canvas.drawLine(at - const Offset(10, 0), at + const Offset(10, 0), line);
    canvas.drawLine(at - const Offset(0, 10), at + const Offset(0, 10), line);
  }

  @override
  bool shouldRepaint(_Corners old) => true;
}
