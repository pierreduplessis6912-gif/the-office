// The Android part of push_news.dart: Google's message service (Firebase Cloud Messaging) wakes the phone, and Android itself shows the notification while the app is closed. Started with the keys the engine gives, so
// neither the repository nor the build holds any. Proven by the Android build check (it compiles and packages); that a real phone gets the news is proven on a phone, with the test in Settings.
import 'dart:io' show Platform;

import 'package:firebase_core/firebase_core.dart';
import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:flutter_local_notifications/flutter_local_notifications.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';

import 'push_news.dart';

PushPhone createPushPhone() => Platform.isAndroid ? AndroidPushPhone() : const NoPushPhone();

class AndroidPushPhone implements PushPhone {
  static const FlutterSecureStorage _storage = FlutterSecureStorage();
  final FlutterLocalNotificationsPlugin _notes = FlutterLocalNotificationsPlugin();

  AndroidFlutterLocalNotificationsPlugin? get _android => _notes.resolvePlatformSpecificImplementation<AndroidFlutterLocalNotificationsPlugin>();
  static News? _news(RemoteMessage m) => News.of(m.notification?.title, m.data);

  @override
  bool get supported => true;

  @override
  Future<bool> begin(PushKeys keys) async {
    if (Firebase.apps.isEmpty) {
      await Firebase.initializeApp(options: FirebaseOptions(apiKey: keys.apiKey, appId: keys.appId, messagingSenderId: keys.senderId, projectId: keys.projectId));
    }
    // the name the engine sends to (worker/src/push.ts): urgent, with its own line in the phone's settings
    await _android?.createNotificationChannel(const AndroidNotificationChannel('customers', 'Customers', description: 'When a customer says yes to a quote', importance: Importance.high));
    return true;
  }

  @override
  Future<String?> address() => FirebaseMessaging.instance.getToken();
  @override
  Stream<String> get newAddress => FirebaseMessaging.instance.onTokenRefresh;
  @override
  Future<bool> allowed() async => await _android?.areNotificationsEnabled() ?? false;
  @override
  Future<bool> ask() async => await _android?.requestNotificationsPermission() ?? false;
  @override
  Stream<News> get arrived => FirebaseMessaging.onMessage.map(_news).where((n) => n != null).cast<News>();
  @override
  Stream<News> get opened => FirebaseMessaging.onMessageOpenedApp.map(_news).where((n) => n != null).cast<News>();
  @override
  Future<News?> openedWith() async {
    final m = await FirebaseMessaging.instance.getInitialMessage();
    return m == null ? null : _news(m);
  }

  @override
  Future<String?> note(String key) => _storage.read(key: key);
  @override
  Future<void> keep(String key, String? value) => value == null ? _storage.delete(key: key) : _storage.write(key: key, value: value);
}
