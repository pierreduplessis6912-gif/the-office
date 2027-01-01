// Android 14 and later tells an app that a picture was taken of it (not the picture itself). The other half is written into the phone's own part of the app when it is built (patch_android_manifest.py, MainActivity). On a phone that cannot tell, nothing ever comes, and a report is made from Settings.
import 'package:flutter/services.dart';

class ScreenTaken {
  const ScreenTaken();
  static const MethodChannel channel = MethodChannel('za.co.websitehub.the_office/screen');
  void listen(void Function() taken) => channel.setMethodCallHandler((c) async {
        if (c.method == 'taken') taken();
      });
  void stop() => channel.setMethodCallHandler(null);
}
