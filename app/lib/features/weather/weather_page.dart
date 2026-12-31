// The weather (docs/decisions/weather.md; drawn 2026-12-31): one sentence, the coming days, and each job outside that the rain falls on with a dry day to move it to. Moving goes through the ordinary approval; nothing moves by itself.
import 'package:flutter/material.dart';

import '../../core/office_theme.dart';
import '../../core/page_scope.dart';
import '../../core/plain_words.dart';
import '../../core/records_changed.dart';
import '../../core/ui/approval_here.dart';
import '../../core/ui/crumb.dart';
import '../../core/ui/weather_days.dart';
import '../../data/weather.dart';
import '../../engine/engine_api.dart';
import '../../engine/job_page.dart' show openJob;

class WeatherPage extends StatefulWidget {
  const WeatherPage({super.key, required this.api, this.onPlace, this.onWeek});
  final EngineApi api;

  /// Where the business puts itself on the map; null where there is no such page.
  final VoidCallback? onPlace;

  /// The week, to look for another day by hand.
  final VoidCallback? onWeek;

  @override
  State<WeatherPage> createState() => _WeatherPageState();
}

class _WeatherPageState extends State<WeatherPage> with ReloadOnChange<WeatherPage> {
  Weather? _w;
  bool _failed = false;
  int? _busy;
  String? _said;

  @override
  void initState() {
    super.initState();
    _read();
  }

  @override
  void reload() => _read();

  Future<void> _read() async {
    final w = await readWeather(widget.api);
    if (mounted) setState(() {
      _failed = w == null;
      _w = w ?? _w;
    });
  }

  Future<void> _move(WetJob j) async {
    setState(() {
      _busy = j.jobId;
      _said = null;
    });
    final sent = await sendAndDecide(context, widget.api, 'job.schedule', <String, Object?>{'jobId': j.jobId, 'scheduledOn': j.from, if (j.to != j.from) 'endsOn': j.to}, 'Moved for the rain');
    if (!mounted) return;
    setState(() {
      _busy = null;
      _said = sent.said;
    });
    if (sent.approved) await _read();
  }

  @override
  Widget build(BuildContext context) {
    final w = _w;
    return PageTag.room('weather', label: 'the weather', child: Scaffold(
      backgroundColor: OfficeColors.daylight,
      body: SafeArea(
        child: RefreshIndicator(
          onRefresh: _read,
          child: ListView(padding: const EdgeInsets.fromLTRB(20, 12, 20, 88), children: [
            Crumb(path: const <String>['Back', 'The weather'], onBack: (_) => Navigator.of(context).maybePop()),
            const SizedBox(height: 14),
            if (w == null)
              Text(_failed ? 'The weather could not be read. Pull down to try again.' : 'Looking outside…', key: const Key('weather-wait'), style: const TextStyle(fontSize: 16, color: OfficeColors.quiet))
            else ...[
              Text(w.says, key: const Key('weather-says'), style: officeFigure(size: w.says.length > 90 ? 22 : 27).copyWith(height: 1.25)),
              const SizedBox(height: 18),
              if (!w.known && widget.onPlace != null && w.says.contains('map')) Align(alignment: Alignment.centerLeft, child: FilledButton(key: const Key('weather-place'), onPressed: widget.onPlace, child: const Text('Put it on the map'))),
              if (w.days.isNotEmpty) WeatherDays(days: w.days, today: w.today),
              if (_said != null) Padding(padding: const EdgeInsets.only(top: 14), child: Text(_said!, key: const Key('weather-said'), style: const TextStyle(fontSize: 15, height: 1.35))),
              for (final j in w.jobs) _job(j, w.today),
              if (w.known) Padding(padding: const EdgeInsets.only(top: 16), child: Text('${w.source}, ${w.at}. Jobs from your calendar.', style: const TextStyle(fontSize: 14, color: OfficeColors.quiet))),
            ],
          ]),
        ),
      ),
    ));
  }

  Widget _job(WetJob j, String today) => Container(
        key: Key('weather-job-${j.jobId}'),
        margin: const EdgeInsets.only(top: 16),
        padding: const EdgeInsets.all(18),
        decoration: BoxDecoration(color: OfficeColors.paper, borderRadius: BorderRadius.circular(22), border: Border.all(color: OfficeColors.line)),
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Text('${j.customer}: rain ${dayIn(j.on, today)}', style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w600, height: 1.25)),
          const SizedBox(height: 5),
          Text('${plain(j.what)}. ${j.rainMm.round()} mm while they work.${j.from == null ? ' No dry day is free in this week.' : j.to == j.from ? ' ${longDay(j.from!)} looks dry.' : ' ${longDay(j.from!)} to ${longDay(j.to!)} looks dry.'}', style: const TextStyle(fontSize: 16, color: OfficeColors.quiet, height: 1.35)),
          const SizedBox(height: 14),
          Wrap(spacing: 9, runSpacing: 9, children: [
            if (j.from != null) FilledButton(key: Key('weather-move-${j.jobId}'), style: FilledButton.styleFrom(minimumSize: const Size(48, 50)), onPressed: _busy != null ? null : () => _move(j), child: Text(_busy == j.jobId ? 'One moment…' : 'Move to ${longDay(j.from!)}')),
            FilledButton(key: Key('weather-open-${j.jobId}'), style: FilledButton.styleFrom(backgroundColor: OfficeColors.chosen, foregroundColor: OfficeColors.ink, minimumSize: const Size(48, 50)), onPressed: widget.onWeek ?? () => openJob(context, widget.api, j.jobId), child: Text(widget.onWeek != null ? 'See the week' : 'Open the job')),
          ]),
        ]),
      );
}
