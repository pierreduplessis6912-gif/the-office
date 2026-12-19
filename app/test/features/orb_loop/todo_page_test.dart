import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:the_office/core/office_theme.dart';
import 'package:the_office/data/reminders.dart';
import 'package:the_office/engine/engine_api.dart';
import 'package:the_office/features/gallery/gallery_reminders.dart';
import 'package:the_office/core/ui/todo_page.dart';

class Recording extends SampleReminders {
  final List<String> calls = <String>[];
  @override
  Future<EngineResponse> reminderAction(int id, String action, {String? dueOn, String? dueTime, String? reason}) {
    calls.add('$action $id ${dueOn ?? ''} ${dueTime ?? ''}'.trim());
    return super.reminderAction(id, action, dueOn: dueOn, dueTime: dueTime, reason: reason);
  }
}

Widget host(RemindersApi api, {String? about}) => MaterialApp(theme: officeTheme(), home: TodoPage(api: api, about: about, now: () => DateTime(2026, 12, 17)));

void main() {
  testWidgets('the list is grouped: late, today, coming up, no day, each with where it lives', (t) async {
    t.view.physicalSize = const Size(1080, 2400);
    t.view.devicePixelRatio = 3;
    addTearDown(t.view.reset);
    await t.pumpWidget(host(SampleReminders()));
    await t.pump();
    await t.pump(const Duration(milliseconds: 900));
    expect(find.text('Late'), findsOneWidget);
    expect(find.text('Today'), findsWidgets);
    expect(find.text('Coming up'), findsOneWidget);
    expect(find.text('No day'), findsOneWidget);
    expect(find.text('Chase Mokoena about the gate code'), findsOneWidget);
    expect(find.text('3 days late'), findsOneWidget);
    expect(find.text('Naidoo: bathroom refit'), findsOneWidget);
    expect(find.text('General'), findsOneWidget);
    expect(t.takeException(), isNull);
  });

  testWidgets('a tick marks it done and a second tick takes it back', (t) async {
    t.view.physicalSize = const Size(1080, 2400);
    t.view.devicePixelRatio = 3;
    addTearDown(t.view.reset);
    final api = Recording();
    await t.pumpWidget(host(api));
    await t.pump();
    await t.pump(const Duration(milliseconds: 900));
    final h = t.ensureSemantics();
    await t.tap(find.bySemanticsLabel('Mark done: Buy dog food'));
    await t.pump(const Duration(milliseconds: 500));
    expect(api.calls, ['done 1']);
    await t.tap(find.bySemanticsLabel('Not done: Buy dog food'));
    await t.pump(const Duration(milliseconds: 500));
    expect(api.calls, ['done 1', 'reopen 1']);
    h.dispose();
  });

  testWidgets('a list with nothing on it says so', (t) async {
    t.view.physicalSize = const Size(1080, 2400);
    t.view.devicePixelRatio = 3;
    addTearDown(t.view.reset);
    await t.pumpWidget(host(SampleReminders(), about: 'Nobody'));
    await t.pump();
    await t.pump(const Duration(milliseconds: 900));
    expect(find.textContaining('Nothing to do'), findsOneWidget);
  });

  testWidgets('tapping the words offers a day and time, and shows the time kept', (t) async {
    t.view.physicalSize = const Size(1080, 2400);
    t.view.devicePixelRatio = 3;
    addTearDown(t.view.reset);
    await t.pumpWidget(host(SampleReminders()));
    await t.pump();
    await t.pump(const Duration(milliseconds: 900));
    expect(find.text('Tomorrow, 08:00'), findsOneWidget);
    await t.tap(find.text('Buy dog food'));
    await t.pump();
    await t.pump(const Duration(milliseconds: 900));
    expect(find.textContaining('Pick a day and time'), findsOneWidget);
    expect(find.textContaining('Move to tomorrow'), findsOneWidget);
  });

  test('aboutItem reads the list route\'s own words', () {
    expect(aboutItem('job:4'), {'kind': 'job', 'id': 4});
    expect(aboutItem('page:profit_and_loss'), {'kind': 'page', 'key': 'profit_and_loss'});
    expect(aboutItem('job:x'), isNull);
    expect(aboutItem(null), isNull);
  });

  testWidgets('the calendar is one tap from To do, and absent where there is none', (t) async {
    t.view.physicalSize = const Size(1080, 4000);
    t.view.devicePixelRatio = 3;
    addTearDown(t.view.reset);
    var opened = 0;
    await t.pumpWidget(MaterialApp(theme: officeTheme(), home: TodoPage(api: SampleReminders(), now: () => DateTime(2026, 12, 17), onCalendar: () => opened++)));
    await t.pump();
    await t.pump(const Duration(milliseconds: 900));
    await t.tap(find.textContaining('Open the calendar'));
    expect(opened, 1);
    await t.pumpWidget(host(SampleReminders()));
    await t.pump();
    await t.pump(const Duration(milliseconds: 900));
    expect(find.textContaining('Open the calendar'), findsNothing);
  });
}
