import 'dart:math';

import 'package:flutter_test/flutter_test.dart';
import 'package:the_office/core/pkce.dart';

void main() {
  test('the challenge is the SHA-256 of the secret (RFC 7636 appendix B pair)', () {
    final p = Pkce.fromVerifier('dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk');
    expect(p.challenge, 'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM');
  });

  test('a made secret is 43 URL-safe characters, its challenge too, and each one is new', () {
    final a = Pkce.create(Random(1)), b = Pkce.create(Random(2));
    final safe = RegExp(r'^[A-Za-z0-9_-]{43}$');
    expect(safe.hasMatch(a.verifier), isTrue);
    expect(safe.hasMatch(a.challenge), isTrue);
    expect(a.verifier == b.verifier, isFalse);
    expect(Pkce.create().verifier == Pkce.create().verifier, isFalse);
  });
}
