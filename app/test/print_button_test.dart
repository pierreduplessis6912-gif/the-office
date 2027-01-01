import 'dart:typed_data';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:the_office/core/orb_answer.dart' show OrbLetter, SendBy;
import 'package:the_office/data/mail.dart';
import 'package:the_office/engine/engine_api.dart';
import 'package:the_office/engine/engine_fixtures.dart';
import 'package:the_office/engine/print_button.dart';

class _Api extends FixtureEngineApi {
  final List<String> asked = <String>[];
  final EngineResponse answer;
  _Api(super.fixtures, this.answer);

  @override
  Future<EngineResponse> read(String path) async {
    asked.add(path);
    return answer;
  }
}

/// Answers for both: the customer's link, and the member's own print.
class _MailApi extends FixtureEngineApi {
  _MailApi(super.fixtures, {this.phone = '083 123 4567'});
  final String? phone;
  final List<String> asked = <String>[];

  @override
  Future<EngineResponse> read(String path) async {
    asked.add(path);
    if (path.startsWith('/engine/export/link')) return const EngineResponse(200, <String, Object?>{'status': 'ok', 'result': <String, Object?>{'url': 'https://x.example/engine/print/abc/pdf?sig=s'}});
    final look = path.contains('look=1');
    return EngineResponse(200, <String, Object?>{'status': 'ok', 'result': <String, Object?>{if (!look) 'url': 'https://x.example/d/invoice-6-abc', 'title': 'Invoice #6', 'businessName': 'Sample Floors', 'to': 'Nkosi', 'phone': phone, 'email': 'n@k.co.za', 'fileName': 'Invoice-6.pdf', if (!look) 'message': 'Hi Nkosi', 'expiresInSeconds': 5184000}});
  }
}

Widget _host(Widget child) => MaterialApp(home: Scaffold(body: Center(child: child)));

void main() {
  final fixtures = engineResponsesFrom(engineFixtureJson);

  test('what to print is asked for in one way: a record, or a report with its own parameters', () {
    expect(printAsk(record: 'document/12'), 'record=document%2F12');
    expect(printAsk(report: 'aged_receivables'), 'report=aged_receivables');
    expect(printAsk(report: 'aged_receivables', params: {'asOf': '2026-12-31'}), 'report=aged_receivables&asOf=2026-12-31');
  });

  test('a message goes straight to the number when it is known, with the link to its invoice, and says so when there is none', () async {
    expect(whatsAppTo('083 123 4567', 'Hi').toString(), 'https://wa.me/27831234567?text=Hi');
    expect(whatsAppTo('+1 512 555 0100', 'Hi').toString(), 'https://wa.me/15125550100?text=Hi');
    expect(whatsAppTo(null, 'Hi'), whatsAppUri('Hi'));
    expect(whatsAppTo('12345', 'Hi'), whatsAppUri('Hi'));
    const letter = OrbLetter(to: 'Nkosi', message: 'Hi', phone: '0831234567', record: 'document/6');
    final api = _Api(fixtures, const EngineResponse(200, <String, Object?>{'status': 'ok', 'result': <String, Object?>{'url': 'https://x.example/s/abc', 'title': 'Invoice #6'}}));
    Uri? opened;
    expect(await sendLetter(api, letter, 'Hi Thandi', SendBy.whatsapp, opener: (u) async { opened = u; return true; }), contains('Press send there'));
    expect(api.asked.single, '/engine/export/share?record=document%2F6');
    expect(opened!.queryParameters['text'], 'Hi Thandi\n\nYou can see it here: https://x.example/s/abc');
    String? copied;
    expect(await sendLetter(_Api(fixtures, const EngineResponse(403, <String, Object?>{})), letter, 'Hi', SendBy.copy, copier: (x) async => copied = x), contains('could not be made'));
    expect(copied, 'Hi');
  });

  group('by email', () {
    final paper = Uint8List.fromList('%PDF-1.7 x'.codeUnits);

    test('the address, the words and the name of the file survive the way to a mail app', () {
      expect(mailUri(to: 'accounts@dube.co.za', subject: 'Invoice #7 & more', words: 'Hi Thandi\n\nR1 + R2').toString(), 'mailto:accounts@dube.co.za?subject=Invoice%20%237%20%26%20more&body=Hi%20Thandi%0A%0AR1%20%2B%20R2');
      expect(mailUri(to: 'a@b.co').toString(), 'mailto:a@b.co');
      expect((mailAddress(' a@b.co.za '), mailAddress('a@b'), mailAddress('a@b.co?bcc=x@y.zz'), mailAddress(null)), ('a@b.co.za', null, null, null));
      expect((pdfName('Invoice #7: Mrs O\'Brien.pdf'), pdfName('../..')), ('Invoice 7 Mrs O Brien.pdf', 'Document.pdf'));
    });

    test('a reminder goes with its invoice as a PDF, and that is never counted as the customer opening it', () async {
      final api = _MailApi(fixtures), read = <Uri>[], sent = <String>[];
      const letter = OrbLetter(to: 'Nkosi', message: 'Hi', email: 'n@k.co.za', subject: 'Reminder: invoice #6', record: 'document/6');
      final said = await sendLetter(api, letter, 'Please pay', SendBy.email, reader: (u) async { read.add(u); return paper; }, mailer: ({to, required subject, required words, pdf, name, attached}) async { sent.add('$to|$subject|$attached|$name|${pdf == paper}'); return Mailed.open; });
      expect(said, contains('Press send there'));
      expect(read.single.toString(), 'https://x.example/engine/print/abc/pdf?sig=s', reason: 'the member\'s own print, not the customer\'s link');
      expect(sent.single, 'n@k.co.za|Reminder: invoice #6|Please pay\n\nYou can see it here: https://x.example/d/invoice-6-abc\n\nThe PDF is attached.|Invoice-6.pdf|true');
    });

    test('without the PDF the link still goes, and it says so; without a mail app it says that', () async {
      final api = _MailApi(fixtures);
      const letter = OrbLetter(to: 'Nkosi', message: 'Hi', record: 'document/6');
      expect(await sendLetter(api, letter, 'x', SendBy.email, reader: (_) async => null, mailer: ({to, required subject, required words, pdf, name, attached}) async { expect((to, pdf, words.contains('attached')), (null, null, false)); return Mailed.open; }), contains('could not go with it'));
      expect(await sendLetter(api, letter, 'x', SendBy.email, reader: (_) async => paper, mailer: ({to, required subject, required words, pdf, name, attached}) async => Mailed.none), contains('No mail app'));
    });

    test('a statement goes as the PDF itself, by mail or through the share screen', () async {
      final api = _MailApi(fixtures), shared = <String>[];
      const letter = OrbLetter(to: 'Dube', message: 'Hi', email: 'd@dube.co.za', subject: 'Statement for Dube', print: 'report=statement&partyId=3');
      expect(await sendLetter(api, letter, 'Hi Dube', SendBy.email, reader: (_) async => paper, mailer: ({to, required subject, required words, pdf, name, attached}) async { expect((to, subject, words, pdf), ('d@dube.co.za', 'Statement for Dube', 'Hi Dube', paper)); return Mailed.open; }), contains('Press send there'));
      expect(api.asked.single, '/engine/export/link?format=pdf&report=statement&partyId=3');
      expect(await sendLetter(api, letter, 'Hi Dube', SendBy.whatsapp, reader: (_) async => paper, sharer: (pdf, words, name) async { shared.add('$words|$name'); return true; }), contains('Choose WhatsApp'));
      expect(shared.single, 'Hi Dube|Statement for Dube');
      expect(await sendLetter(api, letter, 'Hi Dube', SendBy.email, reader: (_) async => null, mailer: ({to, required subject, required words, pdf, name, attached}) async => fail('nothing goes without the statement')), contains('Nothing was sent'));
    });

    testWidgets('the sheet offers it, first when there is an address and no number', (tester) async {
      final api = _MailApi(fixtures, phone: null), sent = <String>[];
      await tester.pumpWidget(_host(ShareButton(key: const Key('s'), api: api, record: 'document/7', reader: (_) async => paper, mailer: ({to, required subject, required words, pdf, name, attached}) async { sent.add('$to|$subject|$attached'); return Mailed.open; })));
      await tester.tap(find.byKey(const Key('s')));
      await tester.pumpAndSettle();
      expect(find.text('To Nkosi, n@k.co.za, with the PDF'), findsOneWidget);
      expect(tester.getTopLeft(find.byKey(const Key('share-email'))).dy, lessThan(tester.getTopLeft(find.byKey(const Key('share-whatsapp'))).dy));
      expect(api.asked.where((a) => a.contains('share') && !a.contains('look=1')), isEmpty, reason: 'looking makes no link');
      await tester.tap(find.byKey(const Key('share-email')));
      await tester.pumpAndSettle();
      expect(sent.single, 'n@k.co.za|Invoice #6 from Sample Floors|Hi Nkosi\n\nhttps://x.example/d/invoice-6-abc\n\nThe PDF is attached.\n\nSample Floors');
      expect(find.byKey(const Key('share-title')), findsNothing);
    });
  });

  testWidgets('tapping asks the engine for a link and opens exactly that link', (tester) async {
    final api = _Api(fixtures, const EngineResponse(200, <String, Object?>{'status': 'ok', 'result': <String, Object?>{'url': 'https://x.example/engine/print/abc/pdf?sig=s', 'expiresInSeconds': 600}}));
    Uri? opened;
    await tester.pumpWidget(_host(PrintButton(key: const Key('p'), api: api, ask: printAsk(record: 'document/12'), opener: (u) async {
      opened = u;
      return true;
    })));
    await tester.tap(find.byKey(const Key('p')));
    await tester.pumpAndSettle();
    expect(api.asked.single, '/engine/export/link?format=pdf&record=document%2F12');
    expect(opened.toString(), 'https://x.example/engine/print/abc/pdf?sig=s');
  });

  testWidgets('the engine\'s own reason is shown when it will not print, and nothing is opened', (tester) async {
    final api = _Api(fixtures, const EngineResponse(404, <String, Object?>{'error': 'not_found', 'message': 'There is nothing to print.'}));
    var called = false;
    await tester.pumpWidget(_host(PrintButton(key: const Key('p'), api: api, ask: printAsk(record: 'document/9'), opener: (u) async {
      called = true;
      return true;
    })));
    await tester.tap(find.byKey(const Key('p')));
    await tester.pumpAndSettle();
    expect(called, isFalse);
    expect(find.text('There is nothing to print.'), findsOneWidget);
  });

  testWidgets('a viewer that cannot open the page says so', (tester) async {
    final api = _Api(fixtures, const EngineResponse(200, <String, Object?>{'status': 'ok', 'result': <String, Object?>{'url': 'https://x.example/engine/print/abc/pdf?sig=s'}}));
    await tester.pumpWidget(_host(PrintButton(key: const Key('p'), api: api, ask: printAsk(report: 'monthly'), opener: (u) async => false)));
    await tester.tap(find.byKey(const Key('p')));
    await tester.pumpAndSettle();
    expect(find.text('The page could not be opened on this device.'), findsOneWidget);
  });

  group('sending a document to the customer', () {
    const link = <String, Object?>{'status': 'ok', 'result': <String, Object?>{'url': 'https://x.example/engine/share/abc/pdf?sig=s', 'expiresInSeconds': 5184000, 'title': 'Invoice #7', 'businessName': 'Zululand Flooring'}};

    test('the engine\'s answer is read, with its own words when it will not share', () {
      final ok = parseShare(200, link);
      expect(ok.link!.days, 60);
      expect(ok.link!.message, 'Hi, here is your Invoice #7 from Zululand Flooring: https://x.example/engine/share/abc/pdf?sig=s');
      final no = parseShare(403, <String, Object?>{'error': 'not_permitted', 'message': 'That kind of document is the business\'s own paperwork and is not sent to customers.'});
      expect(no.link, isNull);
      expect(no.problem, startsWith('That kind of document'));
      expect(parseShare(200, null).problem, isNotNull);
    });

    testWidgets('the sheet says what the link allows, and WhatsApp opens with the message ready', (tester) async {
      final api = _Api(fixtures, const EngineResponse(200, link));
      Uri? opened;
      await tester.pumpWidget(_host(ShareButton(key: const Key('s'), api: api, record: 'document/7', opener: (u) async {
        opened = u;
        return true;
      })));
      await tester.tap(find.byKey(const Key('s')));
      await tester.pumpAndSettle();
      expect(api.asked.single, '/engine/export/share?record=document%2F7&look=1');
      expect(find.text('Send Invoice #7'), findsOneWidget);
      expect(find.textContaining('60 days'), findsOneWidget);
      await tester.tap(find.byKey(const Key('share-whatsapp')));
      await tester.pumpAndSettle();
      expect(opened!.host, 'wa.me');
      expect(opened!.queryParameters['text'], 'Hi, here is your Invoice #7 from Zululand Flooring: https://x.example/engine/share/abc/pdf?sig=s');
    });

    test('it goes to the customer, by name and number, with words that say what it is', () {
      Map<String, Object?> answer(String? phone) => <String, Object?>{'status': 'ok', 'result': <String, Object?>{'url': 'https://x.example/d/invoice-56-k7mq2xp9wd', 'expiresInSeconds': 5184000, 'title': 'Invoice #56', 'to': 'Pierre\'s Plumbing', 'phone': phone, 'message': 'Hi Pierre\'s Plumbing\n\nHere is invoice #56.'}};
      final known = parseShare(200, answer('083 123 4567')).link!;
      expect(whatsAppTo(known.phone, known.message).path, '/27831234567');
      expect(known.message, 'Hi Pierre\'s Plumbing\n\nHere is invoice #56.\n\nhttps://x.example/d/invoice-56-k7mq2xp9wd');
      expect(known.opensAt, 'To Pierre\'s Plumbing, 083 123 4567');
      expect(parseShare(200, answer(null)).link!.opensAt, startsWith('No number is saved for Pierre\'s Plumbing'));
    });

    testWidgets('looking makes no link; it is made when it is sent, and once', (tester) async {
      final api = _LookApi(fixtures);
      var works = false;
      await tester.pumpWidget(_host(ShareButton(key: const Key('s'), api: api, record: 'document/7', documentId: 7, opener: (_) async => works)));
      await tester.tap(find.byKey(const Key('s')));
      await tester.pumpAndSettle();
      expect(find.text('Send Invoice #7'), findsOneWidget);
      expect(api.made, 0);
      await tester.tap(find.byKey(const Key('share-whatsapp')));
      await tester.pumpAndSettle();
      expect(find.text('WhatsApp could not be opened. Copy the link instead.'), findsOneWidget);
      works = true;
      await tester.tap(find.byKey(const Key('share-whatsapp')));
      await tester.pumpAndSettle();
      expect(api.made, 1, reason: 'trying again sends the same link');
      expect(find.byKey(const Key('share-title')), findsNothing);
    });

    testWidgets('copying puts the message on the clipboard', (tester) async {
      final api = _Api(fixtures, const EngineResponse(200, link));
      String? copied;
      await tester.pumpWidget(_host(ShareButton(key: const Key('s'), api: api, record: 'document/7', copier: (t) async => copied = t)));
      await tester.tap(find.byKey(const Key('s')));
      await tester.pumpAndSettle();
      await tester.tap(find.byKey(const Key('share-copy')));
      await tester.pumpAndSettle();
      expect(copied, contains('/engine/share/abc/pdf?sig=s'));
      expect(find.text('Link copied. Paste it into a message.'), findsOneWidget);
    });

    testWidgets('when the engine will not share, its reason is shown and no sheet opens', (tester) async {
      final api = _Api(fixtures, const EngineResponse(403, <String, Object?>{'error': 'not_permitted', 'message': 'That kind of document is the business\'s own paperwork and is not sent to customers.'}));
      await tester.pumpWidget(_host(ShareButton(key: const Key('s'), api: api, record: 'document/9')));
      await tester.tap(find.byKey(const Key('s')));
      await tester.pumpAndSettle();
      expect(find.byKey(const Key('share-whatsapp')), findsNothing);
      expect(find.textContaining('not sent to customers'), findsOneWidget);
    });
  });
}

class _LookApi extends FixtureEngineApi {
  _LookApi(super.fixtures);
  int made = 0;
  @override
  Future<EngineResponse> read(String path) async {
    final look = path.endsWith('&look=1');
    if (!look) made++;
    return EngineResponse(200, <String, Object?>{'status': 'ok', 'result': <String, Object?>{if (!look) 'url': 'https://x.example/d/invoice-7-abc', 'title': 'Invoice #7', 'businessName': 'Z', 'to': 'Mrs Naidoo', 'phone': '082 555 0101', 'expiresInSeconds': 5184000}});
  }
}
