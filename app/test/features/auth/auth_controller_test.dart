import 'package:flutter_test/flutter_test.dart';
import 'package:the_office/engine/engine_mode.dart';
import 'package:the_office/data/auth_api.dart';
import 'package:the_office/features/auth/auth_controller.dart';
import 'package:the_office/features/auth/session_store.dart';
import 'package:the_office/features/auth/sign_in_flow.dart';

class _Api implements AuthApi {
  BusinessMode? answer;
  int? minBuild;
  String? asked;
  _Api(this.answer, [this.minBuild]);
  @override
  Future<AuthSession?> exchange(String code, String verifier) async => null;
  @override
  Future<MeResult> me(String? token) async {
    asked = token;
    return MeResult(answer, minBuild);
  }
}

class _Flow implements SignInFlow {
  AuthSession? session;
  _Flow(this.session);
  @override
  Future<AuthSession?> run() async => session;
}

AuthController _make(MemorySessionStore store, _Api api, [_Flow? flow]) => AuthController(store: store, api: api, flow: flow ?? _Flow(null));

void main() {
  test('nothing saved: signed out, and no session is sent', () async {
    final api = _Api(null);
    final c = _make(MemorySessionStore(), api);
    await c.start();
    expect(c.phase, AuthPhase.signedOut);
    expect(api.asked, isNull);
  });

  test('a build older than the server\'s minimum is told to update, signed in or not', () async {
    final signedOut = AuthController(store: MemorySessionStore(), api: _Api(null, 7), flow: _Flow(null), build: 6);
    await signedOut.start();
    expect(signedOut.phase, AuthPhase.updateRequired);
    final signedIn = AuthController(store: MemorySessionStore('tok'), api: _Api(BusinessMode.engine, 7), flow: _Flow(null), build: 6);
    await signedIn.start();
    expect(signedIn.phase, AuthPhase.updateRequired);
  });

  test('a build at or above the minimum carries on as normal', () async {
    final c = AuthController(store: MemorySessionStore('tok'), api: _Api(BusinessMode.engine, 7), flow: _Flow(null), build: 7);
    await c.start();
    expect(c.phase, AuthPhase.ready);
  });

  test('a saved session for an engine business opens the engine', () async {
    final api = _Api(BusinessMode.engine);
    final c = _make(MemorySessionStore('tok'), api);
    await c.start();
    expect(c.phase, AuthPhase.ready);
    expect(c.token, 'tok');
    expect(api.asked, 'tok');
  });

  test('an expired session is forgotten and the person is told', () async {
    final store = MemorySessionStore('old');
    final c = _make(store, _Api(null));
    await c.start();
    expect(c.phase, AuthPhase.signedOut);
    expect(store.token, isNull);
    expect(c.notice, contains('ended'));
  });

  test('a business on the earlier app never opens the engine, and the session is kept', () async {
    final store = MemorySessionStore('tok');
    final c = _make(store, _Api(BusinessMode.legacy));
    await c.start();
    expect(c.phase, AuthPhase.notEngine);
    expect(store.token, 'tok');
  });

  test('an unreadable answer is offline, never the engine; retry asks again', () async {
    final api = _Api(BusinessMode.unknown);
    final c = _make(MemorySessionStore('tok'), api);
    await c.start();
    expect(c.phase, AuthPhase.offline);
    api.answer = BusinessMode.engine;
    await c.retry();
    expect(c.phase, AuthPhase.ready);
  });

  test('signing in keeps the session and opens the engine', () async {
    final store = MemorySessionStore();
    final c = _make(store, _Api(BusinessMode.engine), _Flow(const AuthSession('new', email: 'a@b.co', role: 'owner')));
    await c.start();
    await c.signIn();
    expect(store.token, 'new');
    expect(c.phase, AuthPhase.ready);
  });

  test('a sign-in that does not finish stays signed out with a plain message', () async {
    final store = MemorySessionStore();
    final c = _make(store, _Api(BusinessMode.engine), _Flow(null));
    await c.start();
    await c.signIn();
    expect(store.token, isNull);
    expect(c.phase, AuthPhase.signedOut);
    expect(c.notice, isNotNull);
  });

  test('signing out forgets the session', () async {
    final store = MemorySessionStore('tok');
    final c = _make(store, _Api(BusinessMode.engine));
    await c.start();
    await c.signOut();
    expect(store.token, isNull);
    expect(c.token, isNull);
    expect(c.phase, AuthPhase.signedOut);
  });
}
