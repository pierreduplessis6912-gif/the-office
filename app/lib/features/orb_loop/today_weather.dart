// The weather on Today: a few words beside the date, and one card when the rain falls on a job outside. Nothing at all when it is not known.
import 'package:flutter/foundation.dart' show ValueListenable;
import 'package:flutter/material.dart';

import '../../accessibility.dart';
import '../../core/office_theme.dart';
import '../../core/plain_words.dart';
import '../../core/ui/weather_days.dart';
import '../../data/weather.dart';

class TodayWeather extends StatelessWidget {
  const TodayWeather({super.key, required this.weather, this.onTap});
  final ValueListenable<Weather?> weather;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) => ValueListenableBuilder<Weather?>(
        valueListenable: weather,
        builder: (_, w, __) {
          final line = w?.line;
          if (line == null) return const SizedBox.shrink();
          return A11yButton(
            label: 'The weather: $line',
            onTap: onTap ?? () {},
            child: InkWell(
              key: const Key('today-weather'),
              onTap: onTap,
              borderRadius: BorderRadius.circular(20),
              child: ConstrainedBox(
                constraints: const BoxConstraints(minHeight: 44),
                child: Row(mainAxisSize: MainAxisSize.min, children: [
                  Icon(skyIcon(w!.days.first.sky), size: 20, color: skyColor(w.days.first.sky)),
                  const SizedBox(width: 7),
                  ConstrainedBox(constraints: const BoxConstraints(maxWidth: 170), child: Text(line, style: const TextStyle(fontSize: 15, color: OfficeColors.quiet))),
                ]),
              ),
            ),
          );
        },
      );
}

class TodayRain extends StatelessWidget {
  const TodayRain({super.key, required this.weather, this.onTap});
  final ValueListenable<Weather?> weather;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) => ValueListenableBuilder<Weather?>(
        valueListenable: weather,
        builder: (_, w, __) {
          final j = w == null || !w.known ? null : w.jobs.firstOrNull;
          if (j == null) return const SizedBox.shrink();
          final more = w!.jobs.length - 1, what = '${j.customer}: rain ${dayIn(j.on, w.today)}', then = '${plain(j.what)}.${j.from == null ? '' : ' ${longDay(j.from!)} looks dry.'}${more > 0 ? ' And $more more.' : ''}';
          return Padding(
            padding: const EdgeInsets.only(top: 18),
            child: A11yButton(
              label: '$what. $then',
              onTap: onTap ?? () {},
              child: Material(
                color: OfficeColors.careLight,
                borderRadius: BorderRadius.circular(20),
                child: InkWell(
                  key: const Key('today-rain'),
                  onTap: onTap,
                  borderRadius: BorderRadius.circular(20),
                  child: Padding(
                    padding: const EdgeInsets.fromLTRB(18, 14, 12, 14),
                    child: Row(children: [
                      const Icon(Icons.water_drop_outlined, color: OfficeColors.care),
                      const SizedBox(width: 14),
                      Expanded(
                        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                          Text(what, style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w600)),
                          Text(then, style: const TextStyle(fontSize: 14, height: 1.35)),
                        ]),
                      ),
                      const Icon(Icons.chevron_right, color: OfficeColors.care),
                    ]),
                  ),
                ),
              ),
            ),
          );
        },
      );
}
