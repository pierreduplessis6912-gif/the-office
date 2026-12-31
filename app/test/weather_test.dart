// The weather (lib/features/weather, lib/data/weather.dart). Pinned: a wet job offers its dry days and asks for exactly those; with nothing known no figure stands anywhere; on Today it is one line and one card; an answer draws the days.
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:the_office/core/office_theme.dart';
import 'package:the_office/core/ui/weather_days.dart';
import 'package:the_office/data/approvable.dart';
import 'package:the_office/data/orb_reply.dart';
import 'package:the_office/data/weather.dart';
import 'package:the_office/engine/engine_api.dart';
import 'package:the_office/engine/engine_fixtures.dart';
import 'package:the_office/features/orb_loop/today_weather.dart';
import 'package:the_office/features/weather/weather_page.dart';

Map<String, Object?> sky({bool known = true, bool wet = true}) => <String, Object?>{
      'measure': 'weather', 'today': '2027-03-08', 'known': known, 'at': '08:10', 'source': 'MET Norway',
      'says': known ? '27 degrees today, dry. Rain tomorrow, and it clears on Wednesday.' : 'I do not know where you are. Put your business on the map.',
      'days': <Object?>[if (known) for (final (i, mm) in <num>[0, 14, 0, 2.4, 0].indexed) <String, Object?>{'on': '2027-03-${(8 + i).toString().padLeft(2, '0')}', 'maxC': 27 - i, 'minC': 18, 'rainMm': mm, 'workMm': mm, 'sky': mm > 0 ? 'rain' : 'sun'}],
      'jobs': <Object?>[if (known && wet) <String, Object?>{'jobId': 4, 'customer': 'Mr Ward', 'what': 'Pine deck', 'who': 'Sipho', 'on': '2027-03-09', 'rainMm': 14, 'to': <String, Object?>{'from': '2027-03-10', 'to': '2027-03-11'}}],
    };

class _Api extends FixtureEngineApi implements PendingOne {
  _Api(this.now) : super(engineResponsesFrom(engineFixtureJson));
  Map<String, Object?> now;
  final List<Map<String, Object?>> proposed = <Map<String, Object?>>[];

  @override
  Future<EngineResponse> read(String path) async => path == '/engine/weather' ? EngineResponse(200, <String, Object?>{'status': 'ok', 'result': now}) : await super.read(path);

  @override
  Future<EngineResponse> propose(String capability, Map<String, Object?> payload, String transcript) async {
    proposed.add(<String, Object?>{'capability': capability, 'payload': payload});
    return const EngineResponse(200, <String, Object?>{'status': 'held', 'actionId': 7, 'message': 'Waiting for approval.'});
  }

  @override
  Future<EngineResponse> pendingOne(int actionId) async => const EngineResponse(200, <String, Object?>{
        'pending': <Object?>[<String, Object?>{'id': 7, 'type': 'engine.x', 'payload': '{}', 'source_transcript': 'x', 'card': <String, Object?>{'title': 'A card', 'lines': <Object?>[<String, Object?>{'label': 'Job', 'value': 'Deck'}]}}],
      });

  @override
  Future<EngineResponse> confirm(int actionId) async {
    now = sky(wet: false);
    return const EngineResponse(200, <String, Object?>{'status': 'confirmed', 'outcome': <String, Object?>{'jobId': 4}});
  }
}

void main() {
  testWidgets('a wet job is offered its dry days, and exactly those are asked for', (t) async {
    final api = _Api(sky());
    await t.pumpWidget(MaterialApp(theme: officeTheme(), home: WeatherPage(api: api)));
    await t.pumpAndSettle();
    expect(find.text('Mr Ward: rain tomorrow'), findsOneWidget);
    expect(find.text('MET Norway, 08:10. Jobs from your calendar.'), findsOneWidget);
    await t.ensureVisible(find.byKey(const Key('weather-move-4')));
    await t.tap(find.text('Move to Wednesday'));
    await t.pumpAndSettle();
    expect(api.proposed.single, <String, Object?>{'capability': 'job.schedule', 'payload': <String, Object?>{'jobId': 4, 'scheduledOn': '2027-03-10', 'endsOn': '2027-03-11'}});
    await t.tap(find.byKey(const Key('here-approve')));
    await t.pumpAndSettle();
    expect(find.text('Mr Ward: rain tomorrow'), findsNothing);
  });

  testWidgets('with no place it says what to do, and shows no weather', (t) async {
    await t.pumpWidget(MaterialApp(theme: officeTheme(), home: WeatherPage(api: _Api(sky(known: false)), onPlace: () {})));
    await t.pumpAndSettle();
    expect(find.byType(WeatherDays), findsNothing);
    expect(find.byKey(const Key('weather-place')), findsOneWidget);
  });

  testWidgets('Today: one line and one card, and nothing when it is not known', (t) async {
    final now = ValueNotifier<Weather?>(null);
    await t.pumpWidget(MaterialApp(theme: officeTheme(), home: Scaffold(body: Column(children: [TodayWeather(weather: now), TodayRain(weather: now)]))));
    expect(find.byType(Icon), findsNothing);
    now.value = weatherOf(sky());
    await t.pump();
    expect(find.text('27°, dry, rain tomorrow'), findsOneWidget);
    expect(find.text('Pine deck. Wednesday looks dry.'), findsOneWidget);
    now.value = weatherOf(sky(known: false));
    await t.pump();
    expect(find.byType(Icon), findsNothing);
  });

  test('asked of the orb: the sentence, the days, and where it is from', () {
    final a = parseOrbReply(200, <String, Object?>{'status': 'ok', 'understood': <String, Object?>{'capability': 'weather.find'}, 'result': sky()});
    expect(a?.words, startsWith('27 degrees today'));
    expect(weatherOf(a?.weather)?.days.length, 5);
    expect(a?.footer, contains('MET Norway, 08:10'));
  });
}
