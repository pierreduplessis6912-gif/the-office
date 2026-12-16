import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:the_office/core/motion.dart';

void main() {
  testWidgets('durations are the agreed three, and zero when motion is reduced', (tester) async {
    late Duration normal;
    late Duration reduced;
    await tester.pumpWidget(MaterialApp(home: Builder(builder: (c) {
      normal = OfficeMotion.of(c, OfficeMotion.orbMove);
      return MediaQuery(data: const MediaQueryData(disableAnimations: true), child: Builder(builder: (c2) {
        reduced = OfficeMotion.of(c2, OfficeMotion.orbMove);
        return const SizedBox();
      }));
    })));
    expect(OfficeMotion.fade.inMilliseconds, 350);
    expect(OfficeMotion.ember.inMilliseconds, 600);
    expect(normal.inMilliseconds, 700);
    expect(reduced, Duration.zero);
  });
}
