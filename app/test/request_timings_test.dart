// lib/core/request_timings.dart: how long each request took, per label, bounded, labels and milliseconds only.
import 'package:flutter_test/flutter_test.dart';
import 'package:the_office/core/request_timings.dart';

void main() {
  test('finds the slowest and the middle request for a label', () {
    final t = RequestTimings();
    for (final ms in <int>[120, 80, 300, 100, 90]) {
      t.record('/engine/invoices', ms);
    }
    t.record('/engine/parties', 40);
    expect(t.slowest('/engine/invoices'), 300);
    expect(t.median('/engine/invoices'), 100);
    expect(t.slowest('/engine/parties'), 40);
    expect(t.slowest('/engine/nothing'), isNull);
    expect(t.median('/engine/nothing'), isNull);
  });

  test('keeps only the newest samples', () {
    final t = RequestTimings(maxSamples: 3);
    for (var i = 1; i <= 5; i++) {
      t.record('x', i);
    }
    expect(t.samples.map((s) => s.millis).toList(), <int>[3, 4, 5]);
  });
}
