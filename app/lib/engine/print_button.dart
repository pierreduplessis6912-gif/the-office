// ONE BUTTON TO A PDF, for any record or report. It asks the engine for a ten-minute link to the printed page (GET /engine/export/link) and hands that link to the phone's own viewer, exactly as the older documents are opened; the page
// itself is drawn by the engine from the same read the screen uses, so what is printed is what is shown and what this member may see. The app draws nothing and works out nothing.
import 'package:flutter/material.dart';
import 'package:flutter/services.dart' show Clipboard, ClipboardData;
import 'package:url_launcher/url_launcher.dart';

import 'engine_api.dart';
import 'shared_links_page.dart';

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

// ---- SENDING A DOCUMENT TO THE PERSON IT IS FOR. The engine makes a link that opens ONE document, for sixty days, with no sign-in and nothing about the staff member who made it (GET /engine/export/share).
// This only asks for it and hands it on: to WhatsApp (the usual way a South African customer is reached) or to the clipboard. The words of the message are the business's, made here from the engine's own title and business name.

/// What the engine made: the link, what it is called and who it is from.
class ShareLink {
  final String url, title, businessName;
  final int days;
  const ShareLink({required this.url, required this.title, required this.businessName, required this.days});

  /// The message that goes with the link.
  String get message => 'Hi, here is your $title${businessName.isEmpty ? '' : ' from $businessName'}: $url';
}

/// Parses the engine's answer; [problem] carries the engine's own words when it will not make one.
({ShareLink? link, String? problem}) parseShare(int status, Object? body) {
  if (body is Map && status == 200 && body['status'] == 'ok' && body['result'] is Map) {
    final r = body['result'] as Map;
    final url = r['url'];
    if (url is String && url.isNotEmpty) {
      final secs = r['expiresInSeconds'];
      return (link: ShareLink(url: url, title: r['title'] is String ? r['title'] as String : 'document', businessName: r['businessName'] is String ? r['businessName'] as String : '', days: secs is int ? (secs / 86400).round() : 60), problem: null);
    }
  }
  return (link: null, problem: body is Map && body['message'] is String ? body['message'] as String : 'That could not be shared. Try again.');
}

typedef Copier = Future<void> Function(String text);
Future<void> _copyToClipboard(String text) => Clipboard.setData(ClipboardData(text: text));

/// The WhatsApp address that opens the chooser with the message ready.
Uri whatsAppUri(String message) => Uri.parse('https://wa.me/?text=${Uri.encodeQueryComponent(message)}');

Future<void> openShareSheet(BuildContext context, EngineApi api, String record, {LinkOpener? opener, Copier? copier, int? documentId}) async {
  final messenger = ScaffoldMessenger.of(context);
  ({ShareLink? link, String? problem}) made;
  try {
    final r = await api.read('/engine/export/share?record=${Uri.encodeQueryComponent(record)}');
    made = parseShare(r.status, r.body);
  } catch (_) {
    made = (link: null, problem: 'That could not be shared. Try again.');
  }
  final link = made.link;
  if (link == null) {
    messenger.showSnackBar(SnackBar(content: Text(made.problem ?? 'That could not be shared.')));
    return;
  }
  if (!context.mounted) return;
  await showModalBottomSheet<void>(
    context: context,
    builder: (ctx) => SafeArea(
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text('Send ${link.title}', key: const Key('share-title'), style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w600)),
          const SizedBox(height: 4),
          Text('Anyone with this link can open this one document for ${link.days} days. It does not need a sign-in.', key: const Key('share-note'), style: const TextStyle(color: Color(0xFF8A8A90))),
          const SizedBox(height: 12),
          ListTile(
            key: const Key('share-whatsapp'),
            leading: const Icon(Icons.chat_outlined),
            title: const Text('Send on WhatsApp'),
            onTap: () async {
              Navigator.of(ctx).pop();
              var opened = false;
              try {
                opened = await (opener ?? _openOutside)(whatsAppUri(link.message));
              } catch (_) {}
              if (!opened) messenger.showSnackBar(const SnackBar(content: Text('WhatsApp could not be opened. Copy the link instead.')));
            },
          ),
          ListTile(
            key: const Key('share-copy'),
            leading: const Icon(Icons.link),
            title: const Text('Copy the link'),
            onTap: () async {
              Navigator.of(ctx).pop();
              await (copier ?? _copyToClipboard)(link.message);
              messenger.showSnackBar(const SnackBar(content: Text('Link copied. Paste it into a message.')));
            },
          ),
          if (documentId != null)
            ListTile(
              key: const Key('share-links'),
              leading: const Icon(Icons.visibility_outlined),
              title: const Text('See who opened it, or stop a link'),
              onTap: () {
                Navigator.of(ctx).pop();
                Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => SharedLinksPage(api: api, documentId: documentId)));
              },
            ),
        ]),
      ),
    ),
  );
}

class ShareButton extends StatelessWidget {
  final EngineApi api;
  final String record;
  final LinkOpener? opener;
  final Copier? copier;
  /// The document's own number, so the sheet can open the list of links sent for it.
  final int? documentId;
  const ShareButton({super.key, required this.api, required this.record, this.opener, this.copier, this.documentId});

  @override
  Widget build(BuildContext context) => IconButton(tooltip: 'Send to the customer', icon: const Icon(Icons.send_outlined), onPressed: () => openShareSheet(context, api, record, opener: opener, copier: copier, documentId: documentId));
}
