// What the app knows about who is signed in. The only place that decides which screen the person sees first.
import 'dart:async';

import 'package:flutter/foundation.dart';

import '../../core/app_build.dart';
import '../../data/auth_api.dart';
import '../../engine/engine_mode.dart';
import 'session_store.dart';
import 'sign_in_flow.dart';
import '../../data/draft_keeper.dart';

enum AuthPhase { starting, signedOut, ready, notEngine, offline, updateRequired }

class AuthController extends ChangeNotifier {
  final SessionStore store;
  final AuthApi api;
  final SignInFlow flow;
  /// This app's own build; tests give another.
  final int build;
  AuthController({required this.store, required this.api, required this.flow, this.build = appBuild});

  AuthPhase phase = AuthPhase.starting;
  String? token;
  String? notice;

  Future<void> start() async {
    final saved = await store.read();
    if (saved == null) {
      // Signed out: still ask, so an app that is too old says so before the person signs in.
      final me = await api.me(null);
      return _set(_tooOld(me) ? AuthPhase.updateRequired : AuthPhase.signedOut);
    }
    await _check(saved);
  }

  bool _tooOld(MeResult me) => me.minBuild != null && build < me.minBuild!;

  Future<void> signIn() async {
    notice = null;
    final session = await flow.run();
    if (session == null) {
      final f = flow;
      final why = f is GoogleSignInFlow ? f.why : null;
      notice = why == null ? 'Sign-in did not finish. Try again.' : 'Sign-in did not finish ($why). Try again.';
      return _set(AuthPhase.signedOut);
    }
    await store.write(session.token);
    await _check(session.token);
  }

  Future<void> signOut() async {
    await store.clear();
    unawaited(const PhoneDraftKeeper().forget());   // a quote half made is not left for the next person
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
    final me = await api.me(candidate);
    if (_tooOld(me)) return _set(AuthPhase.updateRequired);
    final mode = me.mode;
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
