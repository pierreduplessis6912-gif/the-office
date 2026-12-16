// The live app: sign in, then the engine. Nothing else lives here.
import 'package:flutter/material.dart';

import '../../core/config.dart';
import '../../core/office_theme.dart';
import '../../data/step_up.dart';
import '../../engine/engine_live_home.dart';
import '../../engine/http_engine_api.dart';
import '../../engine/voice_recorder.dart';
import '../../engine/voice_recorder_device.dart';
import '../../data/auth_api.dart';
import 'auth_controller.dart';
import 'session_store.dart';
import 'sign_in_flow.dart';
import 'sign_in_screen.dart';

/// Builds the engine for a signed-in session. Tests give a stand-in.
typedef LiveHomeBuilder = Widget Function(String token, VoidCallback onSignOut);

class LiveApp extends StatefulWidget {
  final AuthController? controller;
  final LiveHomeBuilder? homeBuilder;

  /// Wraps every page (the orb goes here, put in by live_main.dart: one feature does not import another).
  final TransitionBuilder? pageWrapper;
  const LiveApp({super.key, this.controller, this.homeBuilder, this.pageWrapper});

  @override
  State<LiveApp> createState() => _LiveAppState();
}

class _LiveAppState extends State<LiveApp> {
  late final AuthController _auth = widget.controller ?? _defaultController();
  VoiceRecorder? _recorder;

  static AuthController _defaultController() {
    final api = HttpAuthApi(officeApiBase);
    return AuthController(store: const SecureSessionStore(), api: api, flow: GoogleSignInFlow(officeApiBase, api));
  }

  @override
  void initState() {
    super.initState();
    _auth.start();
  }

  Widget _home(String token) {
    final build = widget.homeBuilder;
    if (build != null) return build(token, _auth.signOut);
    _recorder ??= DeviceVoiceRecorder();
    return EngineLiveHome(
      baseUrl: officeApiBase,
      sessionToken: token,
      onSignOut: _auth.signOut,
      voiceRecorder: _recorder,
      apiFactory: (base, t) => HttpEngineApi(baseUrl: base, sessionToken: t, stepUpPass: StepUp(base, t).pass),
    );
  }

  @override
  Widget build(BuildContext context) => MaterialApp(
        title: 'The Office',
        debugShowCheckedModeBanner: false,
        theme: officeTheme(),
        builder: widget.pageWrapper,
        home: ListenableBuilder(
          listenable: _auth,
          builder: (context, _) => _auth.phase == AuthPhase.ready ? _home(_auth.token!) : AuthStatusScreen(controller: _auth),
        ),
      );
}
