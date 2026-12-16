// The screens shown before the engine opens: waiting, sign in, and the two honest dead ends.
import 'package:flutter/material.dart';

import '../../core/office_theme.dart';
import 'auth_controller.dart';

class AuthStatusScreen extends StatelessWidget {
  final AuthController controller;
  const AuthStatusScreen({super.key, required this.controller});

  @override
  Widget build(BuildContext context) {
    switch (controller.phase) {
      case AuthPhase.signedOut:
        return _Panel(
          title: 'The Office',
          body: controller.notice ?? 'Sign in with the Google account your Office knows you by.',
          action: 'Sign in with Google',
          actionKey: const Key('sign-in'),
          onAction: controller.signIn,
        );
      case AuthPhase.notEngine:
        return _Panel(
          title: 'Not on this app yet',
          body: 'Your business still runs on the earlier Office app. It moves here when it is ready.',
          action: 'Sign out',
          actionKey: const Key('sign-out'),
          onAction: controller.signOut,
        );
      case AuthPhase.updateRequired:
        return _Panel(
          title: 'Please update',
          body: 'This version of The Office is out of date. Install the latest version to carry on.',
          action: 'Check again',
          actionKey: const Key('check-again'),
          onAction: controller.start,
        );
      case AuthPhase.offline:
        return _Panel(
          title: 'Cannot reach the Office',
          body: 'Check the connection and try again.',
          action: 'Try again',
          actionKey: const Key('retry'),
          onAction: controller.retry,
        );
      default:
        return const Scaffold(body: Center(child: CircularProgressIndicator(key: Key('auth-waiting'))));
    }
  }
}

class _Panel extends StatelessWidget {
  final String title, body, action;
  final Key actionKey;
  final VoidCallback onAction;
  const _Panel({required this.title, required this.body, required this.action, required this.actionKey, required this.onAction});

  @override
  Widget build(BuildContext context) => Scaffold(
        body: SafeArea(
          child: Padding(
            padding: const EdgeInsets.all(28),
            child: Column(
              mainAxisAlignment: MainAxisAlignment.center,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(title, style: officeFigure(size: 34)),
                const SizedBox(height: 14),
                Text(body, style: const TextStyle(fontSize: 16, color: OfficeColors.quiet, height: 1.4)),
                const SizedBox(height: 28),
                FilledButton(key: actionKey, onPressed: onAction, child: Text(action)),
              ],
            ),
          ),
        ),
      );
}
