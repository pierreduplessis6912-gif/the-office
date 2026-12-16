// The browser step of signing in: open Google's page with a fresh secret, get the one-time code back, swap it for a session.
import 'package:flutter_web_auth_2/flutter_web_auth_2.dart';

import '../../core/pkce.dart';
import '../../data/auth_api.dart';

abstract class SignInFlow {
  /// The new session, or null when the person closed the page or the server refused.
  Future<AuthSession?> run();
}

class GoogleSignInFlow implements SignInFlow {
  final String baseUrl;
  final AuthApi api;
  const GoogleSignInFlow(this.baseUrl, this.api);

  @override
  Future<AuthSession?> run() async {
    try {
      final pkce = Pkce.create();
      final result = await FlutterWebAuth2.authenticate(
        url: '$baseUrl/auth/google/login?code_challenge=${pkce.challenge}',
        callbackUrlScheme: 'theoffice',
      );
      final code = Uri.parse(result).queryParameters['code'];
      if (code == null) return null;
      return api.exchange(code, pkce.verifier);
    } catch (_) {
      return null;
    }
  }
}
