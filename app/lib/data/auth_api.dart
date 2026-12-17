// The two server calls sign-in needs: swap a code for a session, and ask what kind of business this is. No screens here.
import 'dart:convert';

import 'package:flutter/foundation.dart' show TargetPlatform, defaultTargetPlatform, kIsWeb;
import 'package:http/http.dart' as http;

import '../engine/engine_mode.dart';

/// The name shown in the person's list of signed-in devices.
String deviceName() {
  if (kIsWeb) return 'Web browser';
  switch (defaultTargetPlatform) {
    case TargetPlatform.android:
      return 'Android phone';
    case TargetPlatform.iOS:
      return 'iPhone';
    default:
      return 'This device';
  }
}

class AuthSession {
  final String token;
  final String? email;
  final String? role;
  const AuthSession(this.token, {this.email, this.role});
}

/// What /auth/me said: the business kind (null when the server rejected the session), and the oldest app build still served (null when it names none).
class MeResult {
  final BusinessMode? mode;
  final int? minBuild;
  const MeResult(this.mode, [this.minBuild]);
}

abstract class AuthApi {
  /// The session for a code and the secret the app kept, or null when the server refuses.
  Future<AuthSession?> exchange(String code, String verifier);

  /// Asks /auth/me. With no token it only learns the minimum build. A rejected session gives a null mode; an unreadable answer gives unknown.
  Future<MeResult> me(String? token);
}

class HttpAuthApi implements AuthApi {
  final String baseUrl;
  final http.Client _client;
  HttpAuthApi(this.baseUrl, [http.Client? client]) : _client = client ?? http.Client();

  /// What the last exchange got back, for the sign-in screen to show.
  String lastNote = 'not tried';

  @override
  Future<AuthSession?> exchange(String code, String verifier) async {
    try {
      final res = await _client.post(
        Uri.parse('$baseUrl/auth/exchange'),
        headers: {'Content-Type': 'application/json'},
        body: jsonEncode({'code': code, 'code_verifier': verifier, 'device': deviceName()}),
      );
      lastNote = 'status ${res.statusCode}';
      if (res.statusCode != 200) return null;
      final body = jsonDecode(res.body);
      if (body is! Map || body['token'] is! String) return null;
      return AuthSession(body['token'] as String, email: body['email'] as String?, role: body['role'] as String?);
    } catch (e) {
      lastNote = 'no connection: ${e.runtimeType}';
      return null;
    }
  }

  @override
  Future<MeResult> me(String? token) async {
    try {
      final res = await _client.get(Uri.parse('$baseUrl/auth/me'), headers: {if (token != null) 'Authorization': 'Bearer $token'});
      if (res.statusCode == 401) return const MeResult(null);
      if (res.statusCode != 200) return const MeResult(BusinessMode.unknown);
      final body = jsonDecode(res.body);
      final min = body is Map && body['minAppBuild'] is int ? body['minAppBuild'] as int : null;
      if (body is Map && body['signedIn'] == false) return MeResult(null, min);
      return MeResult(businessModeFrom(body), min);
    } catch (_) {
      return const MeResult(BusinessMode.unknown);
    }
  }
}
