// Picks the real phone alerts where there is a phone (dart:io), a quiet no-op elsewhere.
export 'phone_alerts_stub.dart' if (dart.library.io) 'phone_alerts_android.dart';
