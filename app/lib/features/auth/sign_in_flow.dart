// The browser step of signing in: open Google's page with a fresh secret, get the one-time code back, swap it for a session.
import 'package:flutter_web_auth_2/flutter_web_auth_2.dart';

import '../../core/pkce.dart';
import '../../data/auth_api.dart';

abstract class SignInFlow {
  /// The new session, or null when the person closed the page or the server refused.
  Future<AuthSession?> run();
}

/// The server that is live today (before the code swap is switched on) puts the session straight in the address; the earlier app accepts that too, so this one does. Null when the address carries no token.
AuthSession? sessionFromOlderServer(Uri back) {
  final q = back.queryParameters;
  final token = q['token'];
  if (token == null || token.isEmpty) return null;
  return AuthSession(token, email: q['email'], role: q['role']);
}

class GoogleSignInFlow implements SignInFlow {
  final String baseUrl;
  final AuthApi api;
  const GoogleSignInFlow(this.baseUrl, this.api);

  /// Which step failed last time, in a few plain words, so the screen can say so instead of guessing.
  static String? lastWhy;
  String? get why => lastWhy;

  @override
  Future<AuthSession?> run() async {
    lastWhy = null;
    try {
      final pkce = Pkce.create();
      final result = await FlutterWebAuth2.authenticate(
        url: '$baseUrl/auth/google/login?code_challenge=${pkce.challenge}',
        callbackUrlScheme: 'theoffice',
      );
      final code = Uri.parse(result).queryParameters['code'];
      final back = Uri.parse(result);
      final older = sessionFromOlderServer(back);
      if (code == null && older != null) return older;
      final err = back.queryParameters['error'];
      if (code == null) {
        lastWhy = err != null ? 'the server said: $err' : 'no code came back to the app';
        return null;
      }
      final session = await api.exchange(code, pkce.verifier);
      if (session == null) lastWhy = 'the server refused the code (${api is HttpAuthApi ? (api as HttpAuthApi).lastNote : 'unknown'})';
      return session;
    } catch (e) {
      final text = e.toString().replaceAll(RegExp(r'\s+'), ' ');
      lastWhy = 'the browser step stopped: ${text.length > 90 ? text.substring(0, 90) : text}';
      return null;
    }
  }
}
