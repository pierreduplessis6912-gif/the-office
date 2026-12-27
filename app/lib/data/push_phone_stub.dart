// The web has no closed app to wake (push_phone_platform.dart picks this one there).
import 'push_news.dart';

PushPhone createPushPhone() => const NoPushPhone();
