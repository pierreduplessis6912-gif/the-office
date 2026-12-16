import 'dart:convert';
import 'dart:math';

import 'package:crypto/crypto.dart';

// The secret that makes a sign-in code useless to anyone but this app (RFC 7636).
// The app makes a random secret (the verifier), tells the server only its SHA-256 (the challenge)
// when the sign-in starts, and shows the secret when it swaps the code for the session.
class Pkce {
  final String verifier;
  final String challenge;
  const Pkce._(this.verifier, this.challenge);

  static Pkce create([Random? random]) {
    final r = random ?? Random.secure();
    final bytes = List<int>.generate(32, (_) => r.nextInt(256));
    return fromVerifier(_b64url(bytes));
  }

  static Pkce fromVerifier(String verifier) =>
      Pkce._(verifier, _b64url(sha256.convert(utf8.encode(verifier)).bytes));

  static String _b64url(List<int> bytes) => base64Url.encode(bytes).replaceAll('=', '');
}
