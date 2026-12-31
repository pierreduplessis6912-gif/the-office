// The weather of the coming days and the jobs outside that the rain falls on (docs/decisions/weather.md), as the engine says it. Nothing is worked out here.
import '../core/orb_answer.dart';
import '../engine/engine_api.dart';

class WeatherDay {
  const WeatherDay({required this.on, required this.maxC, required this.rainMm, required this.sky});
  final String on;
  final int maxC;
  final double rainMm;

  /// sun, cloud, rain or storm.
  final String sky;
}

class WetJob {
  const WetJob({required this.jobId, required this.customer, required this.what, required this.on, required this.rainMm, this.from, this.to});
  final int jobId;
  final String customer, what, on;
  final double rainMm;

  /// The first dry days that are long enough, on which whoever does it is free.
  final String? from, to;
}

class Weather {
  const Weather({required this.known, required this.today, required this.days, required this.at, required this.source, required this.jobs, required this.says});
  final bool known;
  final String today, says, source;

  /// When it was worked out, as 08:10.
  final String? at;
  final List<WeatherDay> days;
  final List<WetJob> jobs;

  /// The one line of it for Today: null when it is not known.
  String? get line {
    if (!known || days.isEmpty) return null;
    final now = days.first, next = days.length > 1 ? days[1] : null, rain = now.rainMm >= 1 ? 'rain' : 'dry';
    return '${now.maxC}°, $rain${next == null || (next.rainMm >= 1) == (now.rainMm >= 1) ? '' : next.rainMm >= 1 ? ', rain tomorrow' : ', dry tomorrow'}';
  }
}

const List<String> _names = <String>['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const List<String> _long = <String>['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
String shortDay(String iso) => _names[DateTime.parse(iso).weekday - 1];

/// today, tomorrow or on Thursday.
String dayIn(String iso, String today) {
  final n = DateTime.parse('${iso}T00:00:00Z').difference(DateTime.parse('${today}T00:00:00Z')).inDays;
  return n == 0 ? 'today' : n == 1 ? 'tomorrow' : 'on ${_long[DateTime.parse(iso).weekday - 1]}';
}

String longDay(String iso) => _long[DateTime.parse(iso).weekday - 1];
String rainWords(double mm) => mm < 1 ? 'Dry' : '${mm.round()} mm';

final RegExp _iso = RegExp(r'^\d{4}-\d{2}-\d{2}$');
Weather? weatherOf(Object? r) {
  if (r is! Map || r['measure'] != 'weather' || r['says'] is! String || r['days'] is! List || r['jobs'] is! List) return null;
  bool day(Object? v) => v is String && _iso.hasMatch(v);
  double mm(Object? v) => v is num ? v.toDouble() : 0;
  return Weather(
    known: r['known'] == true,
    today: day(r['today']) ? r['today'] as String : DateTime.now().toIso8601String().substring(0, 10),
    says: r['says'] as String,
    source: r['source'] is String ? r['source'] as String : '',
    at: r['at'] is String ? r['at'] as String : null,
    days: <WeatherDay>[
      for (final d in r['days'] as List<Object?>)
        if (d is Map && day(d['on']) && d['maxC'] is int) WeatherDay(on: d['on'] as String, maxC: d['maxC'] as int, rainMm: mm(d['rainMm']), sky: '${d['sky']}'),
    ],
    jobs: <WetJob>[
      for (final j in r['jobs'] as List<Object?>)
        if (j is Map && j['jobId'] is int && day(j['on']))
          WetJob(jobId: j['jobId'] as int, customer: '${j['customer'] ?? ''}', what: '${j['what'] ?? ''}', on: j['on'] as String, rainMm: mm(j['rainMm']), from: j['to'] is Map && day((j['to'] as Map)['from']) ? (j['to'] as Map)['from'] as String : null, to: j['to'] is Map && day((j['to'] as Map)['to']) ? (j['to'] as Map)['to'] as String : null),
    ],
  );
}

Weather? parseWeather(int status, Object? body) => status == 200 && body is Map ? weatherOf(body['result']) : null;

/// Asked of the orb: the engine's sentence over the coming days.
OrbAnswer? weatherAnswer(Map<String, Object?> r) {
  final w = weatherOf(r);
  if (w == null) return null;
  return OrbAnswer('The weather', const <AnswerView>[], <String>[w.says], words: w.says, weather: w.known ? r : null, see: w.known ? const OrbGo.room('weather', 'the weather') : null, footer: w.known ? '${w.source}, ${w.at}. Jobs from your calendar. Nothing was recorded.' : 'Nothing was recorded.');
}

Future<Weather?> readWeather(EngineApi api) async {
  try {
    final r = await api.read('/engine/weather');
    return parseWeather(r.status, r.body);
  } on Object {
    return null;
  }
}
