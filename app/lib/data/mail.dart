// A mail ready in the person's own mail app (docs/decisions/sending.md): to whom, what it is about, the words, and the paper itself as a PDF. The person presses send there, from their own address, and the answer comes to their own mailbox. The Office sends nothing and reads nothing.
import 'dart:async';
import 'dart:io';
import 'dart:typed_data';

import 'package:flutter_email_sender/flutter_email_sender.dart';
import 'package:http/http.dart' as http;
import 'package:share_plus/share_plus.dart';
import 'package:url_launcher/url_launcher.dart';

/// [bare]: the mail app is open, but the PDF could not go with it. [none]: no mail app opened.
enum Mailed { open, bare, none }

/// [attached] is what the mail says when the PDF did go with it, in place of [words].
typedef Mailer = Future<Mailed> Function({String? to, required String subject, required String words, Uint8List? pdf, String? name, String? attached});
typedef PdfReader = Future<Uint8List?> Function(Uri url);

/// A mail address as far as it can be told from looking at it; null when it is none.
String? mailAddress(String? v) {
  final t = (v ?? '').trim();
  return RegExp(r'^[^\s@,;<>?&]+@[^\s@,;<>?&]+\.[^\s@,;<>?&]+$').hasMatch(t) ? t : null;
}

/// The address that opens a mail app; spaces as %20, because some mail apps show a plus as a plus.
Uri mailUri({String? to, String subject = '', String words = ''}) {
  final q = <String>[if (subject.isNotEmpty) 'subject=${Uri.encodeComponent(subject)}', if (words.isNotEmpty) 'body=${Uri.encodeComponent(words)}'].join('&');
  return Uri.parse('mailto:${Uri.encodeComponent(to ?? '').replaceAll('%40', '@')}${q.isEmpty ? '' : '?$q'}');
}

/// A name a mail app and a computer both take.
String pdfName(String? v) {
  final t = (v ?? '').replaceAll(RegExp(r'\.pdf$', caseSensitive: false), '').replaceAll(RegExp(r'[^\p{L}\p{N} _-]+', unicode: true), ' ').replaceAll(RegExp(r'\s+'), ' ').trim();
  return '${t.isEmpty ? 'Document' : t}.pdf';
}

/// The paper behind a link, when it is a PDF.
Future<Uint8List?> readPdf(Uri url) async {
  try {
    final r = await http.get(url).timeout(const Duration(seconds: 25)), b = r.bodyBytes;
    return r.statusCode == 200 && b.length > 4 && b[0] == 0x25 && b[1] == 0x50 && b[2] == 0x44 && b[3] == 0x46 ? b : null;
  } catch (_) {
    return null;
  }
}

Future<Mailed> openMail({String? to, required String subject, required String words, Uint8List? pdf, String? name, String? attached}) async {
  if (pdf != null) {
    try {
      final file = File('${(await Directory.systemTemp.createTemp('mail')).path}/${pdfName(name)}');
      await file.writeAsBytes(pdf, flush: true);
      // it may only answer once the person is back from the mail app, so a moment without a fault means that it is open
      final sent = FlutterEmailSender.send(Email(subject: subject, body: attached ?? words, recipients: <String>[if (to != null) to], attachmentPaths: <String>[file.path])).then((_) => true, onError: (Object _) => false);
      if (await Future.any(<Future<bool>>[sent, Future<bool>.delayed(const Duration(seconds: 2), () => true)])) return Mailed.open;
    } catch (_) {}
  }
  try {
    if (await launchUrl(mailUri(to: to, subject: subject, words: words), mode: LaunchMode.externalApplication)) return pdf == null ? Mailed.open : Mailed.bare;
  } catch (_) {}
  return Mailed.none;
}

/// A PDF handed to the phone's own share screen, for a chat: the person picks the app and who it is for. False when there is no such screen.
typedef PdfSharer = Future<bool> Function(Uint8List pdf, String words, String name);
Future<bool> sharePdf(Uint8List pdf, String words, String name) async {
  try {
    await SharePlus.instance.share(ShareParams(files: <XFile>[XFile.fromData(pdf, mimeType: 'application/pdf', name: pdfName(name))], fileNameOverrides: <String>[pdfName(name)], text: words));
    return true;
  } catch (_) {
    return false;
  }
}
