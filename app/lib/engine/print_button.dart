// ONE BUTTON TO A PDF, for any record or report. It asks the engine for a ten-minute link to the printed page (GET /engine/export/link) and hands that link to the phone's own viewer, exactly as the older documents are opened; the page
// itself is drawn by the engine from the same read the screen uses, so what is printed is what is shown and what this member may see. The app draws nothing and works out nothing.
import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart' show Clipboard, ClipboardData;
import 'package:url_launcher/url_launcher.dart';

import '../core/office_theme.dart';
import '../core/orb_answer.dart' show OrbLetter, SendBy;
import '../data/mail.dart';
import '../data/push_news.dart' show PushNews;
import 'engine_api.dart';
import 'shared_links_page.dart';

typedef LinkOpener = Future<bool> Function(Uri url);
Future<bool> _openOutside(Uri url) => launchUrl(url, mode: LaunchMode.externalApplication, webOnlyWindowName: '_blank');

/// What to print: a record ('document/12') or a report ('aged_receivables', with the report's own parameters).
String printAsk({String? record, String? report, Map<String, String> params = const {}}) =>
    record != null ? 'record=${Uri.encodeQueryComponent(record)}' : 'report=${Uri.encodeQueryComponent(report ?? '')}${params.entries.map((e) => '&${Uri.encodeQueryComponent(e.key)}=${Uri.encodeQueryComponent(e.value)}').join()}';

/// The ten-minute address of a printed page, or why there is none.
Future<({String? url, String problem})> _askPrint(EngineApi api, String ask) async {
  var problem = 'That could not be printed. Try again.';
  try {
    final r = await api.read('/engine/export/link?format=pdf&$ask'), body = r.body;
    if (r.status == 200 && body is Map && body['status'] == 'ok' && body['result'] is Map && (body['result'] as Map)['url'] is String) return (url: (body['result'] as Map)['url'] as String, problem: '');
    if (body is Map && body['message'] is String) problem = body['message'] as String;
  } catch (_) {}
  return (url: null, problem: problem);
}

Future<void> openPrinted(BuildContext context, EngineApi api, String ask, {LinkOpener? opener}) async {
  final messenger = ScaffoldMessenger.of(context), made = await _askPrint(api, ask), url = made.url;
  if (url == null) {
    messenger.showSnackBar(SnackBar(content: Text(made.problem)));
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
// This only asks for it and hands it on: to WhatsApp (the usual way a South African customer is reached), to the person's own mail app with the paper as a PDF (docs/decisions/sending.md), or to the clipboard. The words of the message are the business's, made here from the engine's own title and business name.

/// What the engine made: the link, what it is called and who it is from.
class ShareLink {
  final String url, title, businessName;
  final int days;

  /// Who it is for, their number when one is saved, and the engine's own words to go with it.
  final String? to, phone, words, email, fileName, about;

  /// What to check first: other bank details than this customer saw before.
  final String? warning;
  const ShareLink({required this.url, required this.title, required this.businessName, required this.days, this.to, this.phone, this.words, this.email, this.fileName, this.warning, this.about});

  /// Where WhatsApp will open: the customer's own chat, or its list of chats.
  String get opensAt => phone != null ? 'To ${to ?? 'the customer'}, $phone' : 'No number is saved for ${to ?? 'this customer'}, so WhatsApp will ask who to send it to. Add one under Change details on their page.';

  /// The same for a mail.
  String get mailsTo => email != null ? 'To ${to ?? 'the customer'}, $email, with the PDF' : 'No email address is saved for ${to ?? 'this customer'}, so you fill it in. Add one under Change details on their page.';
  String get subject => about ?? '$title${businessName.isEmpty ? '' : ' from $businessName'}';

  /// The message that goes with the link.
  String get message => words != null ? '$words\n\n$url' : 'Hi, here is your $title${businessName.isEmpty ? '' : ' from $businessName'}: $url';
}

/// Parses the engine's answer; [problem] carries the engine's own words when it will not make one.
({ShareLink? link, String? problem}) parseShare(int status, Object? body, {bool look = false}) {
  String? text(Object? v) => v is String && v.trim().isNotEmpty ? v.trim() : null;
  if (body is Map && status == 200 && body['status'] == 'ok' && body['result'] is Map) {
    final r = body['result'] as Map;
    final url = r['url'] is String ? r['url'] as String : '';
    if (url.isNotEmpty || (look && r['title'] is String)) {
      final secs = r['expiresInSeconds'];
      return (link: ShareLink(url: url, title: r['title'] is String ? r['title'] as String : 'document', businessName: r['businessName'] is String ? r['businessName'] as String : '', days: secs is int ? (secs / 86400).round() : 60, to: text(r['to']), warning: text(r['warning']), phone: text(r['phone']), email: mailAddress(text(r['email'])), fileName: text(r['fileName']), words: text(r['message']), about: text(r['subject'])), problem: null);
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

/// A mail of a paper that has a link: the words, the link, and the PDF when it could be read. The PDF is fetched as the member's own print, never through the customer's link: that would look as if the customer had opened it.
Future<Mailed> _mail(EngineApi api, String record, String? to, String subject, String words, ShareLink? link, {required Mailer mailer, required PdfReader reader, String from = ''}) async {
  final made = await _askPrint(api, printAsk(record: record)), pdf = made.url == null ? null : await reader(Uri.parse(made.url!)), end = from.isEmpty ? '' : '\n\n$from';
  final went = await mailer(to: to, subject: subject, words: '$words$end', attached: '$words\n\nThe PDF is attached.$end', pdf: pdf, name: link?.fileName ?? link?.title ?? subject);
  return went == Mailed.open && pdf == null ? Mailed.bare : went;
}

const String _mailOpen = 'Your mail is open with it. Press send there.', _mailBare = 'Your mail is open with the link. The PDF itself could not go with it.', _mailNone = 'No mail app could be opened. Copy it instead.';

/// Hands on a message the person has read and may have changed, with its paper when there is one: as a link, and in a mail as the PDF too. WhatsApp or the mail app opens with it ready and the person presses send there.
Future<String> sendLetter(EngineApi api, OrbLetter letter, String message, SendBy by, {LinkOpener? opener, Copier? copier, Mailer mailer = openMail, PdfReader reader = readPdf, PdfSharer sharer = sharePdf}) async {
  if (letter.print != null && by != SendBy.copy) return _sendPrinted(api, letter, message, by, mailer, reader, sharer);
  var words = message, missing = '';
  ShareLink? link;
  if (letter.record != null) {
    link = (await _askShare(api, letter.record!)).link;
    if (link == null) {
      missing = ' The link to the invoice could not be made, so it goes without one.';
    } else {
      words = '$message\n\nYou can see it here: ${link.url}';
    }
  }
  if (by == SendBy.copy) {
    await (copier ?? _copyToClipboard)(words);
    return 'Copied. Paste it into a message.$missing';
  }
  if (by == SendBy.email) {
    final to = mailAddress(letter.email), subject = letter.subject ?? link?.subject ?? '';
    return switch (link == null ? await mailer(to: to, subject: subject, words: words) : await _mail(api, letter.record!, to, subject, words, link, mailer: mailer, reader: reader)) { Mailed.open => '$_mailOpen$missing', Mailed.bare => _mailBare, Mailed.none => _mailNone };
  }
  var opened = false;
  try {
    opened = await (opener ?? _openOutside)(whatsAppTo(letter.phone, words));
  } catch (_) {}
  return opened ? 'WhatsApp is open with your message. Press send there.$missing' : 'WhatsApp could not be opened. Copy it instead.';
}

/// A page that has no link of its own (a statement) goes along as the PDF itself: in a mail to them, or through the phone's share screen for a chat.
Future<String> _sendPrinted(EngineApi api, OrbLetter letter, String message, SendBy by, Mailer mailer, PdfReader reader, PdfSharer sharer) async {
  final made = await _askPrint(api, letter.print!), pdf = made.url == null ? null : await reader(Uri.parse(made.url!)), name = letter.subject ?? 'Statement';
  if (pdf == null) return '${made.url == null ? made.problem : 'The PDF could not be fetched. Check your signal and try again.'} Nothing was sent.';
  if (by == SendBy.whatsapp) return await sharer(pdf, message, name) ? 'Choose WhatsApp, and then who it is for.' : 'It could not be shared from here. Email it instead.';
  return switch (await mailer(to: mailAddress(letter.email), subject: name, words: message, pdf: pdf, name: name)) { Mailed.open => _mailOpen, Mailed.bare => 'Your mail is open, but the statement could not go with it. Open it as a PDF and share it from there.', Mailed.none => _mailNone };
}

/// Answers what became of it when it was handed on, to WhatsApp, to a mail or to the clipboard; null when it went nowhere. A page that says this itself passes [quiet], so that no bar covers its buttons. Looking makes no link: it is made when it is sent or copied.
Future<String?> openShareSheet(BuildContext context, EngineApi api, String record, {LinkOpener? opener, Copier? copier, Mailer mailer = openMail, PdfReader reader = readPdf, int? documentId, bool quiet = false}) async {
  final messenger = ScaffoldMessenger.of(context);
  final seen = await _askShare(api, record, look: true), about = seen.link;
  if (about == null) {
    messenger.showSnackBar(SnackBar(content: Text(seen.problem ?? 'That could not be shared.')));
    return null;
  }
  if (!context.mounted) return null;
  final out = await showModalBottomSheet<({bool links, String? said})>(context: context, isScrollControlled: true, builder: (_) => _SendSheet(api: api, record: record, about: about, opener: opener ?? _openOutside, copier: copier ?? _copyToClipboard, mailer: mailer, reader: reader, links: documentId != null));
  if (out == null) return null;
  if (out.links && context.mounted) await Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => SharedLinksPage(api: api, documentId: documentId)));
  if (out.said != null && about.title.toLowerCase().startsWith('quot')) unawaited(PushNews.current?.sentAQuote(left: out.said != _copied));   // the moment to ask whether to be told of the answer
  if (out.said == _copied && !quiet) messenger.showSnackBar(const SnackBar(content: Text(_copied)));
  return out.said;
}

const String _copied = 'Link copied. Paste it into a message.';

Future<({ShareLink? link, String? problem})> _askShare(EngineApi api, String record, {bool look = false}) async {
  try {
    final r = await api.read('/engine/export/share?record=${Uri.encodeQueryComponent(record)}${look ? '&look=1' : ''}');
    return parseShare(r.status, r.body, look: look);
  } catch (_) {
    return (link: null, problem: 'That could not be shared. Try again.');
  }
}

class _SendSheet extends StatefulWidget {
  const _SendSheet({required this.api, required this.record, required this.about, required this.opener, required this.copier, required this.mailer, required this.reader, required this.links});
  final EngineApi api;
  final String record;
  final ShareLink about;
  final LinkOpener opener;
  final Copier copier;
  final Mailer mailer;
  final PdfReader reader;
  final bool links;

  @override
  State<_SendSheet> createState() => _SendSheetState();
}

class _SendSheetState extends State<_SendSheet> {
  bool _busy = false;
  String? _problem;

  /// The link once it is made: trying again after WhatsApp would not open sends the same one.
  late ShareLink? _link = widget.about.url.isEmpty ? null : widget.about;   // an engine from before the look makes it straight away

  Future<void> _hand(SendBy by) async {
    if (_busy) return;
    setState(() {
      _busy = true;
      _problem = null;
    });
    var problem = '';
    if (_link == null) {
      final made = await _askShare(widget.api, widget.record);
      _link = made.link;
      problem = made.problem ?? '';
    }
    final link = _link;
    String? said;
    if (link != null && by == SendBy.copy) {
      await widget.copier(link.message);
      said = _copied;
    } else if (link != null && by == SendBy.email) {
      final went = await _mail(widget.api, widget.record, link.email, link.subject, link.message, link, mailer: widget.mailer, reader: widget.reader, from: link.businessName);
      if (went == Mailed.none) {
        problem = 'No mail app could be opened. Copy the link instead.';
      } else {
        said = went == Mailed.open ? _mailOpen : _mailBare;
      }
    } else if (link != null) {
      try {
        if (await widget.opener(whatsAppTo(link.phone, link.message))) said = 'WhatsApp is open with it. Press send there.';
      } catch (_) {}
      if (said == null) problem = 'WhatsApp could not be opened. Copy the link instead.';
    }
    if (!mounted) return;
    if (said != null) return Navigator.of(context).pop((links: false, said: said));
    setState(() {
      _busy = false;
      _problem = problem;
    });
  }

  @override
  Widget build(BuildContext context) {
    final a = widget.about;
    return SafeArea(
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text('Send ${a.title}', key: const Key('share-title'), style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w600)),
          const SizedBox(height: 4),
          Text('Anyone with the link can open this one document for ${a.days} days, or until you stop it. It does not need a sign-in.', key: const Key('share-note'), style: const TextStyle(color: OfficeColors.quiet)),
          if (a.warning != null) Container(key: const Key('share-warning'), margin: const EdgeInsets.only(top: 12), padding: const EdgeInsets.all(12), decoration: BoxDecoration(borderRadius: BorderRadius.circular(12), border: Border.all(color: OfficeColors.care)), child: Text(a.warning!, style: const TextStyle(height: 1.4))),
          const SizedBox(height: 12),
          // the way they can be reached stands first
          for (final by in a.phone == null && a.email != null ? const <SendBy>[SendBy.email, SendBy.whatsapp] : const <SendBy>[SendBy.whatsapp, SendBy.email])
            by == SendBy.email
                ? ListTile(key: const Key('share-email'), enabled: !_busy, leading: const Icon(Icons.mail_outline), title: const Text('Send by email'), subtitle: Text(a.mailsTo, key: const Key('share-mail-to')), onTap: () => _hand(by))
                : ListTile(key: const Key('share-whatsapp'), enabled: !_busy, leading: const Icon(Icons.chat_outlined), title: const Text('Send on WhatsApp'), subtitle: Text(a.opensAt, key: const Key('share-to')), onTap: () => _hand(by)),
          ListTile(key: const Key('share-copy'), enabled: !_busy, leading: const Icon(Icons.link), title: const Text('Copy the link'), onTap: () => _hand(SendBy.copy)),
          if (widget.links) ListTile(key: const Key('share-links'), enabled: !_busy, leading: const Icon(Icons.visibility_outlined), title: const Text('See who opened it, or stop a link'), onTap: () => Navigator.of(context).pop((links: true, said: null))),
          if (_busy || _problem != null) Padding(padding: const EdgeInsets.fromLTRB(16, 4, 16, 8), child: Text(_busy ? 'One moment…' : _problem!, key: const Key('share-problem'), style: TextStyle(color: _busy ? OfficeColors.quiet : OfficeColors.care))),
        ]),
      ),
    );
  }
}

class ShareButton extends StatelessWidget {
  final EngineApi api;
  final String record;
  final LinkOpener? opener;
  final Copier? copier;
  final Mailer mailer;
  final PdfReader reader;
  /// The document's own number, so the sheet can open the list of links sent for it.
  final int? documentId;
  const ShareButton({super.key, required this.api, required this.record, this.opener, this.copier, this.mailer = openMail, this.reader = readPdf, this.documentId});

  @override
  Widget build(BuildContext context) => IconButton(tooltip: 'Send to the customer', icon: const Icon(Icons.send_outlined), onPressed: () => openShareSheet(context, api, record, opener: opener, copier: copier, mailer: mailer, reader: reader, documentId: documentId));
}
