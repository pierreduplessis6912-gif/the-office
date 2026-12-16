import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:the_office/engine/engine_mode.dart';
import 'package:the_office/data/auth_api.dart';
import 'package:the_office/features/auth/auth_controller.dart';
import 'package:the_office/features/auth/live_app.dart';
import 'package:the_office/features/auth/session_store.dart';
import 'package:the_office/features/auth/sign_in_flow.dart';

class _Api implements AuthApi {
  final BusinessMode? answer;
  _Api(this.answer);
  @override
  Future<AuthSession?> exchange(String code, String verifier) async => null;
  @override
  Future<MeResult> me(String? token) async => MeResult(answer);
}

class _Flow implements SignInFlow {
  @override
  Future<AuthSession?> run() async => const AuthSession('tok');
}

Widget _app(MemorySessionStore store, BusinessMode? mode) => LiveApp(
      controller: AuthController(store: store, api: _Api(mode), flow: _Flow()),
      homeBuilder: (token, onSignOut) => Scaffold(body: Center(child: TextButton(key: const Key('engine-home'), onPressed: onSignOut, child: Text('engine for $token')))),
    );

void main() {
  testWidgets('signed out shows the sign-in button; signing in opens the engine; signing out returns', (tester) async {
    final store = MemorySessionStore();
    await tester.pumpWidget(_app(store, BusinessMode.engine));
    await tester.pumpAndSettle();
    expect(find.byKey(const Key('sign-in')), findsOneWidget);
    await tester.tap(find.byKey(const Key('sign-in')));
    await tester.pumpAndSettle();
    expect(find.text('engine for tok'), findsOneWidget);
    await tester.tap(find.byKey(const Key('engine-home')));
    await tester.pumpAndSettle();
    expect(find.byKey(const Key('sign-in')), findsOneWidget);
    expect(store.token, isNull);
  });

  testWidgets('a business on the earlier app is told so and never sees the engine', (tester) async {
    await tester.pumpWidget(_app(MemorySessionStore('tok'), BusinessMode.legacy));
    await tester.pumpAndSettle();
    expect(find.text('Not on this app yet'), findsOneWidget);
    expect(find.byKey(const Key('engine-home')), findsNothing);
  });

  testWidgets('an unreadable answer offers to try again and never opens the engine', (tester) async {
    await tester.pumpWidget(_app(MemorySessionStore('tok'), BusinessMode.unknown));
    await tester.pumpAndSettle();
    expect(find.byKey(const Key('retry')), findsOneWidget);
    expect(find.byKey(const Key('engine-home')), findsNothing);
  });
}
