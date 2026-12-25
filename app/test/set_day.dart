// Chooses a day in a form the way the calendar does: by handing the field the day.
import 'package:flutter/widgets.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:the_office/core/ui/day_field.dart';

Future<void> setDay(WidgetTester t, String key, String day) async {
  t.widget<DayField>(find.byKey(Key(key))).controller.text = day;
  await t.pump();
}
