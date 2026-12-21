// The margin dial: a ring you turn with a finger, or step with the minus and plus. It only reports the margin the person asked for (a number between 0 and 60, in half points); the ENGINE works out the price at that margin.
// A small tick of the phone at every whole point is the fidget-toy feel. The line on the ring marks the margin the quote was made at.
import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

const double dialMax = 60;
const double _startDeg = 135;
const double _sweepDeg = 270;

class MarginDial extends StatelessWidget {
  final double value;
  final double? marker; // the margin as quoted
  final double? usual; // the margin normally made on this product: a second, softer marker to snap to
  final bool enabled;
  final ValueChanged<double> onChanged; // while turning
  final ValueChanged<double> onEnd; // when let go, or a step button is tapped
  const MarginDial({super.key, required this.value, required this.marker, this.usual, required this.enabled, required this.onChanged, required this.onEnd});

  double _from(Offset local, Size size) {
    final c = Offset(size.width / 2, size.height / 2);
    final d = local - c;
    var deg = math.atan2(d.dy, d.dx) * 180 / math.pi - _startDeg;
    deg = (deg % 360 + 360) % 360;
    if (deg > _sweepDeg) deg = deg > _sweepDeg + (360 - _sweepDeg) / 2 ? 0 : _sweepDeg;
    return (deg / _sweepDeg * dialMax * 2).round() / 2;
  }

  void _turn(Offset local, Size size) {
    if (!enabled) return;
    final next = _from(local, size);
    if (next != value) {
      if (next.floor() != value.floor()) HapticFeedback.selectionClick();
      onChanged(next);
    }
  }

  void _step(double by) {
    if (!enabled) return;
    final next = (value + by).clamp(0, dialMax).toDouble();
    HapticFeedback.selectionClick();
    onChanged(next);
    onEnd(next);
  }

  @override
  Widget build(BuildContext context) {
    return SizedBox(
      width: 260,
      height: 260,
      child: LayoutBuilder(builder: (context, box) {
        final size = Size(box.maxWidth, box.maxHeight);
        return GestureDetector(
          key: const Key('margin-dial'),
          behavior: HitTestBehavior.opaque,
          onPanStart: (d) => _turn(d.localPosition, size),
          onPanUpdate: (d) => _turn(d.localPosition, size),
          onPanEnd: (_) => enabled ? onEnd(value) : null,
          onTapUp: (d) {
            _turn(d.localPosition, size);
          },
          child: Stack(alignment: Alignment.center, children: [
            CustomPaint(size: size, painter: _DialPainter(value: value, marker: marker, usual: usual, enabled: enabled)),
            Column(mainAxisSize: MainAxisSize.min, children: [
              Row(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.baseline, textBaseline: TextBaseline.alphabetic, children: [
                Text(value.toStringAsFixed(1), key: const Key('margin-value'), style: const TextStyle(fontSize: 52, fontWeight: FontWeight.w700, color: Color(0xFF2A2620))),
                const Text('%', style: TextStyle(fontSize: 24, fontWeight: FontWeight.w600, color: Color(0xFF2A2620))),
              ]),
              const Text('margin', style: TextStyle(fontSize: 13, color: Color(0xFF6B6256))),
              const SizedBox(height: 8),
              Row(mainAxisSize: MainAxisSize.min, children: [
                _stepButton(const Key('margin-minus'), 'Lower the margin by one point', '\u2212', () => _step(-1)),
                const SizedBox(width: 56),
                _stepButton(const Key('margin-plus'), 'Raise the margin by one point', '+', () => _step(1)),
              ]),
            ]),
          ]),
        );
      }),
    );
  }

  Widget _stepButton(Key key, String label, String glyph, VoidCallback onTap) {
    return Semantics(
      button: true,
      label: label,
      child: Material(
        color: Colors.white,
        shape: const CircleBorder(side: BorderSide(color: Color(0xFFCDBFA6), width: 1.5)),
        child: InkWell(key: key, customBorder: const CircleBorder(), onTap: enabled ? onTap : null, child: SizedBox(width: 48, height: 48, child: Center(child: Text(glyph, style: const TextStyle(fontSize: 24, color: Color(0xFF2A2620)))))),
      ),
    );
  }
}

class _DialPainter extends CustomPainter {
  final double value;
  final double? marker;
  final double? usual;
  final bool enabled;
  _DialPainter({required this.value, required this.marker, this.usual, required this.enabled});

  Offset _at(Offset c, double r, double v) {
    final a = (_startDeg + v.clamp(0, dialMax) / dialMax * _sweepDeg) * math.pi / 180;
    return Offset(c.dx + r * math.cos(a), c.dy + r * math.sin(a));
  }

  @override
  void paint(Canvas canvas, Size size) {
    final c = Offset(size.width / 2, size.height / 2);
    final r = size.width / 2 - 22;
    final rect = Rect.fromCircle(center: c, radius: r);
    final track = Paint()..style = PaintingStyle.stroke..strokeWidth = 16..strokeCap = StrokeCap.round..color = const Color(0xFFE7DBC5);
    canvas.drawArc(rect, _startDeg * math.pi / 180, _sweepDeg * math.pi / 180, false, track);
    final fill = Paint()..style = PaintingStyle.stroke..strokeWidth = 16..strokeCap = StrokeCap.round..color = enabled ? const Color(0xFFD2542A) : const Color(0xFFB9AE9B);
    canvas.drawArc(rect, _startDeg * math.pi / 180, value.clamp(0, dialMax) / dialMax * _sweepDeg * math.pi / 180, false, fill);
    final tick = Paint()..color = const Color(0xFF8A7C68)..strokeWidth = 1.5..strokeCap = StrokeCap.round;
    for (var p = 0; p <= 60; p += 5) {
      canvas.drawLine(_at(c, r - 18, p.toDouble()), _at(c, r - 10, p.toDouble()), tick);
    }
    if (usual != null) {
      canvas.drawLine(_at(c, r + 14, usual!), _at(c, r + 24, usual!), Paint()..color = const Color(0xFFD2542A)..strokeWidth = 4..strokeCap = StrokeCap.round);
    }
    if (marker != null) {
      canvas.drawLine(_at(c, r + 14, marker!), _at(c, r + 24, marker!), Paint()..color = const Color(0xFF2A2620)..strokeWidth = 2.5..strokeCap = StrokeCap.round);
    }
    final k = _at(c, r, value);
    canvas.drawCircle(k, 17, Paint()..color = Colors.white);
    canvas.drawCircle(k, 17, Paint()..style = PaintingStyle.stroke..strokeWidth = 2.5..color = const Color(0xFF2A2620));
    canvas.drawCircle(k, 5, Paint()..color = enabled ? const Color(0xFFD2542A) : const Color(0xFF8A7C68));
  }

  @override
  bool shouldRepaint(_DialPainter old) => old.value != value || old.marker != marker || old.usual != usual || old.enabled != enabled;
}
