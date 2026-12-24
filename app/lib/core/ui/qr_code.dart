// A square code somebody else's phone can scan from this screen: made on the phone, from the address alone.
import 'package:barcode/barcode.dart';
import 'package:flutter/material.dart';

class QrCode extends StatelessWidget {
  const QrCode(this.data, {super.key, this.size = 240});
  final String data;
  final double size;

  @override
  Widget build(BuildContext context) => Semantics(
        label: 'A code to scan',
        image: true,
        // always dark on white with a clear edge, whatever the screen's colours: a camera needs it
        child: Container(color: Colors.white, padding: const EdgeInsets.all(18), child: CustomPaint(size: Size.square(size), painter: _QrPainter(data))),
      );
}

class _QrPainter extends CustomPainter {
  _QrPainter(this.data);
  final String data;

  @override
  void paint(Canvas canvas, Size size) {
    final ink = Paint()
      ..color = Colors.black
      ..isAntiAlias = false;
    for (final e in Barcode.qrCode().make(data, width: size.width, height: size.height)) {
      if (e is BarcodeBar && e.black) canvas.drawRect(Rect.fromLTWH(e.left, e.top, e.width, e.height), ink);
    }
  }

  @override
  bool shouldRepaint(_QrPainter old) => old.data != data;
}
