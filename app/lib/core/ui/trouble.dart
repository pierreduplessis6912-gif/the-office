// What stands where a part of the screen broke, instead of the framework's grey or red box, and the watch that reports it (docs/decisions/reliability.md, section 3). It leans on nothing around it: whatever broke may have taken that along.
import 'dart:ui' show PlatformDispatcher;

import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';

import '../../data/problem_report.dart';
import '../office_theme.dart';

class TroubleView extends StatelessWidget {
  const TroubleView({super.key});
  static const String words = 'Something went wrong with this part. Go back and open it again.';

  @override
  Widget build(BuildContext context) => const Directionality(
        textDirection: TextDirection.ltr,
        child: ColoredBox(
          color: OfficeColors.paper,
          child: Padding(
            padding: EdgeInsets.all(16),
            child: Text(words, key: Key('trouble'), overflow: TextOverflow.fade, style: TextStyle(inherit: false, fontFamily: 'DM Sans', fontSize: 15, height: 1.4, color: OfficeColors.quiet, decoration: TextDecoration.none)),
          ),
        ),
      );
}

/// Whatever breaks from here on is reported, and shown calmly. [page]: the kind of page the person is on.
void watchForTrouble({ProblemReports? reports, String? Function()? page}) {
  final to = reports ?? ProblemReports.instance;
  FlutterError.onError = (d) {
    FlutterError.presentError(d);
    if (!d.silent) to.saw(d.exception, d.stack, page: page?.call());
  };
  PlatformDispatcher.instance.onError = (error, stack) {
    debugPrint('$error\n$stack');
    to.saw(error, stack, page: page?.call());
    return true;
  };
  ErrorWidget.builder = (_) => const TroubleView();
}
