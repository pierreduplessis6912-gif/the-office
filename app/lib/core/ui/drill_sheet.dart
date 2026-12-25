// DrillSheet: the card that opens when something is tapped for more. It unfolds from the thing tapped (scaling out of that spot on the orb's curve), the room behind turns soft and warm instead of dark, and a swipe down puts it away (a card too long for the screen scrolls first, and is closed by tapping outside it). Inside it reads like a sheet of paper: a sentence first, the figure at size, hairline-ruled lines, the proof at the foot. No tabs, no pills.
import 'dart:ui' show ImageFilter;

import 'package:flutter/material.dart';

import '../motion.dart';
import '../office_theme.dart';

/// The centre of the widget [context] belongs to, in screen terms: where a card should unfold from.
Offset originOf(BuildContext context) {
  final box = context.findRenderObject();
  if (box is! RenderBox || !box.hasSize) return Offset.zero;
  return box.localToGlobal(box.size.center(Offset.zero));
}

/// Opens [builder]'s card, unfolding from [origin] (or the middle of the screen when null).
Future<void> showDrill(BuildContext context, {required WidgetBuilder builder, Offset? origin, String label = 'Details'}) {
  final size = MediaQuery.sizeOf(context);
  final o = origin ?? Offset(size.width / 2, size.height / 2);
  final align = Alignment((o.dx / size.width) * 2 - 1, (o.dy / size.height) * 2 - 1);
  final reduced = MediaQuery.maybeDisableAnimationsOf(context) ?? false;
  return Navigator.of(context).push(PageRouteBuilder<void>(
    opaque: false,
    barrierDismissible: true,
    barrierLabel: 'Close $label',
    barrierColor: Colors.transparent,
    transitionDuration: reduced ? Duration.zero : OfficeMotion.orbMove,
    reverseTransitionDuration: reduced ? Duration.zero : OfficeMotion.fade,
    pageBuilder: (c, a, b) => _Sheet(label: label, child: builder(c)),
    transitionsBuilder: (c, anim, sec, child) {
      final t = CurvedAnimation(parent: anim, curve: OfficeMotion.curve, reverseCurve: OfficeMotion.curve);
      return Stack(children: [
        Positioned.fill(
          child: FadeTransition(
            opacity: t,
            child: BackdropFilter(filter: ImageFilter.blur(sigmaX: 7, sigmaY: 7), child: ColoredBox(color: OfficeColors.daylight.withAlpha(214))),
          ),
        ),
        FadeTransition(opacity: t, child: ScaleTransition(alignment: align, scale: Tween<double>(begin: 0.82, end: 1).animate(t), child: child)),
      ]);
    },
  ));
}

class _Sheet extends StatefulWidget {
  const _Sheet({required this.label, required this.child});
  final String label;
  final Widget child;

  @override
  State<_Sheet> createState() => _SheetState();
}

class _SheetState extends State<_Sheet> {
  // Raw touches, so a scroll view inside cannot take the gesture away. A downward pull of 90 pixels that began with the card at its top puts it away.
  bool _atTop = true;
  bool _startedAtTop = true;
  double _pulled = 0;

  @override
  Widget build(BuildContext context) {
    return Stack(children: [
      Positioned.fill(child: Semantics(button: true, label: 'Close ${widget.label}', child: GestureDetector(behavior: HitTestBehavior.opaque, onTap: () => Navigator.of(context).maybePop()))),
      SafeArea(
        child: Align(
          alignment: Alignment.bottomCenter,
          child: NotificationListener<ScrollNotification>(
            onNotification: (n) {
              _atTop = n.metrics.pixels <= 0.5;
              return false;
            },
            child: Listener(
              onPointerDown: (_) {
                _startedAtTop = _atTop;
                _pulled = 0;
              },
              onPointerMove: (e) => _pulled += e.delta.dy,
              onPointerUp: (_) {
                if (_startedAtTop && _pulled > 90) Navigator.of(context).maybePop();
              },
              child: Padding(
                padding: const EdgeInsets.fromLTRB(14, 40, 14, 14),
                child: Semantics(scopesRoute: true, namesRoute: true, explicitChildNodes: true, label: widget.label, child: widget.child),
              ),
            ),
          ),
        ),
      ),
    ]);
  }
}

/// The paper itself: warm, softly lit, a hairline edge, room to breathe. Scrolls when the content is long.
class DrillCard extends StatelessWidget {
  const DrillCard({super.key, required this.children});
  final List<Widget> children;

  @override
  Widget build(BuildContext context) {
    return DecoratedBox(
      decoration: BoxDecoration(
        color: OfficeColors.paper,
        borderRadius: BorderRadius.circular(26),
        border: Border.all(color: OfficeColors.line),
        boxShadow: [BoxShadow(color: OfficeColors.ink.withAlpha(22), blurRadius: 40, offset: const Offset(0, 14))],
      ),
      child: Material(
        type: MaterialType.transparency,
        child: ConstrainedBox(
          constraints: BoxConstraints(maxHeight: MediaQuery.sizeOf(context).height * 0.82, maxWidth: 560),
          child: SingleChildScrollView(
            padding: const EdgeInsets.fromLTRB(26, 12, 26, 26),
            child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              Center(child: Container(width: 38, height: 4, margin: const EdgeInsets.only(bottom: 18), decoration: BoxDecoration(color: OfficeColors.line, borderRadius: BorderRadius.circular(2)))),
              ...children,
            ]),
          ),
        ),
      ),
    );
  }
}

/// The opening sentence of a card, in the serif.
class DrillStory extends StatelessWidget {
  const DrillStory(this.text, {super.key});
  final String text;

  @override
  Widget build(BuildContext context) => Padding(padding: const EdgeInsets.only(bottom: 18), child: Text(text, style: officeFigure(size: text.length > 140 ? 17 : 22).copyWith(fontWeight: FontWeight.w500, height: 1.35)));
}

/// One hairline-ruled line: a quiet label, the value at the right. Optional bold for a total.
class Ruled extends StatelessWidget {
  const Ruled(this.label, this.value, {super.key, this.strong = false});
  final String label;
  final String value;
  final bool strong;

  @override
  Widget build(BuildContext context) {
    return Semantics(
      label: '$label, $value',
      excludeSemantics: true,
      child: Container(
        padding: const EdgeInsets.symmetric(vertical: 11),
        decoration: const BoxDecoration(border: Border(bottom: BorderSide(color: OfficeColors.line, width: 0.8))),
        child: Row(crossAxisAlignment: CrossAxisAlignment.baseline, textBaseline: TextBaseline.alphabetic, children: [
          Expanded(child: Text(label, style: TextStyle(fontSize: 14, color: strong ? OfficeColors.ink : OfficeColors.quiet, fontWeight: strong ? FontWeight.w600 : FontWeight.w400))),
          const SizedBox(width: 12),
          Expanded(flex: 2, child: Text(value, textAlign: TextAlign.right, style: TextStyle(fontSize: 15, color: OfficeColors.ink, fontWeight: strong ? FontWeight.w600 : FontWeight.w400))),
        ]),
      ),
    );
  }
}

/// The one quiet action a card may carry.
class DrillAction extends StatelessWidget {
  const DrillAction(this.label, {super.key, required this.onTap});
  final String label;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return Align(
      alignment: Alignment.centerLeft,
      child: Semantics(
        button: true,
        label: label,
        excludeSemantics: true,
        onTap: onTap,
        child: InkWell(onTap: onTap, borderRadius: BorderRadius.circular(8), child: ConstrainedBox(constraints: const BoxConstraints(minHeight: 48), child: Center(widthFactor: 1, child: Text('$label  →', style: const TextStyle(fontSize: 15, color: OfficeColors.orb, fontWeight: FontWeight.w600))))),
      ),
    );
  }
}
