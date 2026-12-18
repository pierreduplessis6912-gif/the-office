// The Android part of phone alerts (see phone_alerts.dart): the phone's own scheduled notifications, on the business's clock (Africa/Johannesburg). Proven by the Android build check in CI (it must compile and package); whether a given phone rings on the exact minute (battery saving, the "alarms and reminders" setting) is not something a test can prove. When Android will not allow exact alarms the alert is still set, but may come a few minutes late.
import 'dart:io' show Platform;

import 'package:flutter_local_notifications/flutter_local_notifications.dart';
import 'package:timezone/data/latest_all.dart' as tzdata;
import 'package:timezone/timezone.dart' as tz;

import 'phone_alerts.dart';

const int _idBase = 500000;
const String _channelId = 'reminders';

PhoneAlerts createPhoneAlerts() => Platform.isAndroid ? AndroidPhoneAlerts() : const NoPhoneAlerts();

class AndroidPhoneAlerts implements PhoneAlerts {
  final FlutterLocalNotificationsPlugin _notes = FlutterLocalNotificationsPlugin();
  bool _ready = false;
  bool _asked = false;
  bool _askedExact = false;

  Future<void> _init() async {
    if (_ready) return;
    tzdata.initializeTimeZones();
    await _notes.initialize(const InitializationSettings(android: AndroidInitializationSettings('@mipmap/ic_launcher')));
    _ready = true;
  }

  @override
  Future<void> reconcile(List<PlannedAlert> planned) async {
    try {
      await _init();
      final android = _notes.resolvePlatformSpecificImplementation<AndroidFlutterLocalNotificationsPlugin>();
      // Ours are the numbers from _idBase up; the daily summary's own number is never touched.
      for (final p in await _notes.pendingNotificationRequests()) {
        if (p.id >= _idBase) await _notes.cancel(p.id);
      }
      if (planned.isEmpty) return;
      if (!_asked) {
        _asked = true;
        await android?.requestNotificationsPermission();
      }
      var exact = (await android?.canScheduleExactNotifications()) ?? false;
      if (!exact && !_askedExact) {
        // Android 12+ can leave exact alarms off for an app; without them the phone may hold a reminder back until the app is opened. Asked once per run; the person turns it on in the page that opens.
        _askedExact = true;
        exact = (await android?.requestExactAlarmsPermission()) ?? false;
      }
      final zone = tz.getLocation('Africa/Johannesburg');
      for (final a in planned) {
        await _notes.zonedSchedule(
          _idBase + a.reminderId,
          a.title,
          a.body,
          tz.TZDateTime(zone, a.year, a.month, a.day, a.hour, a.minute),
          const NotificationDetails(
            android: AndroidNotificationDetails(_channelId, 'Reminders', channelDescription: 'Things you asked to be reminded of, at the time you set', importance: Importance.high, priority: Priority.high),
          ),
          androidScheduleMode: exact ? AndroidScheduleMode.exactAllowWhileIdle : AndroidScheduleMode.inexactAllowWhileIdle,
        );
      }
    } catch (_) {
      // a phone that cannot ring simply gets no alert; the reminder is still on the list and in the morning summary
    }
  }
}
