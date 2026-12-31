// The margin wheel: a ruler on a wheel that slides under a fixed green mark, one thumb wide, where the round dial took half the screen. Sideways only, so the page still scrolls. It reports the margin the person asks for (0 to 60 percent,
// in halves); every price that goes with it is the engine's. The phone ticks at each whole point. A green dot is the margin usually made; a dark line is the margin it was at.
import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../../core/office_theme.dart';

const double wheelMax = 60;
const double _perPoint = 16;   // pixels for one percent

class MarginWheel extends StatefulWidget {
  const MarginWheel({super.key, required this.value, this.marker, this.usual, required this.enabled, required this.onChanged, required this.onEnd, this.showValue = true});
  final double value;
  final double? marker, usual;
  final bool enabled;

  /// While it turns.
  final ValueChanged<double> onChanged;

  /// When it is let go and has come to rest, or a step button was tapped.
  final ValueChanged<double> onEnd;

  /// False where the page says the percentage itself.
  final bool showValue;

  @override
  State<MarginWheel> createState() => _MarginWheelState();
}

class _MarginWheelState extends State<MarginWheel> with SingleTickerProviderStateMixin {
  late final AnimationController _run = AnimationController(vsync: this, duration: const Duration(milliseconds: 380))..addListener(_rolling);
  double _raw = 0, _from = 0, _to = 0;
  double? _last;

  @override
  void dispose() {
    _run.dispose();
    super.dispose();
  }

  void _show(double raw) {
    _raw = raw.clamp(0, wheelMax).toDouble();
    final next = (_raw * 2).round() / 2;
    if (next == _last) return;
    if (_last != null && next.floor() != _last!.floor()) HapticFeedback.selectionClick();
    _last = next;
    widget.onChanged(next);
  }

  void _rolling() => _show(_from + (_to - _from) * Curves.easeOutCubic.transform(_run.value));

  void _start(DragStartDetails d) {
    _run.stop();
    _raw = widget.value.clamp(0, wheelMax).toDouble();
    _last = null;
  }

  void _let(double velocity) {
    if (_last == null) return;
    _from = _raw;
    _to = (_raw - velocity * 0.11 / _perPoint).clamp(0, wheelMax).toDouble();
    if (velocity.abs() < 250 || MediaQuery.maybeDisableAnimationsOf(context) == true) return widget.onEnd(_last!);
    _run.forward(from: 0).whenComplete(() {
      if (mounted && _last != null) widget.onEnd(_last!);
    });
  }

  void _step(double by) {
    if (!widget.enabled) return;
    final next = (widget.value + by).clamp(0, wheelMax).toDouble();
    HapticFeedback.selectionClick();
    widget.onChanged(next);
    widget.onEnd(next);
  }

  Widget _button(Key key, String label, IconData icon, double by) => IconButton(key: key, tooltip: label, onPressed: widget.enabled ? () => _step(by) : null, icon: Icon(icon, color: OfficeColors.ink), constraints: const BoxConstraints(minWidth: 48, minHeight: 48));

  @override
  Widget build(BuildContext context) {
    final on = widget.enabled;
    return Column(mainAxisSize: MainAxisSize.min, children: [
      Row(mainAxisAlignment: MainAxisAlignment.spaceBetween, children: [
        _button(const Key('margin-minus'), 'Lower the margin by one point', Icons.remove, -1),
        Flexible(
          child: Column(mainAxisSize: MainAxisSize.min, children: [
            FittedBox(fit: BoxFit.scaleDown, child: Text('${widget.value.toStringAsFixed(1)}%', key: Key(widget.showValue ? 'margin-value' : 'margin-now'), style: officeFigure(size: 32))),
            Text(widget.usual != null && (widget.usual! - widget.value).abs() < 0.25 ? 'your usual' : 'you keep', style: const TextStyle(fontSize: 14, color: OfficeColors.quiet)),
          ]),
        ),
        _button(const Key('margin-plus'), 'Raise the margin by one point', Icons.add, 1),
      ]),
      const SizedBox(height: 6),
      Row(children: [
        Expanded(
          child: Semantics(
            slider: true,
            label: 'Margin',
            value: '${widget.value.toStringAsFixed(1)} percent',
            increasedValue: '${math.min(widget.value + 1, wheelMax).toStringAsFixed(1)} percent',
            decreasedValue: '${math.max(widget.value - 1, 0).toStringAsFixed(1)} percent',
            onIncrease: on ? () => _step(1) : null,
            onDecrease: on ? () => _step(-1) : null,
            child: GestureDetector(
              key: const Key('margin-dial'),
              behavior: HitTestBehavior.opaque,
              onHorizontalDragStart: on ? _start : null,
              onHorizontalDragUpdate: on ? (d) => _show(_raw - d.delta.dx / _perPoint) : null,
              onHorizontalDragEnd: on ? (d) => _let(d.primaryVelocity ?? 0) : null,
              onHorizontalDragCancel: on ? () => _let(0) : null,
              child: ClipRRect(
                borderRadius: BorderRadius.circular(12),
                child: SizedBox(height: 54, width: double.infinity, child: CustomPaint(painter: _WheelPainter(widget.value, widget.marker, widget.usual, on))),
              ),
            ),
          ),
        ),
      ]),
      if (widget.usual != null && (widget.usual! - widget.value).abs() >= 0.25) TextButton(key: const Key('margin-usual'), onPressed: on ? () => _step(widget.usual! - widget.value) : null, child: Text('Back to your usual ${widget.usual!.toStringAsFixed(widget.usual! % 1 == 0 ? 0 : 1)}%')),
    ]);
  }
}

class _WheelPainter extends CustomPainter {
  _WheelPainter(this.value, this.marker, this.usual, this.on);
  final double value;
  final double? marker, usual;
  final bool on;

  @override
  void paint(Canvas canvas, Size size) {
    final area = Offset.zero & size, mid = size.width / 2;
    canvas.drawRect(area, Paint()..color = OfficeColors.paper);
    double at(double v) => mid + (v - value) * _perPoint;
    final tick = Paint()..color = OfficeColors.quiet..strokeWidth = 1..strokeCap = StrokeCap.round, big = Paint()..color = OfficeColors.quiet..strokeWidth = 2..strokeCap = StrokeCap.round;
    final first = math.max(0, ((value - mid / _perPoint) * 2).floor() - 2), last = math.min((wheelMax * 2).toInt(), ((value + mid / _perPoint) * 2).ceil() + 2);
    for (var h = first; h <= last; h++) {
      final x = at(h / 2), five = h % 10 == 0;
      canvas.drawLine(Offset(x, 0), Offset(x, five ? 22 : h.isEven ? 14 : 8), five ? big : tick);
      if (!five) continue;
      final word = TextPainter(text: TextSpan(text: '${h ~/ 2}', style: const TextStyle(fontFamily: 'DM Sans', fontSize: 13, color: OfficeColors.quiet)), textDirection: TextDirection.ltr)..layout();
      word.paint(canvas, Offset(x - word.width / 2, size.height - word.height - 2));
    }
    // the ruler goes away to both sides
    canvas.drawRect(area, Paint()..shader = const LinearGradient(colors: <Color>[OfficeColors.paper, Color(0x00FFFFFF), Color(0x00FFFFFF), OfficeColors.paper], stops: <double>[0, 0.25, 0.75, 1]).createShader(area));
    if (marker != null) canvas.drawLine(Offset(at(marker!), 0), Offset(at(marker!), 30), Paint()..color = OfficeColors.ink..strokeWidth = 2.5);
    if (usual != null) canvas.drawCircle(Offset(at(usual!), 29), 3.5, Paint()..color = OfficeColors.good);
    canvas.drawLine(Offset(mid, 0), Offset(mid, 33), Paint()..color = on ? OfficeColors.good : OfficeColors.edge..strokeWidth = 3..strokeCap = StrokeCap.round);
  }

  @override
  bool shouldRepaint(_WheelPainter old) => old.value != value || old.marker != marker || old.usual != usual || old.on != on;
}
