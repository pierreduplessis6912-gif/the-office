// The Android part of the phone calendar (see phone_calendar.dart): events written with device_calendar_plus into the phone's default calendar. Proven by the Android build check in CI (it must compile and package); whether a given phone shows them is for a person to try.
import 'dart:convert';
import 'dart:io' show Platform;

import 'package:device_calendar_plus/device_calendar_plus.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';

import 'phone_alerts.dart';
import 'phone_calendar.dart';

PhoneCalendar createPhoneCalendar() => Platform.isAndroid ? AndroidPhoneCalendar() : const NoPhoneCalendar();

class AndroidPhoneCalendar implements PhoneCalendar {
  static const String _storeKey = 'phone_calendar_events';
  static const Duration _length = Duration(minutes: 30);
  final FlutterSecureStorage _store = const FlutterSecureStorage();
  bool _asked = false;
  String? _note = 'not run yet (open the home screen first)';

  @override
  String? get note => _note;

  Future<List<MirroredEvent>> _written() async {
    try {
      final raw = await _store.read(key: _storeKey);
      if (raw == null) return <MirroredEvent>[];
      final list = jsonDecode(raw);
      return <MirroredEvent>[if (list is List) for (final v in list) if (MirroredEvent.fromJson(v) != null) MirroredEvent.fromJson(v)!];
    } catch (_) {
      return <MirroredEvent>[];
    }
  }

  Future<void> _remember(List<MirroredEvent> events) => _store.write(key: _storeKey, value: jsonEncode(<Object?>[for (final e in events) e.toJson()]));

  @override
  Future<void> reconcile(List<PlannedAlert> planned) async {
    try {
      final written = await _written();
      final change = diffMirror(written, planned);
      if (change.remove.isEmpty && change.add.isEmpty) {
        _note = planned.isEmpty ? 'nothing to write (no reminder has a day and a time still ahead)' : 'up to date, ${written.length} event(s) already written';
        return;
      }
      final plugin = DeviceCalendar.instance;
      if (!_asked) {
        final status = await plugin.requestPermissions();
        // 'not determined' means the question was not answered (another permission box was open, or it was closed): ask again next time; a real refusal is asked once per run
        _asked = status != CalendarPermissionStatus.notDetermined;
        if (status != CalendarPermissionStatus.granted) {
          _note = 'calendar permission was not given ($status), so nothing is written';
          return;
        }
      }
      final kept = <MirroredEvent>[...written];
      var made = 0;
      String? problem;
      for (final old in change.remove) {
        try {
          await plugin.deleteEvent(instanceId: old.eventId);
        } catch (_) {
          // already gone (the person deleted it): nothing to remove
        }
        kept.removeWhere((k) => k.reminderId == old.reminderId);
      }
      for (final a in change.add) {
        try {
          final id = await plugin.createEvent(title: a.title, startDate: a.wall, endDate: a.wall.add(_length));
          kept.add(MirroredEvent(reminderId: a.reminderId, eventId: '$id', key: mirrorKey(a)));
          made++;
        } catch (e) {
          // this one could not be written; the next read tries again
          final t = e.toString().replaceAll(RegExp(r'\s+'), ' ');
          problem = t.length > 110 ? t.substring(0, 110) : t;
        }
      }
      await _remember(kept);
      _note = problem == null ? 'wrote $made event(s), removed ${change.remove.length}' : 'wrote $made, could not write one: $problem';
    } catch (e) {
      final t = e.toString().replaceAll(RegExp(r'\s+'), ' ');
      _note = 'could not reach the calendar: ${t.length > 110 ? t.substring(0, 110) : t}';
    }
  }
}
