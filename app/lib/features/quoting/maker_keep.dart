// What is kept, as the button the margin wheel folds into: the percent, the rand, and a small picture of the wheel with the word Change, so that it is plain what a tap does. The first time the wheel folds away the button beats twice, to show where it went.
import 'package:flutter/material.dart';

import '../../core/office_theme.dart';

const Color _good = Color(0xFF2F6B46);

class KeepButton extends StatefulWidget {
  const KeepButton({super.key, required this.percent, required this.kept, required this.loses, required this.open, required this.beat, required this.onTap});
  final String percent, kept;

  /// The wheel is open under it; and it was folded away for the first time just now.
  final bool loses, open, beat;
  final VoidCallback? onTap;

  @override
  State<KeepButton> createState() => _KeepButtonState();
}

class _KeepButtonState extends State<KeepButton> with SingleTickerProviderStateMixin {
  late final AnimationController _pulse = AnimationController(vsync: this, duration: const Duration(milliseconds: 1400));

  @override
  void didUpdateWidget(KeepButton old) {
    super.didUpdateWidget(old);
    if (widget.beat && !old.beat && MediaQuery.maybeDisableAnimationsOf(context) != true) _pulse.forward(from: 0);
  }

  @override
  void dispose() {
    _pulse.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => MediaQuery.withClampedTextScaling(
        maxScaleFactor: 1.2,   // beside the total there is room for no more; the lines above say the same in full size
        child: AnimatedBuilder(
          animation: _pulse,
          builder: (context, _) {
            final t = (_pulse.value * 2) % 1, up = 1 - (2 * t - 1).abs(), hot = widget.open || (_pulse.isAnimating && up > 0.3);
            return Transform.scale(
              scale: 1 + 0.05 * up,
              child: Semantics(
                button: true,
                expanded: widget.open,
                label: 'You keep ${widget.percent}, ${widget.kept}. ${widget.open ? 'Close the margin wheel' : 'Change the margin'}',
                excludeSemantics: true,
                child: Material(
                  color: hot ? OfficeColors.chosen : OfficeColors.daylight,
                  shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(26), side: BorderSide(color: hot ? OfficeColors.act : OfficeColors.edge)),
                  child: InkWell(
                    key: const Key('maker-keep'),
                    borderRadius: BorderRadius.circular(26),
                    onTap: widget.onTap,
                    child: Padding(
                      padding: const EdgeInsets.symmetric(horizontal: 13, vertical: 6),
                      child: IntrinsicHeight(
                        child: Row(mainAxisSize: MainAxisSize.min, children: [
                          Column(mainAxisAlignment: MainAxisAlignment.center, crossAxisAlignment: CrossAxisAlignment.end, children: [
                            Text('Keep ${widget.percent}', key: const Key('maker-keep-percent'), style: const TextStyle(fontSize: 14, height: 1.3, color: OfficeColors.quiet)),
                            Text(widget.kept, key: const Key('maker-kept'), style: TextStyle(fontSize: 17, height: 1.25, fontWeight: FontWeight.w700, color: widget.loses ? OfficeColors.care : _good)),
                          ]),
                          if (!widget.open) ...[
                            const VerticalDivider(width: 19, thickness: 1, color: OfficeColors.edge),
                            const Column(mainAxisAlignment: MainAxisAlignment.center, children: [
                              SizedBox(width: 38, height: 17, child: CustomPaint(painter: _SmallWheel())),
                              Text('Change', style: TextStyle(fontSize: 14, height: 1.3, fontWeight: FontWeight.w600, color: OfficeColors.act)),
                            ]),
                          ],
                        ]),
                      ),
                    ),
                  ),
                ),
              ),
            );
          },
        ),
      );
}

class _SmallWheel extends CustomPainter {
  const _SmallWheel();
  @override
  void paint(Canvas canvas, Size size) {
    final tick = Paint()..color = OfficeColors.quiet..strokeWidth = 1.5..strokeCap = StrokeCap.round;
    for (final (x, to) in const <(double, double)>[(3, 7), (9, 10), (14, 7), (24, 7), (29, 10), (35, 7)]) {
      canvas.drawLine(Offset(x, 2), Offset(x, to), tick);
    }
    canvas.drawLine(const Offset(19, 2), const Offset(19, 15), Paint()..color = OfficeColors.act..strokeWidth = 3..strokeCap = StrokeCap.round);
  }

  @override
  bool shouldRepaint(_SmallWheel old) => false;
}
