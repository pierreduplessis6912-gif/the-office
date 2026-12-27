// Two options, photos and speaking on the quote page (docs/decisions/quote-page.md). Pinned: another product is looked at beside the one on the quote before anything changes; both can be offered, each with its own price, and one approval carries both; the room is measured once for both; a sample photo comes along by itself and stays
// away once taken off; a photo of finished work is kept only with a yes; what is said to the orb is on the page as a finger would have put it, with the way back; one that could be several is asked; and what the customer chose is approved from the red button.
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:the_office/core/orb_answer.dart';
import 'package:the_office/core/page_scope.dart';
import 'package:the_office/core/ui/evidence_photos.dart';
import 'package:the_office/data/approvable.dart' show PendingOne;
import 'package:the_office/data/draft_keeper.dart';
import 'package:the_office/data/orb_reply.dart';
import 'package:the_office/data/quote_draft.dart';
import 'package:the_office/data/quote_made.dart';
import 'package:the_office/data/quote_photos.dart';
import 'package:the_office/data/quote_said.dart';
import 'package:the_office/engine/assistant_panel.dart' show EngineCaptureFile;
import 'package:the_office/engine/engine_api.dart';
import 'package:the_office/engine/engine_fixtures.dart';
import 'package:the_office/features/quoting/quote_maker_page.dart';

EngineResponse _ok(Map<String, Object?> result) => EngineResponse(200, <String, Object?>{'status': 'ok', 'result': result});
List<Map<String, Object?>> _maps(Object? v) => <Map<String, Object?>>[for (final x in (v as List? ?? const <Object?>[])) (x! as Map).cast<String, Object?>()];

class _Memory implements DraftKeeper {
  _Memory([this.kept]);
  Map<String, Object?>? kept;
  @override
  Future<DraftQuote?> read() async => kept == null ? null : DraftQuote.read(kept);
  @override
  Future<void> keep(DraftQuote quote) async => kept = quote.toJson();
  @override
  Future<void> forget() async => kept = null;
}

/// Three products by the square metre at list prices, two with a sample photo; the sums are quantity times price.
class _Api extends FixtureEngineApi implements QuoteDraftApi, QuoteSaidApi, QuotePhotosApi, QuoteReopenApi, PendingOne {
  _Api() : super(engineResponsesFrom(engineFixtureJson));
  static const Map<int, (String, int, int?)> goods = <int, (String, int, int?)>{1: ('Oak vinyl, 5 mm', 30000, 41), 2: ('Ash vinyl, 5 mm', 25000, 42), 3: ('Fitting', 9000, null)};
  final List<Map<String, Object?>> asked = <Map<String, Object?>>[], acts = <Map<String, Object?>>[];
  final List<int> confirmed = <int>[];
  int kept = 0;
  Map<String, Object?>? onBooks, says;
  bool waiting = true;

  @override
  Future<EngineResponse> quoteDraft(Map<String, Object?> draft) async {
    asked.add(draft);
    final rows = <Map<String, Object?>>[
      for (final l in _maps(draft['lines']))
        () {
          final g = goods[l['itemId']], q = l['quantityMilli']! as int, p = l['unitPriceMinor'] as int? ?? g?.$2;
          return <String, Object?>{'key': l['key'], 'itemId': l['itemId'], 'description': g?.$1 ?? l['description'], 'unit': g == null ? l['unit'] : 'm2', 'askedMilli': q, 'quantityMilli': q, 'unitPriceMinor': p, 'netMinor': p == null ? 0 : p * q ~/ 1000, 'priceFrom': 'list', 'costed': false, if (g?.$3 != null) 'photoId': g!.$3};
        }(),
    ];
    final net = rows.fold<int>(0, (a, r) => a + (r['netMinor']! as int));
    return _ok(<String, Object?>{'lines': rows, 'pricesAre': draft['pricesAre'] ?? 'plus_vat', 'vatRegistered': true, 'costShown': true, 'totals': <String, Object?>{'netMinor': net, 'taxMinor': 0, 'grossMinor': net, 'unpricedLines': rows.where((r) => r['unitPriceMinor'] == null).length, 'costMinor': 0, 'profitMinor': 0, 'marginPercent': null, 'uncostedNetMinor': net, 'costedLines': 0}});
  }

  @override
  Future<EngineResponse> quoteProducts(String text, {double? marginPercent}) async => _ok(<String, Object?>{
        'products': <Object?>[for (final e in goods.entries) if (e.value.$1.toLowerCase().contains(text.toLowerCase())) <String, Object?>{'itemId': e.key, 'name': e.value.$1, 'unit': 'm2', 'unitPriceMinor': e.value.$2, 'priceFrom': 'list', 'costMinor': null, 'supplierName': null, 'goesWith': <Object?>[]}],
      });
  @override
  Future<EngineResponse> quoteSaid(String text, List<Object?> lines, {String? open}) async => _ok(says ?? <String, Object?>{'changes': <Object?>[], 'ask': null});
  @override
  Future<EngineResponse> quotePhotos() async => _ok(<String, Object?>{'work': <Object?>[<String, Object?>{'photoId': 50, 'caption': 'Bedroom, ash vinyl'}], 'samples': <Object?>[]});
  @override
  Future<EngineResponse> quotePhotoAct(Map<String, Object?> act) async {
    acts.add(act);
    return _ok(<String, Object?>{'eventId': 1});
  }

  @override
  Future<EngineResponse> captureImage(List<int> bytes, {required String kind, required String idempotencyKey, String? intent, int? partyId, int? jobId, String? caption, String filename = 'photo.jpg', String contentType = 'image/jpeg'}) async {
    expect(intent, 'show');
    return EngineResponse(200, <String, Object?>{'status': 'kept', 'captureId': 60 + kept++});
  }

  @override
  Future<EngineResponse> parties({String? role}) async => _ok(<String, Object?>{'parties': <Object?>[<String, Object?>{'id': 3, 'name': 'Mrs Naidoo', 'kind': 'person', 'roles': <Object?>['customer']}]});
  @override
  Future<EngineResponse> quoteReopen(int quotationId) async => _ok(onBooks!);
  @override
  Future<EngineResponse> propose(String capability, Map<String, Object?> payload, String transcript) async {
    await super.propose(capability, payload, transcript);
    return const EngineResponse(200, <String, Object?>{'status': 'held', 'actionId': 7, 'message': 'Waiting for approval.'});
  }

  @override
  Future<EngineResponse> pendingOne(int actionId) async => EngineResponse(200, <String, Object?>{
        'pending': <Object?>[
          if (actionId == 7 || waiting) <String, Object?>{'id': actionId, 'type': 'engine.quotation.x', 'payload': '{}', 'source_transcript': 'x', 'card': <String, Object?>{'title': 'A quotation', 'lines': <Object?>[<String, Object?>{'label': 'Total', 'value': 'R1.00'}, <String, Object?>{'label': 'Option 2 total', 'value': 'R2.00'}]}},
        ],
      });
  @override
  Future<EngineResponse> confirm(int actionId) async {
    confirmed.add(actionId);
    return const EngineResponse(200, <String, Object?>{'status': 'confirmed', 'outcome': <String, Object?>{'documentId': 21}});
  }

  static Map<String, Object?> made({Object? chosen, bool two = true, String status = 'open'}) => <String, Object?>{
        'quotation': <String, Object?>{'id': 21, 'number': 5, 'status': status, 'customerId': 3, 'customer': 'Mrs Naidoo', 'issuedOn': '2026-12-20', 'validUntil': null, 'reference': null, 'grossMinor': 1},
        'sent': <String, Object?>{'at': 'x', 'opens': 2},
        'earlierSent': false,
        'pricesAre': 'plus_vat',
        'lines': <Object?>[<String, Object?>{'key': 'l1', 'itemId': 1, 'quantityMilli': 40000, 'unitPriceMinor': 30000}],
        'other': two ? <Object?>[<String, Object?>{'key': 'l1', 'itemId': 2, 'quantityMilli': 40000, 'unitPriceMinor': 25000}] : null,
        'photos': <Object?>[<String, Object?>{'photoId': 41, 'kind': 'sample', 'caption': 'Oak vinyl'}],
        'otherPhotos': <Object?>[],
        'chosen': chosen,
      };
}

Future<void> _wait(WidgetTester t) async {
  for (var i = 0; i < 12; i++) {
    await t.pump(const Duration(milliseconds: 100));
  }
}

Future<void> _tap(WidgetTester t, String key) async {
  await t.ensureVisible(find.byKey(Key(key)));
  await t.pump();
  await t.tap(find.byKey(Key(key)));
  await _wait(t);
}

String _words(WidgetTester t, String key) => t.widget<Text>(find.byKey(Key(key))).data!;

late PageScopeRegistry _pages;
Future<void> _open(WidgetTester t, _Api api, {int? id, SaidOnQuote? said, _Memory? memory}) async {
  t.view.physicalSize = const Size(412 * 3, 915 * 3);
  t.view.devicePixelRatio = 3;
  addTearDown(t.view.reset);
  _pages = PageScopeRegistry();
  await t.pumpWidget(MaterialApp(builder: (_, child) => PageScopeHost(registry: _pages, child: child!), home: QuoteMakerPage(api: api, quotationId: id, said: said, keeper: memory ?? _Memory(), clock: () => DateTime(2026, 12, 27))));
  await _wait(t);
}

final Map<String, Object?> _oak = <String, Object?>{'customer': <String, Object?>{'id': 3, 'name': 'Mrs Naidoo'}, 'options': <Object?>[<Object?>[<String, Object?>{'key': 'l1', 'itemId': 1, 'quantityMilli': 40000}, <String, Object?>{'key': 'l2', 'itemId': 3, 'quantityMilli': 40000}]]};

void main() {
  testWidgets('another product is seen beside the first, both are offered, the room is measured once, and one approval carries both', (t) async {
    final api = _Api();
    await _open(t, api, memory: _Memory(_oak));
    await _tap(t, 'maker-compare');
    expect(find.byKey(const Key('beside-1')), findsNothing, reason: 'what is on the quote is not another one');
    expect(find.text('R2,000.00 less'), findsOneWidget);
    await _tap(t, 'beside-2');
    expect(_words(t, 'beside-total-0'), 'R15,600.00');
    expect(_words(t, 'beside-total-1'), 'R13,600.00');
    expect(find.byKey(const Key('maker-tab-0')), findsNothing, reason: 'nothing is on the quote before it is said');
    await _tap(t, 'beside-both');
    expect(find.descendant(of: find.byKey(const Key('maker-tab-0')), matching: find.text('Oak vinyl')), findsOneWidget);
    expect(find.descendant(of: find.byKey(const Key('maker-tab-1')), matching: find.text('Ash vinyl')), findsOneWidget);
    await _tap(t, 'maker-row-l1');
    await t.enterText(find.byKey(const Key('maker-quantity')), '50');
    await _wait(t);
    await _tap(t, 'maker-done');
    await _tap(t, 'maker-tab-1');
    expect(find.text('50 m² at R250.00'), findsOneWidget, reason: 'the same room');
    expect(_words(t, 'maker-total'), 'R16,100.00');
    await _tap(t, 'maker-make');
    expect(_words(t, 'here-total-2'), 'R2.00');
    expect(find.text('Option 1 total'), findsOneWidget);
    final p = (api.proposed.single['payload']! as Map).cast<String, Object?>(), other = (p['other']! as Map).cast<String, Object?>();
    expect(_maps(p['lines']).first['description'], 'Oak vinyl, 5 mm');
    expect(_maps(other['lines']).map((l) => l['quantityMilli']), <int>[50000, 40000]);
    expect(_maps(other['lineItems']).first['itemId'], 2);
    expect(_maps(p['photos']).single['photoId'], 41);
    expect(_maps(other['photos']).single['photoId'], 42, reason: 'each option brings the sample of its own product');
  });

  testWidgets('only one of the two can be kept, and that can be taken back', (t) async {
    await _open(t, _Api(), memory: _Memory(_oak));
    await _tap(t, 'maker-compare');
    await _tap(t, 'beside-2');
    await _tap(t, 'beside-only-1');
    expect(find.byKey(const Key('maker-tab-0')), findsNothing);
    expect(find.text('Ash vinyl, 5 mm'), findsOneWidget);
    expect(_words(t, 'maker-said-words'), 'Only Ash vinyl is on the quote now.');
    await _tap(t, 'maker-undo');
    expect(find.text('Oak vinyl, 5 mm'), findsOneWidget);
  });

  testWidgets('the sample comes along, and once taken off it stays off', (t) async {
    final api = _Api();
    await _open(t, api, memory: _Memory(_oak));
    expect(find.byKey(const Key('maker-photo-41')), findsOneWidget);
    await _tap(t, 'maker-photo-41');
    await _tap(t, 'maker-photo-off');
    expect(find.byKey(const Key('maker-photo-41')), findsNothing);
    await _tap(t, 'maker-vat');
    expect(find.byKey(const Key('maker-photo-41')), findsNothing);
  });

  testWidgets('finished work goes on only with a yes, and says the room and the product', (t) async {
    final api = _Api(), was = pickEvidence;
    pickEvidence = (_) async => const EngineCaptureFile(bytes: <int>[1, 2, 3], filename: 'a.jpg', contentType: 'image/jpeg');
    addTearDown(() => pickEvidence = was);
    await _open(t, api, memory: _Memory(_oak));
    await _tap(t, 'maker-photo-add');
    await _tap(t, 'quote-photo-take');
    await _tap(t, 'quote-photo-ours');
    expect(t.widget<FilledButton>(find.byKey(const Key('quote-photo-yes'))).onPressed, isNull);
    await _tap(t, 'quote-photo-room-Lounge');
    await _tap(t, 'quote-photo-no');
    expect(api.kept, 0, reason: 'without a yes nothing leaves the phone');
    await _tap(t, 'maker-photo-add');
    await _tap(t, 'quote-photo-take');
    await _tap(t, 'quote-photo-ours');
    await _tap(t, 'quote-photo-room-Lounge');
    await _tap(t, 'quote-photo-yes');
    expect(api.acts.single, <String, Object?>{'do': 'work', 'photoId': 60, 'caption': 'Lounge, oak vinyl', 'mayShow': true, 'itemId': 1});
    expect(find.byKey(const Key('maker-photo-60')), findsOneWidget);
    await _tap(t, 'maker-photo-add');
    await _tap(t, 'quote-photo-work-50');
    expect(find.byKey(const Key('maker-photo-50')), findsOneWidget, reason: 'work kept before is one tap');
  });

  testWidgets('a quote that was said is on the page to look over, and one that could be several is asked', (t) async {
    final said = parseOrbReply(200, <String, Object?>{'status': 'quote', 'understood': <String, Object?>{'capability': 'quotation.create'}, 'quote': <String, Object?>{'ask': null, 'changes': <Object?>[
      <String, Object?>{'do': 'customer', 'id': 3, 'name': 'Mrs Naidoo'},
      <String, Object?>{'do': 'add', 'name': 'Vinyl', 'unit': 'm²', 'quantityMilli': 40000, 'unitPriceMinor': 32000, 'which': <Object?>[<String, Object?>{'itemId': 1, 'name': 'Oak vinyl, 5 mm'}, <String, Object?>{'itemId': 2, 'name': 'Ash vinyl, 5 mm'}]},
      <String, Object?>{'do': 'add', 'itemId': 3, 'name': 'Fitting', 'quantityMilli': 40000, 'unitPriceMinor': 9500},
    ]}});
    final go = said!.go!, api = _Api(), memory = _Memory(_oak);
    await _open(t, api, said: readSaid(go.quote), memory: memory);
    expect(find.text('Mrs Naidoo'), findsOneWidget);
    expect(_words(t, 'maker-said-words'), '2 lines from what you said. Look it over.');
    expect(find.text('Which vinyl?'), findsOneWidget);
    expect(_words(t, 'maker-next'), 'Say which vinyl');
    await _tap(t, 'which-1');
    expect(find.text('Which vinyl?'), findsNothing);
    expect(find.text('40 m² at R320.00'), findsOneWidget, reason: 'the price that was said is kept');
    expect(find.byKey(const Key('maker-photo-41')), findsOneWidget);
    expect(_words(t, 'maker-next'), 'Check and approve');
    await _tap(t, 'maker-undo');
    await _tap(t, 'maker-undo');
    expect(find.text('Oak vinyl, 5 mm'), findsOneWidget, reason: 'the quote that was being made before is not lost');
  });

  testWidgets('a name that sounds like somebody on the books is asked', (t) async {
    await _open(t, _Api(), said: const SaidOnQuote(<SaidChange>[SaidChange(SaidDo.customer, name: 'Mrs Naidu', unsure: true), SaidChange(SaidDo.add, itemId: 1, milli: 40000)], null));
    expect(find.byKey(const Key('maker-customer-3')), findsOneWidget);
    expect(find.text('Add Mrs Naidu as a new customer'), findsOneWidget);
    await _tap(t, 'maker-customer-3');
    expect(find.text('Mrs Naidoo'), findsOneWidget);
  });

  testWidgets('what is said on the page changes the page, and anything else goes to the orb', (t) async {
    final api = _Api();
    await _open(t, api, memory: _Memory(_oak));
    final ask = _pages.current!.ask!;
    api.says = <String, Object?>{'ask': null, 'changes': <Object?>[<String, Object?>{'do': 'price', 'key': 'l2', 'unitPriceMinor': 11000}, <String, Object?>{'do': 'quantity', 'key': 'l1', 'quantityMilli': 45000}]};
    OrbAnswer? a;
    await t.runAsync(() async => a = await ask('the room is 45 and the fitting is 110', null));
    await _wait(t);
    expect(a!.onPage, isTrue);
    expect(find.text('40 m² at R110.00'), findsOneWidget);
    expect(find.text('45 m² at R300.00'), findsOneWidget);
    expect(_words(t, 'maker-said-words'), startsWith('Done: 2 changes.'));
    await _tap(t, 'maker-undo');
    expect(find.text('40 m² at R300.00'), findsOneWidget, reason: 'one thing to take back');
    api.says = <String, Object?>{'changes': <Object?>[], 'ask': 'There is no carpet on this quote.'};
    await t.runAsync(() async => a = await ask('leave out the carpet', null));
    await _wait(t);
    expect(_words(t, 'maker-said-words'), 'There is no carpet on this quote.');
  });

  testWidgets('what the customer chose is approved from the red button', (t) async {
    final api = _Api()..onBooks = _Api.made(chosen: <String, Object?>{'option': 2, 'at': 'x', 'actionId': 12, 'shareId': 's'});
    await _open(t, api, id: 21);
    expect(find.text('Chosen: Ash vinyl'), findsOneWidget);
    expect(_words(t, 'maker-next'), 'Approve option 2');
    await _tap(t, 'maker-make');
    await _tap(t, 'here-approve');
    expect(api.confirmed, <int>[12]);
    expect(api.proposed, isEmpty, reason: 'what she chose was waiting already');
  });

  testWidgets('said to him instead, he says which one was taken; and nothing changed means nothing to approve', (t) async {
    final api = _Api()..onBooks = _Api.made();
    await _open(t, api, id: 21);
    expect(_words(t, 'maker-next'), 'Mark it accepted');
    await _tap(t, 'maker-make');
    await _tap(t, 'maker-took-2');
    expect(api.proposed.single['payload'], <String, Object?>{'quotationId': 21, 'option': 2});
  });

  testWidgets('one option taken off a made quote is a change that says so', (t) async {
    final api = _Api()..onBooks = _Api.made();
    await _open(t, api, id: 21);
    await _tap(t, 'maker-beside');
    await _tap(t, 'beside-only-0');
    expect(_words(t, 'maker-next'), 'Check the changes');
    await _tap(t, 'maker-make');
    final p = (api.proposed.single['payload']! as Map).cast<String, Object?>();
    expect(p.containsKey('other') && p['other'] == null, isTrue);
    expect(p.containsKey('photos'), isFalse);
  });
}
