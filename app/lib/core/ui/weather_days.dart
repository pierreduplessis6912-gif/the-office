// The coming days side by side: the day, the sky, how warm, and the rain. The same card under an answer and on the weather's own page.
import 'package:flutter/material.dart';

import '../../data/weather.dart';
import '../office_theme.dart';

IconData skyIcon(String sky) => switch (sky) { 'sun' => Icons.wb_sunny_outlined, 'rain' => Icons.water_drop_outlined, 'storm' => Icons.thunderstorm_outlined, _ => Icons.cloud_outlined };
Color skyColor(String sky) => switch (sky) { 'sun' => OfficeColors.care, 'rain' || 'storm' => const Color(0xFF2D5677), _ => OfficeColors.quiet };

class WeatherDays extends StatelessWidget {
  const WeatherDays({super.key, required this.days, this.today});
  final List<WeatherDay> days;
  final String? today;

  @override
  Widget build(BuildContext context) {
    // five fit side by side on a phone; with large letters the row is moved with the finger instead of being made small
    final wide = MediaQuery.textScalerOf(context).scale(14) * 4.6;
    return Container(
      padding: const EdgeInsets.all(5),
      decoration: BoxDecoration(color: OfficeColors.paper, borderRadius: BorderRadius.circular(22), border: Border.all(color: OfficeColors.line)),
      child: LayoutBuilder(builder: (context, room) {
        final each = (room.maxWidth / 5).clamp(wide, double.infinity);
        return SingleChildScrollView(
          scrollDirection: Axis.horizontal,
          child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
            for (final d in days)
              Semantics(
                label: '${longDay(d.on)}, ${d.maxC} degrees, ${rainWords(d.rainMm) == 'Dry' ? 'dry' : 'rain, ${rainWords(d.rainMm)}'}',
                excludeSemantics: true,
                child: Container(
                  width: each,
                  padding: const EdgeInsets.symmetric(vertical: 12),
                  decoration: d.on == today ? BoxDecoration(color: OfficeColors.chosen, borderRadius: BorderRadius.circular(16)) : null,
                  child: Column(children: [
                    Text(shortDay(d.on), style: const TextStyle(fontSize: 14, color: OfficeColors.quiet)),
                    const SizedBox(height: 7),
                    Icon(skyIcon(d.sky), size: 26, color: skyColor(d.sky)),
                    const SizedBox(height: 7),
                    Text('${d.maxC}°', style: const TextStyle(fontSize: 19, fontWeight: FontWeight.w600)),
                    const SizedBox(height: 3),
                    Text(rainWords(d.rainMm), style: const TextStyle(fontSize: 14, color: OfficeColors.quiet)),
                  ]),
                ),
              ),
          ]),
        );
      }),
    );
  }
}
