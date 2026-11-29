// ONE BUTTON TO A PDF, for any record or report. It asks the engine for a ten-minute link to the printed page (GET /engine/export/link) and hands that link to the phone's own viewer, exactly as the older documents are opened; the page
// itself is drawn by the engine from the same read the screen uses, so what is printed is what is shown and what this member may see. The app draws nothing and works out nothing.
import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';

import 'engine_api.dart';

typedef LinkOpener = Future<bool> Function(Uri url);
Future<bool> _openOutside(Uri url) => launchUrl(url, mode: LaunchMode.externalApplication, webOnlyWindowName: '_blank');

/// What to print: a record ('document/12') or a report ('aged_receivables', with the report's own parameters).
String printAsk({String? record, String? report, Map<String, String> params = const {}}) =>
    record != null ? 'record=${Uri.encodeQueryComponent(record)}' : 'report=${Uri.encodeQueryComponent(report ?? '')}${params.entries.map((e) => '&${Uri.encodeQueryComponent(e.key)}=${Uri.encodeQueryComponent(e.value)}').join()}';

Future<void> openPrinted(BuildContext context, EngineApi api, String ask, {LinkOpener? opener}) async {
  final messenger = ScaffoldMessenger.of(context);
  String? url;
  String problem = 'That could not be printed. Try again.';
  try {
    final r = await api.read('/engine/export/link?format=pdf&$ask');
    final body = r.body;
    if (r.status == 200 && body is Map && body['status'] == 'ok' && body['result'] is Map && (body['result'] as Map)['url'] is String) {
      url = (body['result'] as Map)['url'] as String;
    } else if (body is Map && body['message'] is String) {
      problem = body['message'] as String;
    }
  } catch (_) {}
  if (url == null) {
    messenger.showSnackBar(SnackBar(content: Text(problem)));
    return;
  }
  var opened = false;
  try {
    opened = await (opener ?? _openOutside)(Uri.parse(url));
  } catch (_) {}
  if (!opened) messenger.showSnackBar(const SnackBar(content: Text('The page could not be opened on this device.')));
}

class PrintButton extends StatelessWidget {
  final EngineApi api;
  final String ask;
  final LinkOpener? opener;
  const PrintButton({super.key, required this.api, required this.ask, this.opener});

  @override
  Widget build(BuildContext context) => IconButton(tooltip: 'Open as PDF', icon: const Icon(Icons.picture_as_pdf_outlined), onPressed: () => openPrinted(context, api, ask, opener: opener));
}
