import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:the_office/core/office_theme.dart';
import 'package:the_office/core/ui/calendar_page.dart';
import 'package:the_office/data/calendar.dart';
import 'package:the_office/engine/engine_api.dart';
import 'package:the_office/features/gallery/gallery_calendar.dart';

class Failing implements CalendarApi {
  @override
  Future<EngineResponse> calendar({required String from, required String to, String? asOf}) async => const EngineResponse(500, <String, Object?>{});
}

class Recording extends SampleCalendar {
  final List<String> asked = <String>[];
  @override
  Future<EngineResponse> calendar({required String from, required String to, String? asOf}) {
    asked.add('$from $to $asOf');
    return super.calendar(from: from, to: to, asOf: asOf);
  }
}

Widget host(CalendarApi api) => MaterialApp(theme: officeTheme(), home: CalendarPage(api: api, now: () => DateTime(2026, 12, 17)));

void main() {
  test('parseCalendar reads entries and refuses anything else', () {
    final e = parseCalendar(200, <String, Object?>{
      'status': 'ok',
      'result': <String, Object?>{
        'entries': [
          <String, Object?>{'kind': 'reminder', 'day': '2026-12-18', 'time': '08:00', 'title': 'Call', 'late': false},
          <String, Object?>{'kind': 'bill_due', 'day': '2026-12-14', 'title': 'Floornet', 'late': true, 'amountMinor': 345000, 'ref': <String, Object?>{'kind': 'document', 'id': 14}},
          <String, Object?>{'kind': 'mystery', 'day': '2026-12-14', 'title': 'x'},
        ],
      },
    })!;
    expect(e.length, 2);
    expect(e[0].time, '08:00');
    expect(e[1].isLate, isTrue);
    expect(e[1].refKind, 'document');
    expect(e[1].refId, 14);
    expect(e[0].refKind, isNull);
    expect(randWords(345000), 'R 3 450,00');
    expect(parseCalendar(500, <String, Object?>{'status': 'ok'}), isNull);
    expect(parseCalendar(200, 'no'), isNull);
  });

  testWidgets('a week: each day with what falls on it, today marked, and nothing for an empty day', (t) async {
    t.view.physicalSize = const Size(1080, 2400);
    t.view.devicePixelRatio = 3;
    addTearDown(t.view.reset);
    final api = Recording();
    await t.pumpWidget(host(api));
    await t.pump();
    await t.pump(const Duration(milliseconds: 900));
    expect(api.asked.first, '2026-12-14 2026-12-20 2026-12-17');
    expect(find.text('14 to 20 Dec 2026'), findsOneWidget);
    expect(find.text('Thursday 17'), findsOneWidget);
    expect(find.text('Order trims'), findsOneWidget);
    expect(find.text('14:00'), findsOneWidget);
    expect(find.text('Floornet: bill 881'), findsOneWidget);
    expect(find.text('Nothing'), findsWidgets);
    expect(t.takeException(), isNull);
  });

  testWidgets('the arrows move a week and "This week" comes back', (t) async {
    t.view.physicalSize = const Size(1080, 2400);
    t.view.devicePixelRatio = 3;
    addTearDown(t.view.reset);
    final api = Recording();
    await t.pumpWidget(host(api));
    await t.pump();
    await t.pump(const Duration(milliseconds: 900));
    await t.tap(find.byTooltip('Later week'));
    await t.pump();
    await t.pump(const Duration(milliseconds: 900));
    expect(api.asked.last, startsWith('2026-12-21 2026-12-27'));
    expect(find.text('This week'), findsOneWidget);
    await t.tap(find.text('This week'));
    await t.pump();
    await t.pump(const Duration(milliseconds: 900));
    expect(api.asked.last, startsWith('2026-12-14'));
  });

  testWidgets('a calendar that cannot be read says so and shows no days', (t) async {
    t.view.physicalSize = const Size(1080, 2400);
    t.view.devicePixelRatio = 3;
    addTearDown(t.view.reset);
    await t.pumpWidget(host(Failing()));
    await t.pump();
    await t.pump(const Duration(milliseconds: 900));
    expect(find.textContaining('could not load the calendar'), findsOneWidget);
    expect(find.text('Nothing'), findsNothing);
  });

  testWidgets('an entry card offers to open where it lives, by kind; none without somewhere to go', (t) async {
    t.view.physicalSize = const Size(1080, 2400);
    t.view.devicePixelRatio = 3;
    addTearDown(t.view.reset);
    final opened = <CalendarKind>[];
    await t.pumpWidget(MaterialApp(theme: officeTheme(), home: CalendarPage(api: SampleCalendar(), now: () => DateTime(2026, 12, 17), onOpen: (e) => opened.add(e.kind))));
    await t.pump();
    await t.pump(const Duration(milliseconds: 900));
    await t.tap(find.text('Order trims'));
    await t.pump();
    await t.pump(const Duration(milliseconds: 900));
    expect(find.textContaining('Open in To do'), findsOneWidget);
    await t.tap(find.textContaining('Open in To do'));
    await t.pump();
    await t.pump(const Duration(milliseconds: 900));
    expect(opened, <CalendarKind>[CalendarKind.reminder]);
    await t.tap(find.text('Floornet: bill 881'));
    await t.pump();
    await t.pump(const Duration(milliseconds: 900));
    expect(find.textContaining('Open the bill'), findsOneWidget);
    expect(find.textContaining('open it where it lives'), findsNothing);
  });
}
