import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:the_office/core/office_theme.dart';
import 'package:the_office/data/phone_alerts.dart';
import 'package:the_office/data/phone_calendar.dart';
import 'package:the_office/data/reminders.dart';
import 'package:the_office/engine/engine_api.dart';
import 'package:the_office/features/orb_loop/loop_screen.dart';

PlannedAlert alert(int id, String title, {int day = 20, int hour = 8, int minute = 0}) => PlannedAlert(reminderId: id, title: title, body: 'General', year: 2026, month: 12, day: day, hour: hour, minute: minute);
MirroredEvent written(PlannedAlert a, String eventId) => MirroredEvent(reminderId: a.reminderId, eventId: eventId, key: mirrorKey(a));

class Calls implements PhoneAlerts, PhoneCalendar {
  @override
  String? get note => null;
  final List<List<int>> seen = <List<int>>[];
  @override
  Future<void> reconcile(List<PlannedAlert> planned) async => seen.add(<int>[for (final p in planned) p.reminderId]);
}

class RemEngine implements EngineApi, RemindersApi {
  @override
  Future<EngineResponse> listReminders({String status = 'open', String? about}) async => const EngineResponse(200, <String, Object?>{
        'status': 'ok',
        'result': <String, Object?>{
          'reminders': <Object?>[
            <String, Object?>{'id': 4, 'text': 'Call the accountant', 'dueOn': '2099-01-02', 'dueTime': '08:00', 'status': 'open'},
            <String, Object?>{'id': 5, 'text': 'Buy dog food', 'status': 'open'},
          ],
        },
      });
  @override
  Future<EngineResponse> addReminders(List<Map<String, Object?>> items, {String? said}) async => const EngineResponse(200, <String, Object?>{'status': 'ok'});
  @override
  Future<EngineResponse> reminderAction(int id, String action, {String? dueOn, String? dueTime, String? reason}) async => const EngineResponse(200, <String, Object?>{'status': 'ok'});
  @override
  dynamic noSuchMethod(Invocation i) async => const EngineResponse(404, <String, Object?>{});
}

void main() {
  test('a new alert is written, an unchanged one is left alone, a moved or renamed one is replaced, a gone one is removed', () {
    final a = alert(1, 'Call the accountant');
    final b = alert(2, 'Order trims', hour: 14);
    expect(diffMirror(<MirroredEvent>[], [a, b]).add.map((p) => p.reminderId), [1, 2]);
    var d = diffMirror([written(a, 'e1'), written(b, 'e2')], [a, b]);
    expect(d.add, isEmpty);
    expect(d.remove, isEmpty);
    final moved = alert(1, 'Call the accountant', day: 21);
    d = diffMirror([written(a, 'e1'), written(b, 'e2')], [moved, b]);
    expect(d.remove.map((e) => e.eventId), ['e1']);
    expect(d.add.map((p) => p.reminderId), [1]);
    d = diffMirror([written(a, 'e1'), written(b, 'e2')], [b]);
    expect(d.remove.map((e) => e.eventId), ['e1']);
    expect(d.add, isEmpty);
  });

  test('a stored event is read back, and a damaged one is ignored', () {
    final e = written(alert(3, 'x'), 'e3');
    final back = MirroredEvent.fromJson(e.toJson());
    expect(back!.reminderId, 3);
    expect(back.eventId, 'e3');
    expect(back.key, e.key);
    expect(MirroredEvent.fromJson(<String, Object?>{'r': 'x'}), isNull);
    expect(MirroredEvent.fromJson('nope'), isNull);
  });

  test('where there is no phone calendar, reconciling does nothing', () async {
    await const NoPhoneCalendar().reconcile(<PlannedAlert>[alert(1, 'x')]);
  });

  testWidgets('the home screen hands the same plan to the phone\'s alarms and the phone\'s calendar: only timed, open, future reminders', (t) async {
    final calls = Calls();
    await t.pumpWidget(MaterialApp(theme: officeTheme(), home: LoopScreen(api: RemEngine(), everything: (_) => const SizedBox(), alerts: calls, phoneCalendar: calls)));
    await t.pump();
    await t.pump(const Duration(milliseconds: 900));
    expect(calls.seen, isNotEmpty);
    expect(calls.seen.first, [4]);
    expect(calls.seen.length, 2);   // once to the calendar, once to the alarms
  });
}
