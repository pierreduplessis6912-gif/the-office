// Picks the real phone where there is one (dart:io), a quiet no-op elsewhere.
export 'push_phone_stub.dart' if (dart.library.io) 'push_phone_android.dart';
