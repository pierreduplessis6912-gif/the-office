// What a person puts into "Where" (docs/decisions/on-the-map.md): words, a location somebody sent (read into a spot by the engine), or where this phone is now; and opening the phone's own map.
import 'dart:async' show Timer;

import 'package:flutter/widgets.dart' show TextEditingController, TextSelection, ChangeNotifier;
import 'package:url_launcher/url_launcher.dart';

import '../engine/engine_api.dart';
import 'place.dart';
import 'whereabouts.dart';

export 'place.dart';

typedef OpenLink = Future<bool> Function(Uri url);

/// Opens it in the phone's own map. False when this device has nothing to open it with. Tests put a stand-in here.
OpenLink openLink = (url) => launchUrl(url, mode: LaunchMode.externalApplication, webOnlyWindowName: '_blank');

Future<bool> openMap(Uri url) async {
  try {
    return await openLink(url);
  } catch (_) {
    return false;
  }
}

/// A link or numbers from a map, read into a spot by the engine; [said] is why not, in words.
Future<({String? pin, String? said})> readSpot(EngineApi api, String text) async {
  try {
    final r = await api.read('/engine/business/place?text=${Uri.encodeQueryComponent(text)}'), body = r.body, got = body is Map ? body['result'] : null;
    if (r.status == 200 && got is Map && got['pin'] is String) return (pin: got['pin'] as String, said: null);
    return (pin: null, said: body is Map && body['message'] is String ? body['message'] as String : null);
  } catch (_) {
    return (pin: null, said: null);
  }
}

/// Whole addresses for what was typed so far; [down] when the search did not answer, and typing goes on as it did.
Future<({List<Place> found, bool down})> findStreets(EngineApi api, String typed) async {
  try {
    final r = await api.read('/engine/business/place?typing=${Uri.encodeQueryComponent(typed)}'), body = r.body, got = body is Map ? body['result'] : null, found = got is Map ? got['found'] : null;
    if (r.status != 200 || got is! Map || got['down'] == true || found is! List) return (found: const <Place>[], down: true);
    return (found: <Place>[for (final f in found) if (Place.read(f) case final p? when p.address.isNotEmpty) p], down: false);
  } catch (_) {
    return (found: const <Place>[], down: true);
  }
}

/// A map link, or the two numbers of a spot, somewhere in what was pasted.
final RegExp _sent = RegExp(r'https?://\S+|-?\d{1,2}\.\d{4,}\s*,\s*-?\d{1,3}\.\d{4,}');

/// How the search for streets stands. It always says so: silence looked like a box without a search (Pierre, 2026-12-30: "on this card it doesnt come up with search").
enum Streets { quiet, looking, none, down }

final RegExp _aWord = RegExp(r'\p{L}{3}', unicode: true);

/// What a person says about where something is: words, an exact spot, or both.
class WhereChoice extends ChangeNotifier {
  WhereChoice({String address = '', String? pin, this.theirs, this.locate = whereNow, this.spot = true}) {
    start(address, pin);
    text.addListener(_typed);
  }

  final TextEditingController text = TextEditingController();
  final Locate locate;

  /// False where only words are kept, like the address read off a photographed paper: streets are offered, a spot is not.
  final bool spot;

  /// Where it is when nothing is said here: the customer's own address.
  Place? theirs;
  String? said;

  /// Addresses that fit what was typed; a tap takes one.
  List<Place> found = const <Place>[];
  Streets streets = Streets.quiet;
  Timer? _soon;
  bool busy = false;
  EngineApi? api;

  /// The spot that came with an address counts only while that address stands; one the person set themselves stays.
  String _with = '', _last = '';
  String? _came, _set;
  bool _off = false;

  String get address => text.text.trim().replaceAll(RegExp(r'\s+'), ' ');
  String? get pin => _off ? null : _set ?? (address == _with ? _came : null);

  /// What would be opened on the map now.
  Place? get at => address.isEmpty && pin == null ? theirs : Place(address: address, pin: pin);

  /// Why it cannot be sent as it is, or null.
  String? get problem => busy ? 'One moment, the spot is still being read.' : _sent.hasMatch(text.text) ? !spot ? 'Only the address in words can be kept here.' : 'That location could not be read yet. Take it out of "Where", or paste it again.' : null;

  /// As a job and a service case are told it: only what was said.
  Map<String, Object?> get asSite => <String, Object?>{if (address.isNotEmpty) 'siteAddress': address, if (pin != null) 'mapPin': pin};

  void start(String address, String? pin) {
    _with = address.trim().replaceAll(RegExp(r'\s+'), ' ');
    _came = pin;
    _set = null;
    _off = false;
    _last = address;
    text.text = address;
  }

  void _typed() {
    if (text.text == _last) return;
    _last = text.text;
    said = null;
    final m = _sent.firstMatch(text.text);
    if (m != null && spot && !busy && api != null) _pasted(m.group(0)!);
    _look(m == null);
    notifyListeners();
  }

  /// Asked when the finger rests, never for each letter.
  void _look(bool words) {
    _soon?.cancel();
    final typed = address;
    if (!words || typed.length < 4 || !_aWord.hasMatch(typed) || api == null) {
      found = const <Place>[];
      streets = Streets.quiet;
      return;
    }
    streets = Streets.looking;
    _soon = Timer(const Duration(milliseconds: 350), () async {
      final got = await findStreets(api!, typed);
      if (_gone || address != typed) return;   // typed on meanwhile
      found = <Place>[for (final p in got.found) if (p.address.toLowerCase() != typed.toLowerCase()) p];
      streets = got.down ? Streets.down : got.found.isEmpty ? Streets.none : Streets.quiet;
      notifyListeners();
    });
  }

  void take(Place p) {
    _soon?.cancel();
    found = const <Place>[];
    streets = Streets.quiet;
    start(p.address, spot ? p.pin : null);
    text.selection = TextSelection.collapsed(offset: p.address.length);
    notifyListeners();
  }

  void closeFound() {
    _soon?.cancel();
    if (found.isEmpty) return;
    found = const <Place>[];
    notifyListeners();
  }

  Future<void> _pasted(String sent) async {
    busy = true;
    final got = await readSpot(api!, sent);
    busy = false;
    if (_gone) return;
    if (got.pin == null) {
      said = got.said ?? 'That location could not be read. Try again.';
    } else {
      _set = got.pin;
      _off = false;
      said = 'Got the exact spot.';
      final left = text.text.replaceFirst(sent, ' ').replaceAll(RegExp(r'\s+'), ' ').trim();
      _last = left;
      text.text = left;
    }
    notifyListeners();
  }

  Future<void> here() async {
    busy = true;
    said = null;
    notifyListeners();
    final w = await locate();
    busy = false;
    if (_gone) return;
    if (w.pin == null) {
      said = w.problem;
    } else {
      _set = w.pin;
      _off = false;
      said = w.metres > 30 ? 'The phone is only sure to within ${w.metres} metres. Look at it on the map first.' : 'Got the exact spot, to within ${w.metres} metres.';
    }
    notifyListeners();
  }

  void unpin() {
    _set = null;
    _off = true;
    said = null;
    notifyListeners();
  }

  bool _gone = false;
  @override
  void dispose() {
    _gone = true;
    _soon?.cancel();
    text.dispose();
    super.dispose();
  }
}
