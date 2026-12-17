import 'package:flutter_test/flutter_test.dart';
import 'package:the_office/data/orb_reply.dart';
import 'package:the_office/data/reminders.dart';

Map<String, Object?> rem(int id, String text, {String? due, bool overdue = false, String? label, String status = 'open'}) =>
    <String, Object?>{'id': id, 'text': text, 'dueOn': due, 'overdue': overdue, 'status': status, 'aboutLabel': label, 'about': label == null ? null : <String, Object?>{'kind': 'job', 'id': 4}};

void main() {
  final today = DateTime(2026, 12, 17);

  test('dueWords: today, tomorrow, a weekday, a date, and late', () {
    expect(dueWords(null, today), isNull);
    expect(dueWords('2026-12-17', today), 'Today');
    expect(dueWords('2026-12-18', today), 'Tomorrow');
    expect(dueWords('2026-12-20', today), 'Sun');
    expect(dueWords('2026-12-30', today), '30 Dec');
    expect(dueWords('2026-12-16', today), '1 day late');
    expect(dueWords('2026-12-12', today), '5 days late');
    expect(dueWords('garbage', today), isNull);
  });

  test('whenWords adds the time to the day, but not to a late one', () {
    expect(whenWords('2026-12-18', '08:30', today), 'Tomorrow, 08:30');
    expect(whenWords('2026-12-18', null, today), 'Tomorrow');
    expect(whenWords('2026-12-12', '08:30', today), '5 days late');
    expect(whenWords(null, null, today), isNull);
  });

  test('parseReminders reads the engine list, and refuses anything else', () {
    final d = parseReminders(200, <String, Object?>{
      'status': 'ok',
      'result': <String, Object?>{
        'reminders': [rem(1, 'Buy dog food'), rem(2, 'Get silicone', due: '2026-12-18', label: 'Naidoo: refit')],
        'counts': <String, Object?>{'open': 2, 'dueNow': 0, 'undated': 1},
      },
    })!;
    expect(d.reminders.map((r) => r.text), ['Buy dog food', 'Get silicone']);
    expect(d.open, 2);
    expect(d.undated, 1);
    expect(whereWords(d.reminders[0]), 'General');
    expect(whereWords(d.reminders[1]), 'Naidoo: refit');
    expect(parseReminders(500, <String, Object?>{'status': 'ok'}), isNull);
    expect(parseReminders(200, 'nope'), isNull);
    expect(parseReminders(200, <String, Object?>{'status': 'ok', 'result': <String, Object?>{}}), isNull);
  });

  test('an added answer says what was kept and where, and the orb reply reader hands it over', () {
    final body = <String, Object?>{'measure': 'reminders_added', 'reminders': [rem(1, 'Buy dog food'), rem(2, 'Get silicone', due: '2026-12-18', label: 'Naidoo: refit')]};
    final a = parseReminderAnswer(body, today)!;
    expect(a.title, 'Added to your list');
    final rows = a.views.single.rows;
    expect(rows.map((r) => r.label), ['Buy dog food', 'Get silicone']);
    expect(rows[0].value, 'General');
    expect(rows[1].value, 'Naidoo: refit · Tomorrow');
    expect(parseReminderAnswer(<String, Object?>{'measure': 'margin'}, today), isNull);
    final empty = parseReminderAnswer(<String, Object?>{'measure': 'reminders', 'reminders': []}, today)!;
    expect(empty.views, isEmpty);
    final viaOrb = parseOrbReply(200, <String, Object?>{'status': 'ok', 'result': body})!;
    expect(viaOrb.title, 'Added to your list');
  });
}
