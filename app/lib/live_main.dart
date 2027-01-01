// Entry point of the live engine app (the one that signs in to a real business). Build it with: flutter build apk -t lib/live_main.dart
// The earlier app is lib/main.dart and is not touched by this one.
import 'package:flutter/material.dart';

import 'core/page_scope.dart';
import 'core/ui/trouble.dart';
import 'features/auth/live_app.dart';
import 'features/faults/fault_catcher.dart';
import 'features/orb/orb_overlay.dart';
import 'live_home.dart';

void main() {
  WidgetsFlutterBinding.ensureInitialized();
  final pages = PageScopeRegistry();
  watchForTrouble(page: () => pages.current?.kind);
  final home = LiveHome(pages);
  runApp(LiveApp(homeBuilder: home.build, observers: <NavigatorObserver>[OrbRoutes(pages)], pageWrapper: (context, child) => FaultCatcher(pages: pages, api: () => home.faults, child: OrbOverlay(pages: pages, child: child ?? const SizedBox.shrink()))));
}
