import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:the_office/data/step_up.dart';
import 'package:the_office/engine/http_engine_api.dart';

void main() {
  http.Response json(Object body, [int status = 200]) => http.Response(jsonEncode(body), status, headers: {'content-type': 'application/json'});

  test('asks Google once, then reuses the pass until it is nearly out', () async {
    var now = DateTime.fromMillisecondsSinceEpoch(1000000);
    var browserOpened = 0;
    final seen = <String>[];
    final client = MockClient((r) async {
      seen.add('${r.method} ${r.url.path}');
      if (r.url.path == '/auth/stepup/start') {
        expect(r.headers['Authorization'], 'Bearer tok');
        expect(jsonDecode(r.body)['code_challenge'], hasLength(43));
        return json({'state': 'S1'});
      }
      expect(jsonDecode(r.body)['code'], 'C1');
      expect(jsonDecode(r.body)['code_verifier'], hasLength(43));
      return json({'pass': 'P${seen.length}', 'expiresAt': now.add(const Duration(minutes: 15)).millisecondsSinceEpoch});
    });
    final step = StepUp('https://x.test', 'tok', client: client, now: () => now, browser: (url) async {
      browserOpened++;
      expect(url, contains('/auth/google/login?stepup=S1'));
      return 'theoffice://auth-callback?stepup_code=C1';
    });
    final first = await step.pass();
    expect(first, isNotNull);
    now = now.add(const Duration(minutes: 10));
    expect(await step.pass(), first);
    expect(browserOpened, 1);
    now = now.add(const Duration(minutes: 5));
    expect(await step.pass(), isNot(first));
    expect(browserOpened, 2);
  });

  test('a closed page or a refused sign-in gives no pass', () async {
    final client = MockClient((r) async => json({'state': 'S1'}));
    expect(await StepUp('https://x.test', 'tok', client: client, browser: (_) async => 'theoffice://auth-callback?error=stepup_mismatch').pass(), isNull);
    expect(await StepUp('https://x.test', 'tok', client: client, browser: (_) async => throw Exception('closed')).pass(), isNull);
    final refused = MockClient((r) async => json({'error': 'no'}, 401));
    expect(await StepUp('https://x.test', 'tok', client: refused, browser: (_) async => 'x').pass(), isNull);
  });

  test('a money approval the server holds for a fresh sign-in is retried once with the pass', () async {
    final headers = <String?>[];
    final client = MockClient((r) async {
      headers.add(r.headers['X-Step-Up']);
      return r.headers['X-Step-Up'] == null ? json({'error': 'confirm with a fresh Google sign-in', 'code': 'step_up_required'}, 403) : json({'status': 'confirmed'});
    });
    var asked = 0;
    final api = HttpEngineApi(baseUrl: 'https://x.test', sessionToken: 'tok', client: client, stepUpPass: () async { asked++; return 'PASS'; });
    final res = await api.confirm(7);
    expect(res.status, 200);
    expect(headers, [null, 'PASS']);
    expect(asked, 1);
  });

  test('without a pass the person sees the server\'s own refusal, and other refusals are not retried', () async {
    final client = MockClient((r) async => json({'error': 'confirm with a fresh Google sign-in', 'code': 'step_up_required'}, 403));
    final declined = HttpEngineApi(baseUrl: 'https://x.test', sessionToken: 'tok', client: client, stepUpPass: () async => null);
    expect((await declined.confirm(7)).status, 403);
    var calls = 0;
    final other = MockClient((r) async { calls++; return json({'error': 'no'}, 403); });
    final plain = HttpEngineApi(baseUrl: 'https://x.test', sessionToken: 'tok', client: other, stepUpPass: () async => 'PASS');
    expect((await plain.confirm(7)).status, 403);
    expect(calls, 1);
    final none = HttpEngineApi(baseUrl: 'https://x.test', sessionToken: 'tok', client: client);
    expect((await none.confirm(7)).status, 403);
  });
}
