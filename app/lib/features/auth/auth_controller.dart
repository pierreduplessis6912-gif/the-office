// What the app knows about who is signed in. The only place that decides which screen the person sees first.
import 'package:flutter/foundation.dart';

import '../../engine/engine_mode.dart';
import '../../data/auth_api.dart';
import 'session_store.dart';
import 'sign_in_flow.dart';

enum AuthPhase { starting, signedOut, ready, notEngine, offline }

class AuthController extends ChangeNotifier {
  final SessionStore store;
  final AuthApi api;
  final SignInFlow flow;
  AuthController({required this.store, required this.api, required this.flow});

  AuthPhase phase = AuthPhase.starting;
  String? token;
  String? notice;

  Future<void> start() async {
    final saved = await store.read();
    if (saved == null) return _set(AuthPhase.signedOut);
    await _check(saved);
  }

  Future<void> signIn() async {
    notice = null;
    final session = await flow.run();
    if (session == null) {
      notice = 'Sign-in did not finish. Try again.';
      return _set(AuthPhase.signedOut);
    }
    await store.write(session.token);
    await _check(session.token);
  }

  Future<void> signOut() async {
    await store.clear();
    token = null;
    notice = null;
    _set(AuthPhase.signedOut);
  }

  Future<void> retry() async {
    final saved = token ?? await store.read();
    if (saved == null) return _set(AuthPhase.signedOut);
    await _check(saved);
  }

  Future<void> _check(String candidate) async {
    _set(AuthPhase.starting);
    final mode = await api.mode(candidate);
    if (mode == null) {
      await store.clear();
      token = null;
      notice = 'Your sign-in has ended. Please sign in again.';
      return _set(AuthPhase.signedOut);
    }
    token = candidate;
    if (showsEngineShell(mode)) return _set(AuthPhase.ready);
    _set(mode == BusinessMode.unknown ? AuthPhase.offline : AuthPhase.notEngine);
  }

  void _set(AuthPhase next) {
    phase = next;
    notifyListeners();
  }
}
