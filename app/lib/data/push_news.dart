// News from the business while the app is closed (docs/decisions/notifications.md): "Naidoo said yes to Stick-down vinyl" on the phone within moments. This file decides when; the part that talks to Google's message
// service and to Android is push_phone_android.dart, a quiet no-op everywhere else. Until the business's keys exist the engine says so, and nothing of this is seen.
import 'dart:async';

import 'package:flutter/foundation.dart';

import '../engine/engine_api.dart';

/// What a notification was about: a page to open and its number.
class News {
  const News({required this.title, required this.open, required this.id});
  final String title, open;
  final int id;

  static News? of(String? title, Map<String, Object?> data) {
    final open = data['open'], id = int.tryParse('${data['id']}');
    return open is String && id != null ? News(title: title ?? '', open: open, id: id) : null;
  }
}

/// What this app needs to be known to Google's message service; the engine gives it (GET /auth/push).
class PushKeys {
  const PushKeys({required this.apiKey, required this.appId, required this.senderId, required this.projectId});
  final String apiKey, appId, senderId, projectId;

  static PushKeys? of(Object? c) {
    if (c is! Map) return null;
    String? t(String k) => c[k] is String && (c[k] as String).isNotEmpty ? c[k] as String : null;
    final a = t('apiKey'), b = t('appId'), s = t('senderId'), p = t('projectId');
    return a == null || b == null || s == null || p == null ? null : PushKeys(apiKey: a, appId: b, senderId: s, projectId: p);
  }
}

/// The phone's side.
abstract class PushPhone {
  bool get supported;
  Future<bool> begin(PushKeys keys);
  Future<String?> address();
  Stream<String> get newAddress;
  Future<bool> allowed();
  Future<bool> ask();

  /// Came while the app was open.
  Stream<News> get arrived;

  /// Tapped, while the app was still there; [openedWith] is the one that started it.
  Stream<News> get opened;
  Future<News?> openedWith();
  Future<String?> note(String key);
  Future<void> keep(String key, String? value);
}

class NoPushPhone implements PushPhone {
  const NoPushPhone();
  @override
  bool get supported => false;
  @override
  Future<bool> begin(PushKeys keys) async => false;
  @override
  Future<String?> address() async => null;
  @override
  Stream<String> get newAddress => const Stream<String>.empty();
  @override
  Future<bool> allowed() async => false;
  @override
  Future<bool> ask() async => false;
  @override
  Stream<News> get arrived => const Stream<News>.empty();
  @override
  Stream<News> get opened => const Stream<News>.empty();
  @override
  Future<News?> openedWith() async => null;
  @override
  Future<String?> note(String key) async => null;
  @override
  Future<void> keep(String key, String? value) async {}
}

/// The engine's side: the reads and writes of http_engine_api.dart, by path.
abstract class PushApi {
  Future<EngineResponse> read(String path);
  Future<EngineResponse> tellEngine(String path, Map<String, Object?> body);
}

class PushNews extends ChangeNotifier {
  PushNews(this.phone);
  final PushPhone phone;

  /// The one in use, for the send screen: a quote that was just sent is the moment to ask whether to be told.
  static PushNews? current;
  static const String _off = 'customer_news_off', _asked = 'customer_news_asked';

  PushApi? _api;
  bool _begun = false, _askOnReturn = false;
  final List<StreamSubscription<Object?>> _ears = <StreamSubscription<Object?>>[];
  final StreamController<News> _tapped = StreamController<News>.broadcast();
  News? _first;

  /// There are keys, and this phone can be told something.
  bool available = false;

  /// This phone is told: not switched off here, and Android lets the app show it.
  bool on = false;

  Stream<News> get arrived => phone.arrived;
  Stream<News> get tapped => _tapped.stream;

  /// The notification that opened the app, once.
  News? takeFirst() {
    final n = _first;
    _first = null;
    return n;
  }

  /// Somebody is signed in. Never in the way: what fails here is tried again the next time the app starts.
  Future<void> start(PushApi api) async {
    _api = api;
    if (!phone.supported) return;
    try {
      final r = await api.read('/auth/push'), body = r.body;
      final keys = r.status == 200 && body is Map && body['available'] == true ? PushKeys.of(body['config']) : null;
      if (keys == null) return;
      if (!_begun) {
        if (!await phone.begin(keys)) return;
        _begun = true;
        _ears.add(phone.newAddress.listen((_) => unawaited(_give())));
        _ears.add(phone.opened.listen(_tapped.add));
        _first = await phone.openedWith();
      }
      available = true;
      await _give();
      final first = _first;
      if (first != null && _tapped.hasListener) {
        _first = null;
        _tapped.add(first);
      }
    } catch (_) {}
    notifyListeners();
  }

  /// The phone's address goes to the engine; it may change, so it is given at every start.
  Future<void> _give() async {
    final api = _api;
    if (api == null || await phone.note(_off) != null) return;
    final address = await phone.address();
    if (address == null) return;
    final r = await api.tellEngine('/auth/push', <String, Object?>{'token': address});
    on = r.status == 200 && await phone.allowed();
    notifyListeners();
  }

  /// The switch. False when Android does not let the app show notifications.
  Future<bool> turn(bool want) async {
    try {
      if (!want) {
        await phone.keep(_off, '1');
        on = false;
        notifyListeners();
        await _api?.tellEngine('/auth/push/off', const <String, Object?>{});
        return true;
      }
      if (!await phone.allowed() && !await phone.ask()) return false;
      await phone.keep(_off, null);
      await _give();
      return on;
    } catch (_) {
      return false;
    }
  }

  /// A quote went to a customer: the moment to ask, once ever, whether to be told of the answer. After WhatsApp was opened it is asked when the person is back.
  Future<void> sentAQuote({required bool left}) async {
    if (left) {
      _askOnReturn = true;
    } else {
      await _askOnce();
    }
  }

  Future<void> back() async {
    if (!_askOnReturn) return;
    _askOnReturn = false;
    await _askOnce();
  }

  Future<void> _askOnce() async {
    try {
      if (!available || await phone.note(_off) != null || await phone.note(_asked) != null) return;
      await phone.keep(_asked, '1');
      if (await phone.allowed() || await phone.ask()) await _give();
    } catch (_) {}
  }

  /// A test, ten seconds from now. Null when it is on its way, otherwise why not.
  Future<String?> test() async {
    try {
      final r = await _api?.tellEngine('/auth/push/test', const <String, Object?>{});
      if (r?.status == 200) return null;
      return 'The test could not be sent. Turn this off and on again.';
    } catch (_) {
      return 'No connection. Try again.';
    }
  }

  /// Signing out: this phone is told nothing any more. The switch and the answer once given belong to the person, so the next one is asked afresh.
  Future<void> leave() async {
    final api = _api;
    _api = null;
    _askOnReturn = false;
    available = on = false;
    if (!phone.supported) return;
    try {
      await phone.keep(_off, null);
      await phone.keep(_asked, null);
      if (_begun) await api?.tellEngine('/auth/push/off', const <String, Object?>{});
    } catch (_) {}
  }
}
