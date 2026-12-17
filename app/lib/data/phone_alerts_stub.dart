// The web and tests have no phone alarm clock (phone_alerts_platform.dart picks this one there).
import 'phone_alerts.dart';

PhoneAlerts createPhoneAlerts() => const NoPhoneAlerts();
