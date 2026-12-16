// OrbView: the orb in four states. One animation controller drives the breathing; it stops when the app goes to the background and holds still when the phone asks for reduced motion. The picture is a painter (a radial gradient), not a shader, so it is cheap on a low-end phone.
import 'dart:math' as math;

import 'package:flutter/widgets.dart';

import '../../accessibility.dart';
import '../motion.dart';
import '../office_theme.dart';

enum OrbState { rest, listening, thinking, small }

String orbLabel(OrbState s) => switch (s) {
      OrbState.rest => 'The Office, ready',
      OrbState.listening => 'The Office, listening',
      OrbState.thinking => 'The Office, working on it',
      OrbState.small => 'The Office',
    };

class OrbView extends StatefulWidget {
  const OrbView({super.key, this.state = OrbState.rest, this.size = 160, this.onTap});
  final OrbState state;
  final double size;
  final VoidCallback? onTap;

  @override
  State<OrbView> createState() => _OrbViewState();
}

class _OrbViewState extends State<OrbView> with SingleTickerProviderStateMixin, WidgetsBindingObserver {
  late final AnimationController _c = AnimationController(vsync: this, duration: const Duration(milliseconds: 3200));
  bool _foreground = true;
  bool _reduced = false;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState s) {
    _foreground = s == AppLifecycleState.resumed;
    _sync();
  }

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    _reduced = reducedMotion(context);
    _sync();
  }

  void _sync() {
    final shouldRun = _foreground && !_reduced;
    if (shouldRun && !_c.isAnimating) {
      _c.repeat(reverse: true);
    } else if (!shouldRun && _c.isAnimating) {
      _c.stop();
    }
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _c.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final target = widget.state == OrbState.small ? widget.size * 0.4 : widget.size;
    return Semantics(
      button: widget.onTap != null,
      label: orbLabel(widget.state),
      onTap: widget.onTap,
      excludeSemantics: true,
      child: GestureDetector(
        onTap: widget.onTap,
        child: AnimatedContainer(
          duration: OfficeMotion.of(context, OfficeMotion.orbMove),
          curve: OfficeMotion.curve,
          width: target,
          height: target,
          child: AnimatedBuilder(
            animation: _c,
            builder: (_, __) => CustomPaint(painter: OrbPainter(state: widget.state, t: _c.value)),
          ),
        ),
      ),
    );
  }
}

class OrbPainter extends CustomPainter {
  OrbPainter({required this.state, required this.t});
  final OrbState state;
  final double t;

  @override
  void paint(Canvas canvas, Size size) {
    final c = size.center(Offset.zero);
    final r = size.shortestSide / 2;
    // Listening breathes widest, thinking fastest-looking (a brighter core), rest and small gently.
    final depth = switch (state) { OrbState.listening => 0.10, OrbState.thinking => 0.06, _ => 0.04 };
    final k = 1 - depth * (0.5 - t).abs() * 2;
    final glow = Paint()
      ..shader = RadialGradient(colors: [OfficeColors.ember.withAlpha(89), OfficeColors.ember.withAlpha(0)]).createShader(Rect.fromCircle(center: c, radius: r));
    canvas.drawCircle(c, r, glow);
    final body = Paint()
      ..shader = RadialGradient(
        center: const Alignment(-0.3, -0.35),
        colors: [state == OrbState.thinking ? OfficeColors.ember : const Color(0xFFE2694A), OfficeColors.orb, const Color(0xFF8E2F1C)],
        stops: const [0.0, 0.6, 1.0],
      ).createShader(Rect.fromCircle(center: c, radius: r * 0.72 * k));
    canvas.drawCircle(c, r * 0.72 * k, body);
    if (state == OrbState.listening) {
      final ring = Paint()
        ..style = PaintingStyle.stroke
        ..strokeWidth = 2
        ..color = OfficeColors.orb.withAlpha((89 * (1 - t)).round());
      canvas.drawCircle(c, r * (0.78 + 0.2 * t), ring);
    }
    if (state == OrbState.thinking) {
      final arc = Paint()
        ..style = PaintingStyle.stroke
        ..strokeWidth = 3
        ..strokeCap = StrokeCap.round
        ..color = OfficeColors.ember;
      canvas.drawArc(Rect.fromCircle(center: c, radius: r * 0.86), t * math.pi * 2, math.pi / 2, false, arc);
    }
  }

  @override
  bool shouldRepaint(OrbPainter old) => old.state != state || old.t != t;
}
