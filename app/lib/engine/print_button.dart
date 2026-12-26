// ONE BUTTON TO A PDF, for any record or report. It asks the engine for a ten-minute link to the printed page (GET /engine/export/link) and hands that link to the phone's own viewer, exactly as the older documents are opened; the page
// itself is drawn by the engine from the same read the screen uses, so what is printed is what is shown and what this member may see. The app draws nothing and works out nothing.
import 'package:flutter/material.dart';
import 'package:flutter/services.dart' show Clipboard, ClipboardData;
import 'package:url_launcher/url_launcher.dart';

import '../core/orb_answer.dart' show OrbLetter;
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

  /// Who it is for, their number when one is saved, and the engine's own words to go with it.
  final String? to, phone, words;
  const ShareLink({required this.url, required this.title, required this.businessName, required this.days, this.to, this.phone, this.words});

  /// Where WhatsApp will open: the customer's own chat, or its list of chats.
  String get opensAt => phone != null ? 'To ${to ?? 'the customer'}, $phone' : 'No number is saved for ${to ?? 'this customer'}, so WhatsApp will ask who to send it to. Add one under Change details on their page.';

  /// The message that goes with the link.
  String get message => words != null ? '$words\n\n$url' : 'Hi, here is your $title${businessName.isEmpty ? '' : ' from $businessName'}: $url';
}

/// Parses the engine's answer; [problem] carries the engine's own words when it will not make one.
({ShareLink? link, String? problem}) parseShare(int status, Object? body) {
  String? text(Object? v) => v is String && v.trim().isNotEmpty ? v.trim() : null;
  if (body is Map && status == 200 && body['status'] == 'ok' && body['result'] is Map) {
    final r = body['result'] as Map;
    final url = r['url'];
    if (url is String && url.isNotEmpty) {
      final secs = r['expiresInSeconds'];
      return (link: ShareLink(url: url, title: r['title'] is String ? r['title'] as String : 'document', businessName: r['businessName'] is String ? r['businessName'] as String : '', days: secs is int ? (secs / 86400).round() : 60, to: text(r['to']), phone: text(r['phone']), words: text(r['message'])), problem: null);
    }
  }
  return (link: null, problem: body is Map && body['message'] is String ? body['message'] as String : 'That could not be shared. Try again.');
}

typedef Copier = Future<void> Function(String text);
Future<void> _copyToClipboard(String text) => Clipboard.setData(ClipboardData(text: text));

/// The WhatsApp address that opens the chooser with the message ready.
Uri whatsAppUri(String message) => Uri.parse('https://wa.me/?text=${Uri.encodeQueryComponent(message)}');

/// The same, straight to one number when it is known: +27 83 123 4567 or 083 123 4567 (a local number is a South African one until businesses have a country, claude/COUNTRY_SETTINGS.md).
Uri whatsAppTo(String? phone, String message) {
  final digits = (phone ?? '').replaceAll(RegExp(r'[^0-9]'), '');
  final to = digits.startsWith('00') ? digits.substring(2) : (digits.length == 10 && digits.startsWith('0') ? '27${digits.substring(1)}' : digits);
  return to.length < 11 ? whatsAppUri(message) : Uri.parse('https://wa.me/$to?text=${Uri.encodeQueryComponent(message)}');
}

/// Hands on a message the person has read and may have changed, with a link to its paper when there is one. WhatsApp opens with it ready and the person presses send there.
Future<String> sendLetter(EngineApi api, OrbLetter letter, String message, {required bool copy, LinkOpener? opener, Copier? copier}) async {
  var words = message, missing = '';
  if (letter.record != null) {
    ShareLink? link;
    try {
      final r = await api.read('/engine/export/share?record=${Uri.encodeQueryComponent(letter.record!)}');
      link = parseShare(r.status, r.body).link;
    } catch (_) {}
    if (link == null) {
      missing = ' The link to the invoice could not be made, so it goes without one.';
    } else {
      words = '$message\n\nYou can see it here: ${link.url}';
    }
  }
  if (copy) {
    await (copier ?? _copyToClipboard)(words);
    return 'Copied. Paste it into a message.$missing';
  }
  var opened = false;
  try {
    opened = await (opener ?? _openOutside)(whatsAppTo(letter.phone, words));
  } catch (_) {}
  return opened ? 'WhatsApp is open with your message. Press send there.$missing' : 'WhatsApp could not be opened. Copy it instead.';
}

/// Answers what became of it when it was handed on, to WhatsApp or to the clipboard; null when it went nowhere. A page that says this itself passes [quiet], so that no bar covers its buttons.
Future<String?> openShareSheet(BuildContext context, EngineApi api, String record, {LinkOpener? opener, Copier? copier, int? documentId, bool quiet = false}) async {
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
    return null;
  }
  if (!context.mounted) return null;
  Future<String?>? handed;
  await showModalBottomSheet<void>(
    context: context,
    isScrollControlled: true,
    builder: (ctx) => SafeArea(
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text('Send ${link.title}', key: const Key('share-title'), style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w600)),
          const SizedBox(height: 4),
          Text('Anyone with this link can open this one document for ${link.days} days. It does not need a sign-in.', key: const Key('share-note'), style: const TextStyle(color: Color(0xFF6B625B))),
          const SizedBox(height: 12),
          ListTile(
            key: const Key('share-whatsapp'),
            leading: const Icon(Icons.chat_outlined),
            title: const Text('Send on WhatsApp'),
            subtitle: Text(link.opensAt, key: const Key('share-to')),
            onTap: () {
              handed = () async {
                var opened = false;
                try {
                  opened = await (opener ?? _openOutside)(whatsAppTo(link.phone, link.message));
                } catch (_) {}
                if (!opened) messenger.showSnackBar(const SnackBar(content: Text('WhatsApp could not be opened. Copy the link instead.')));
                return opened ? 'WhatsApp is open with it. Press send there.' : null;
              }();
              Navigator.of(ctx).pop();
            },
          ),
          ListTile(
            key: const Key('share-copy'),
            leading: const Icon(Icons.link),
            title: const Text('Copy the link'),
            onTap: () {
              handed = () async {
                await (copier ?? _copyToClipboard)(link.message);
                const said = 'Link copied. Paste it into a message.';
                if (!quiet) messenger.showSnackBar(const SnackBar(content: Text(said)));
                return said;
              }();
              Navigator.of(ctx).pop();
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
  return handed == null ? null : await handed!;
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
