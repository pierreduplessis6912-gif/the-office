// Where this phone is, once, when a person asks for it: for the exact spot of the business (features/business/details_page.dart). Never in the background, never kept unless the person saves it.
import 'package:geolocator/geolocator.dart';

/// [pin] is "latitude,longitude"; [metres] how sure the phone is. When there is none, [problem] says why in words.
class Whereabouts {
  const Whereabouts({this.pin, this.metres = 0, this.problem});
  final String? pin;
  final int metres;
  final String? problem;
}

typedef Locate = Future<Whereabouts> Function();

Future<Whereabouts> whereNow() async {
  try {
    if (!await Geolocator.isLocationServiceEnabled()) return const Whereabouts(problem: 'Location is switched off on this phone. Switch it on and try again.');
    var may = await Geolocator.checkPermission();
    if (may == LocationPermission.denied) may = await Geolocator.requestPermission();
    if (may == LocationPermission.denied || may == LocationPermission.deniedForever) return const Whereabouts(problem: 'The Office may not see where this phone is. Allow it in the phone\'s settings, or paste a link from Google Maps.');
    final p = await Geolocator.getCurrentPosition(locationSettings: const LocationSettings(accuracy: LocationAccuracy.best, timeLimit: Duration(seconds: 25)));
    return Whereabouts(pin: '${p.latitude.toStringAsFixed(6)},${p.longitude.toStringAsFixed(6)}', metres: p.accuracy.round());
  } catch (_) {
    return const Whereabouts(problem: 'The phone could not find where it is. Step outside and try again, or paste a link from Google Maps.');
  }
}
