// A business's OWN printed card (docs/decisions/business-card.md, section 6): the photo that was sent, what the engine read off it, and how that fills the card's screen. Pure, apart from the two calls named here.
import 'dart:math' as math;
import 'dart:typed_data';

import '../engine/engine_api.dart';
import 'business_card.dart';

abstract class OwnCardApi {
  /// Sends the straightened photo (a JPEG). It is kept and read; nothing on the card changes until the card is saved.
  Future<EngineResponse> sendCardPhoto(List<int> jpeg);

  /// The photo that is on the card now; null when there is none.
  Future<List<int>?> cardPhoto();
}

class OwnCard {
  const OwnCard({required this.jpeg, required this.picture, this.read = const <String, Object?>{}, this.colour});
  final Uint8List jpeg;
  final CardPhoto picture;

  /// What the card says, in the card's own field names. Empty when it could not be read.
  final Map<String, Object?> read;

  /// The colour that stands out on it, as #RRGGBB; null when it has none.
  final String? colour;
}

({CardPhoto? picture, Map<String, Object?> read, String? message}) parseOwnCard(int status, Object? body) {
  final r = body is Map ? body['result'] : null, picture = status == 200 && r is Map ? CardPhoto.from(r['picture']) : null, read = r is Map ? r['read'] : null;
  return (picture: picture, read: read is Map ? <String, Object?>{for (final e in read.entries) '${e.key}': e.value} : const <String, Object?>{}, message: body is Map && body['message'] is String ? body['message'] as String : null);
}

/// What the card says goes where nothing was typed yet. What is on record already stays, and [differs] says where the printed card says something else.
({Map<String, String> text, List<String> services, List<String> differs}) fillFrom(Map<String, Object?> read, CardForm now) {
  String plain(String s) => s.toLowerCase().replaceAll(RegExp(r'^https?://|^www\.|[\s()-]|/$'), '').replaceAll(RegExp(r'^\+27'), '0');
  const names = <String, String>{'phone': 'phone number', 'email': 'email', 'website': 'website'};
  final text = <String, String>{}, differs = <String>[];
  for (final k in CardForm.fields) {
    final said = read[k];
    if (said is! String || said.trim().isEmpty) continue;
    final here = now.of(k);
    if (here.isEmpty) {
      text[k] = said.trim();
    } else if (names[k] != null && plain(here) != plain(said)) {
      differs.add('Your printed card has another ${names[k]}, ${said.trim()}. I left $here.');
    }
  }
  final list = read['services'];
  return (text: text, services: now.services.isEmpty && list is List ? list.whereType<String>().toList() : const <String>[], differs: differs);
}

/// The colour that stands out in a picture, from its pixels (red, green, blue, see-through, over and over); null when it is black, white and grey.
String? strongColour(Uint8List rgba) {
  const bins = 24;
  final weight = List<double>.filled(bins, 0), red = List<double>.filled(bins, 0), green = List<double>.filled(bins, 0), blue = List<double>.filled(bins, 0);
  final step = math.max(1, rgba.length ~/ 4 ~/ 40000) * 4;
  var seen = 0;
  for (var i = 0; i + 3 < rgba.length; i += step) {
    seen++;
    final r = rgba[i] / 255, g = rgba[i + 1] / 255, b = rgba[i + 2] / 255, high = math.max(r, math.max(g, b)), low = math.min(r, math.min(g, b)), d = high - low;
    if (high < 0.18 || d / high < 0.38) continue;   // black, grey, white, and paper in yellow light
    final hue = high == r ? ((g - b) / d) % 6 : high == g ? (b - r) / d + 2 : (r - g) / d + 4, at = (hue / 6 * bins).floor() % bins, w = d / high;
    weight[at] += w;
    red[at] += r * w;
    green[at] += g * w;
    blue[at] += b * w;
  }
  var best = 0;
  for (var i = 1; i < bins; i++) {
    if (weight[i] > weight[best]) best = i;
  }
  if (seen == 0 || weight[best] < seen * 0.015) return null;
  String two(double v) => (v / weight[best] * 255).round().clamp(0, 255).toRadixString(16).padLeft(2, '0').toUpperCase();
  return '#${two(red[best])}${two(green[best])}${two(blue[best])}';
}
