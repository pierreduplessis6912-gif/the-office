// The two server calls sign-in needs: swap a code for a session, and ask what kind of business this is. No screens here.
import 'dart:convert';

import 'package:http/http.dart' as http;

import '../engine/engine_mode.dart';

class AuthSession {
  final String token;
  final String? email;
  final String? role;
  const AuthSession(this.token, {this.email, this.role});
}

abstract class AuthApi {
  /// The session for a code and the secret the app kept, or null when the server refuses.
  Future<AuthSession?> exchange(String code, String verifier);

  /// The business kind for this session. Null means the server rejected the session (it has expired); unknown means it could not be read.
  Future<BusinessMode?> mode(String token);
}

class HttpAuthApi implements AuthApi {
  final String baseUrl;
  final http.Client _client;
  HttpAuthApi(this.baseUrl, [http.Client? client]) : _client = client ?? http.Client();

  @override
  Future<AuthSession?> exchange(String code, String verifier) async {
    try {
      final res = await _client.post(
        Uri.parse('$baseUrl/auth/exchange'),
        headers: {'Content-Type': 'application/json'},
        body: jsonEncode({'code': code, 'code_verifier': verifier}),
      );
      if (res.statusCode != 200) return null;
      final body = jsonDecode(res.body);
      if (body is! Map || body['token'] is! String) return null;
      return AuthSession(body['token'] as String, email: body['email'] as String?, role: body['role'] as String?);
    } catch (_) {
      return null;
    }
  }

  @override
  Future<BusinessMode?> mode(String token) async {
    try {
      final res = await _client.get(Uri.parse('$baseUrl/auth/me'), headers: {'Authorization': 'Bearer $token'});
      if (res.statusCode == 401) return null;
      if (res.statusCode != 200) return BusinessMode.unknown;
      final body = jsonDecode(res.body);
      if (body is Map && body['signedIn'] == false) return null;
      return businessModeFrom(body);
    } catch (_) {
      return BusinessMode.unknown;
    }
  }
}
