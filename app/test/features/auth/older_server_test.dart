import 'package:flutter_test/flutter_test.dart';
import 'package:the_office/features/auth/sign_in_flow.dart';

void main() {
  test('a session in the address (the server live today) signs the person in', () {
    final s = sessionFromOlderServer(Uri.parse('theoffice://auth-callback?token=abc&email=p%40x.za&role=owner'));
    expect(s?.token, 'abc');
    expect(s?.email, 'p@x.za');
    expect(s?.role, 'owner');
  });
  test('no token means nothing to sign in with', () {
    expect(sessionFromOlderServer(Uri.parse('theoffice://auth-callback')), isNull);
    expect(sessionFromOlderServer(Uri.parse('theoffice://auth-callback?code=zzz')), isNull);
  });
}
