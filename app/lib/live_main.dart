// Entry point of the live engine app (the one that signs in to a real business). Build it with: flutter build apk -t lib/live_main.dart
// The earlier app is lib/main.dart and is not touched by this one.
import 'package:flutter/material.dart';

import 'features/auth/live_app.dart';
import 'features/orb/orb_overlay.dart';

void main() {
  WidgetsFlutterBinding.ensureInitialized();
  runApp(LiveApp(pageWrapper: (context, child) => OrbOverlay(child: child ?? const SizedBox.shrink())));
}
