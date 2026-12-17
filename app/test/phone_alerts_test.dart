import 'package:flutter_test/flutter_test.dart';
import 'package:the_office/data/phone_alerts.dart';
import 'package:the_office/data/reminders.dart';

Reminder r(int id, String text, {String? day, String? time, String status = 'open', String? where}) => Reminder(id: id, text: text, dueOn: day, dueTime: time, status: status, aboutLabel: where);

void main() {
  final now = DateTime(2026, 12, 17, 12, 0);

  test('only open reminders with a day AND a time still ahead ring, soonest first', () {
    final plan = planAlerts([
      r(1, 'Call the accountant', day: '2026-12-18', time: '08:00'),
      r(2, 'Order trims', day: '2026-12-17', time: '14:00', where: 'Mkize: invoice 31'),
      r(3, 'All day thing', day: '2026-12-18'),
      r(4, 'No day', time: '09:00'),
      r(5, 'Already gone', day: '2026-12-17', time: '09:00'),
      r(6, 'Ticked', day: '2026-12-18', time: '10:00', status: 'done'),
      r(7, 'Not a time', day: '2026-12-18', time: '8am'),
    ], now);
    expect(plan.map((a) => a.reminderId), [2, 1]);
    expect(plan[0].title, 'Order trims');
    expect(plan[0].body, 'Mkize: invoice 31 · 14:00');
    expect(plan[1].body, 'General · 08:00');
    expect(plan[0].wall, DateTime(2026, 12, 17, 14, 0));
  });

  test('a minute that is now or past does not ring, and the phone is never given more than it can hold', () {
    expect(planAlerts([r(1, 'x', day: '2026-12-17', time: '12:00')], now), isEmpty);
    final many = [for (var i = 1; i <= 80; i++) r(i, 'item $i', day: '2026-12-${18 + i % 10}', time: '08:00')];
    expect(planAlerts(many, now).length, maxPhoneAlerts);
  });

  test('where there is no phone alarm, reconciling does nothing and says nothing', () async {
    await const NoPhoneAlerts().reconcile(planAlerts([r(1, 'x', day: '2026-12-18', time: '08:00')], now));
  });
}
