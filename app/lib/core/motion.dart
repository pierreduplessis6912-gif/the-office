// The one motion file (scope, "Motion"): three durations and one curve. Nothing in the app picks its own timing; it asks here. When the phone asks for reduced motion, every duration is zero and a repeating animation holds still.
import 'package:flutter/widgets.dart';

import '../accessibility.dart';

class OfficeMotion {
  /// A screen or piece fading in or out.
  static const Duration fade = Duration(milliseconds: 350);

  /// The orb moving from one place or state to another.
  static const Duration orbMove = Duration(milliseconds: 700);

  /// An ember lighting or dimming.
  static const Duration ember = Duration(milliseconds: 600);

  /// The only curve.
  static const Curve curve = Curves.easeOut;

  /// [d], or zero when the phone asks apps to remove animations.
  static Duration of(BuildContext context, Duration d) => reducedMotion(context) ? Duration.zero : d;
}
