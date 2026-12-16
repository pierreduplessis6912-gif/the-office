// A fresh Google sign-in before a money-moving approval. The server asks for it when the approval is of a kind that moves money (the answer carries code "step_up_required").
// One pass lasts 15 minutes and is kept in memory only, so a second approval inside the window does not ask again.
import 'dart:convert';

import 'package:flutter_web_auth_2/flutter_web_auth_2.dart';
import 'package:http/http.dart' as http;

import '../core/pkce.dart';

/// Opens the sign-in page and returns the address the browser came back to. Tests give a stand-in.
typedef StepUpBrowser = Future<String> Function(String url);

Future<String> _openBrowser(String url) => FlutterWebAuth2.authenticate(url: url, callbackUrlScheme: 'theoffice');

class StepUp {
  final String baseUrl;
  final String sessionToken;
  final http.Client _client;
  final StepUpBrowser _browser;
  final DateTime Function() _now;
  String? _pass;
  DateTime _until = DateTime.fromMillisecondsSinceEpoch(0);

  StepUp(this.baseUrl, this.sessionToken, {http.Client? client, StepUpBrowser? browser, DateTime Function()? now})
      : _client = client ?? http.Client(),
        _browser = browser ?? _openBrowser,
        _now = now ?? DateTime.now;

  /// A pass that is good for at least another half minute, asking Google again when there is none. Null when the person closed the page or Google did not confirm them.
  Future<String?> pass() async {
    final held = _pass;
    if (held != null && _until.isAfter(_now().add(const Duration(seconds: 30)))) return held;
    try {
      final pkce = Pkce.create();
      final headers = {'Authorization': 'Bearer $sessionToken', 'Content-Type': 'application/json'};
      final started = await _client.post(Uri.parse('$baseUrl/auth/stepup/start'), headers: headers, body: jsonEncode({'code_challenge': pkce.challenge}));
      if (started.statusCode != 200) return null;
      final state = (jsonDecode(started.body) as Map)['state'] as String;
      final back = await _browser('$baseUrl/auth/google/login?stepup=${Uri.encodeQueryComponent(state)}');
      final code = Uri.parse(back).queryParameters['stepup_code'];
      if (code == null) return null;
      final done = await _client.post(Uri.parse('$baseUrl/auth/stepup/exchange'), headers: headers, body: jsonEncode({'code': code, 'code_verifier': pkce.verifier}));
      if (done.statusCode != 200) return null;
      final body = jsonDecode(done.body) as Map;
      _pass = body['pass'] as String?;
      _until = DateTime.fromMillisecondsSinceEpoch((body['expiresAt'] as num).toInt());
      return _pass;
    } catch (_) {
      return null;
    }
  }
}
