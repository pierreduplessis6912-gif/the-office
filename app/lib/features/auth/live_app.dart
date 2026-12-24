// The live app: sign in, then whatever home it is given (lib/live_home.dart puts the orb loop there). Nothing else lives here.
import 'package:flutter/material.dart';

import '../../core/config.dart';
import '../../core/office_theme.dart';
import '../../data/auth_api.dart';
import 'auth_controller.dart';
import 'session_store.dart';
import 'sign_in_flow.dart';
import 'sign_in_screen.dart';

/// Builds the home for a signed-in session: lib/live_home.dart gives the real one, tests give a stand-in.
typedef LiveHomeBuilder = Widget Function(String token, VoidCallback onSignOut);

class LiveApp extends StatefulWidget {
  final AuthController? controller;
  final LiveHomeBuilder homeBuilder;

  /// Wraps every page (the orb goes here, put in by live_main.dart: one feature does not import another).
  final TransitionBuilder? pageWrapper;
  const LiveApp({super.key, this.controller, required this.homeBuilder, this.pageWrapper, this.observers = const <NavigatorObserver>[]});

  /// What watches the pages come and go (the orb, so that it is on every one).
  final List<NavigatorObserver> observers;

  @override
  State<LiveApp> createState() => _LiveAppState();
}

class _LiveAppState extends State<LiveApp> {
  late final AuthController _auth = widget.controller ?? _defaultController();

  static AuthController _defaultController() {
    final api = HttpAuthApi(officeApiBase);
    // A STAGING build (staging.yml, mode live-apk) carries a 7-day login for the staging sample business; every other build leaves it unset and signs in with Google.
    const staging = String.fromEnvironment('STAGING_SESSION_TOKEN');
    final SessionStore store = staging.isEmpty ? const SecureSessionStore() : MemorySessionStore(staging);
    return AuthController(store: store, api: api, flow: GoogleSignInFlow(officeApiBase, api));
  }

  @override
  void initState() {
    super.initState();
    _auth.start();
  }

  Widget _home(String token) => widget.homeBuilder(token, _auth.signOut);

  @override
  Widget build(BuildContext context) => MaterialApp(
        title: 'The Office',
        debugShowCheckedModeBanner: false,
        theme: officeTheme(),
        builder: widget.pageWrapper,
        navigatorObservers: widget.observers,
        home: ListenableBuilder(
          listenable: _auth,
          builder: (context, _) => _auth.phase == AuthPhase.ready ? _home(_auth.token!) : AuthStatusScreen(controller: _auth),
        ),
      );
}
