// The page a quote is made on (docs/decisions/quote-page.md). Pinned: the first product brings its cost, what goes with it and the total; the wheel shows the engine's own figure for where it stands and asks nothing while it turns; let go, the margin is kept on the
// product and what goes with it follows; a new line asks how much; every tap says what it did and can be taken back; the red button says what comes next, through approval, sending and the customer's yes; a made quote opens on the same page and is changed there; what is sent is the engine's lines at the engine's prices for one approval; nothing half made is lost.
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:the_office/data/approvable.dart' show PendingOne;
import 'package:the_office/data/draft_keeper.dart';
import 'package:the_office/data/quote_draft.dart';
import 'package:the_office/data/quote_made.dart';
import 'package:the_office/engine/engine_api.dart';
import 'package:the_office/engine/engine_fixtures.dart';
import 'package:the_office/engine/quotes_room.dart';
import 'package:the_office/features/quoting/maker_words.dart';
import 'package:the_office/features/quoting/margin_wheel.dart';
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

/// A phone nobody has made a quote on.
class _New extends _Memory implements WheelMet {
  bool met = false;
  @override
  Future<bool> wheelMet() async => met;
  @override
  Future<void> meetWheel() async => met = true;
}

/// Stands in for the engine with simple sums: laminate costs R100.00 and takes one roll of underlay at R50.00.
class _Api extends FixtureEngineApi implements QuoteDraftApi {
  _Api() : super(engineResponsesFrom(engineFixtureJson));
  final List<Map<String, Object?>> asked = <Map<String, Object?>>[];
  bool down = false, seesCost = true, cutting = false;
  String? vat = 'plus_vat';

  /// What the last quote asked for; null while nobody ever did.
  int? lastDeposit;

  int _at(int cost, double margin) => (cost / (1 - margin / 100)).round();

  @override
  Future<EngineResponse> quoteDraft(Map<String, Object?> draft) async {
    asked.add(draft);
    if (down) return const EngineResponse(500, <String, Object?>{'message': 'It is down.'});
    if (!seesCost && draft['wheel'] != null) return const EngineResponse(409, <String, Object?>{'message': 'A margin needs permission to see what products cost.'});
    final rows = <Map<String, Object?>>[];
    for (final l in _maps(draft['lines'])) {
      final q = l['quantityMilli']! as int, m = (l['marginPercent'] as num?)?.toDouble();
      if (l['itemId'] == null) {
        final p = l['unitPriceMinor'] as int?;
        rows.add(<String, Object?>{'key': l['key'], 'itemId': null, 'description': l['description'], 'unit': l['unit'], 'askedMilli': q, 'quantityMilli': q, 'unitPriceMinor': p, 'netMinor': p == null ? 0 : p * q ~/ 1000, 'priceFrom': p == null ? 'none' : 'typed', 'costed': false});
        continue;
      }
      final p = l['unitPriceMinor'] as int? ?? (m == null ? null : _at(10000, m)), whole = cutting && l['exact'] != true ? q + q ~/ 10 : q;
      rows.add(<String, Object?>{'key': l['key'], 'itemId': 1, 'description': 'Oak laminate', 'unit': 'm2', 'askedMilli': q, 'quantityMilli': whole, 'unitPriceMinor': p, 'netMinor': p == null ? 0 : p * whole ~/ 1000, 'priceFrom': 'margin', 'costed': true, 'supplierName': 'Azura', 'costEachMinor': 10000, 'marginPercent': m});
      final own = _maps(l['companions']).where((c) => c['itemId'] == 2).firstOrNull;
      if (own?['off'] == true) continue;
      final cm = (own?['marginPercent'] as num?)?.toDouble() ?? m, cp = own?['unitPriceMinor'] as int? ?? (cm == null ? null : _at(5000, cm));
      rows.add(<String, Object?>{'key': '${l['key']}-2', 'of': l['key'], 'itemId': 2, 'description': 'Underlay', 'unit': 'Roll', 'askedMilli': 1000, 'quantityMilli': 1000, 'unitPriceMinor': cp, 'netMinor': cp ?? 0, 'priceFrom': 'margin', 'costed': true, 'supplierName': 'Azura', 'costEachMinor': 5000, 'marginPercent': cm});
    }
    final net = rows.fold<int>(0, (a, r) => a + (r['netMinor']! as int)), costed = rows.where((r) => r['costed'] == true).toList(), wheel = draft['wheel'];
    final turned = costed.where((r) => wheel == 'all' || r['key'] == wheel || r['of'] == wheel).map((r) => r['key']! as String).toList();
    final ask = draft['depositPercent'] as int? ?? lastDeposit;
    return _ok(<String, Object?>{
      'lines': rows,
      'depositPercent': ask,
      'deposit': ask == null || ask == 0 || net == 0 ? null : <String, Object?>{'percent': ask, 'grossMinor': net * ask ~/ 100, 'restMinor': net - net * ask ~/ 100},
      'suggestDeposit': 80,
      'pricesAre': draft['pricesAre'] ?? vat ?? '',
      'vatRegistered': vat == null ? null : true,
      'costShown': seesCost,
      'totals': <String, Object?>{'netMinor': net, 'taxMinor': 0, 'grossMinor': (draft['pricesAre'] ?? vat) == null ? null : net, 'unpricedLines': rows.where((r) => r['unitPriceMinor'] == null).length, 'costMinor': 0, 'profitMinor': 777, 'marginPercent': costed.isEmpty ? null : costed.first['marginPercent'], 'uncostedNetMinor': 0, 'costedLines': costed.length},
      if (wheel != null && turned.isNotEmpty)
        'wheel': <String, Object?>{
          'keys': turned,
          'unitPriceMinor': <String, Object?>{for (final k in turned) k: <int>[for (var i = 0; i <= 120; i++) i]},
          'lineNetMinor': <String, Object?>{for (final k in turned) k: <int>[for (var i = 0; i <= 120; i++) i * 10]},
          'netMinor': <int>[for (var i = 0; i <= 120; i++) i * 100],
          'grossMinor': <int>[for (var i = 0; i <= 120; i++) i * 100],
          'profitMinor': <int>[for (var i = 0; i <= 120; i++) i],
          'marginPercent': <num>[for (var i = 0; i <= 120; i++) i / 2],
        },
    });
  }

  @override
  Future<EngineResponse> quoteProducts(String text, {double? marginPercent}) async => _ok(<String, Object?>{
        'products': 'oak laminate azura'.contains(text.toLowerCase()) ? <Object?>[<String, Object?>{'itemId': 1, 'name': 'Oak laminate', 'unit': 'm2', 'unitPriceMinor': null, 'priceFrom': 'none', 'costMinor': 10000, 'supplierName': 'Azura', 'goesWith': <Object?>['Underlay']}] : <Object?>[],
      });

  @override
  Future<EngineResponse> parties({String? role}) async => _ok(<String, Object?>{'parties': <Object?>[<String, Object?>{'id': 3, 'name': 'Mokoena', 'kind': 'person', 'roles': <Object?>['customer']}]});

  @override
  Future<EngineResponse> propose(String capability, Map<String, Object?> payload, String transcript) async {
    await super.propose(capability, payload, transcript);
    return const EngineResponse(200, <String, Object?>{'status': 'held', 'actionId': 7, 'message': 'Waiting for approval.'});
  }
}

/// The same, with the books behind it: what is approved is recorded and can be opened again.
class _Books extends _Api implements PendingOne, QuoteReopenApi {
  _Books([this.onBooks]);
  Map<String, Object?>? onBooks;
  int opened = 0;
  String? refuse;
  final List<String> readAt = <String>[];

  static Map<String, Object?> quote({int id = 21, String status = 'open', Object? sent, bool earlier = false, int milli = 40000}) => <String, Object?>{
        'quotation': <String, Object?>{'id': id, 'number': 5, 'status': status, 'customerId': 3, 'customer': 'Mokoena', 'issuedOn': '2026-12-20', 'validUntil': null, 'reference': null, 'grossMinor': 1},
        'sent': sent,
        'earlierSent': earlier,
        'pricesAre': 'plus_vat',
        'lines': <Object?>[<String, Object?>{'key': 'l1', 'itemId': 1, 'unit': 'm2', 'quantityMilli': milli, 'unitPriceMinor': 15385, 'companions': <Object?>[<String, Object?>{'itemId': 2, 'unitPriceMinor': 7692}]}],
      };

  @override
  Future<EngineResponse> quoteReopen(int quotationId) async {
    opened++;
    if (refuse != null) return EngineResponse(409, <String, Object?>{'message': refuse});
    return onBooks == null ? const EngineResponse(404, <String, Object?>{'message': 'There is no such quotation.'}) : _ok(onBooks!);
  }

  @override
  Future<EngineResponse> pendingOne(int actionId) async => EngineResponse(200, <String, Object?>{
        'pending': <Object?>[
          <String, Object?>{'id': actionId, 'type': 'engine.${proposed.last['capability']}', 'payload': '{}', 'source_transcript': 'x', 'card': <String, Object?>{'title': 'Make a quotation', 'lines': <Object?>[for (var i = 0; i < 12; i++) <String, Object?>{'label': 'Line $i', 'value': 'R10.00'}, <String, Object?>{'label': 'Total', 'value': 'R6,923.10'}]}},
        ],
      });

  @override
  Future<EngineResponse> confirm(int actionId) async {
    final did = proposed.last['capability'];
    onBooks = quote(id: did == 'quotation.revise' ? 22 : 21, status: did == 'quotation.accept' ? 'accepted' : 'open', earlier: did == 'quotation.revise' && onBooks?['sent'] != null);
    return EngineResponse(200, <String, Object?>{'status': 'confirmed', 'outcome': <String, Object?>{if (did != 'quotation.accept') 'documentId': onBooks!['quotation'] is Map ? (onBooks!['quotation']! as Map)['id'] : null}});
  }

  @override
  Future<EngineResponse> read(String path) async {
    readAt.add(path);
    if (!path.startsWith('/engine/export/share')) return super.read(path);
    onBooks = <String, Object?>{...onBooks!, 'sent': <String, Object?>{'at': '2026-12-26 10:00:00', 'opens': 0, 'lastOpenedAt': null}};
    return _ok(<String, Object?>{'url': 'https://x.example/d/quotation-5-abc', 'title': 'Quotation #5', 'businessName': 'X', 'expiresInSeconds': 5184000});
  }
}

Future<void> _wait(WidgetTester t) async {
  for (var i = 0; i < 6; i++) {
    await t.pump(const Duration(milliseconds: 100));
  }
}

Future<void> _open(WidgetTester t, _Api api, [_Memory? memory, int? id]) async {
  t.view.physicalSize = const Size(400, 860);
  t.view.devicePixelRatio = 1;
  addTearDown(t.view.reset);
  await t.pumpWidget(MaterialApp(home: Builder(builder: (c) => Scaffold(body: TextButton(onPressed: () => Navigator.of(c).push(MaterialPageRoute<void>(builder: (_) => QuoteMakerPage(api: api, quotationId: id, keeper: memory ?? _Memory(), clock: () => DateTime(2026, 12, 26)))), child: const Text('go'))))));
  await t.tap(find.text('go'));
  await t.pumpAndSettle();
}

Future<void> _tap(WidgetTester t, String key) async {
  await t.ensureVisible(find.byKey(Key(key)));
  await t.pumpAndSettle();
  await t.tap(find.byKey(Key(key)));
  await _wait(t);
}

Future<void> _type(WidgetTester t, String key, String text) async {
  await t.ensureVisible(find.byKey(Key(key)));
  await t.enterText(find.byKey(Key(key)), text);
  await _wait(t);
}

Future<void> _laminate(WidgetTester t, [String much = '1']) async {
  await _type(t, 'maker-find', 'oak');
  await _tap(t, 'maker-found-1');
  await _type(t, 'fresh-much', much);
  await _tap(t, 'fresh-done');
}

String _words(WidgetTester t, String key) => t.widget<Text>(find.byKey(Key(key))).data!;

void main() {
  testWidgets('a few letters find the product with its cost, and it brings what goes with it', (t) async {
    final api = _Api();
    await _open(t, api);
    await t.enterText(find.byKey(const Key('maker-find')), 'oak');
    await _wait(t);
    expect(find.textContaining('Costs R100.00, Azura'), findsOneWidget);
    expect(find.textContaining('with underlay'), findsOneWidget);
    await _tap(t, 'maker-found-1');
    expect(find.byKey(const Key('maker-row-l1')), findsNothing, reason: 'nobody said how much yet');
    expect(_words(t, 'maker-next'), 'Say how much');
    await _tap(t, 'fresh-done');
    expect(_words(t, 'fresh-missing'), 'Type how much, for example 40.');
    await _type(t, 'fresh-much', '1');
    await _tap(t, 'fresh-done');
    expect(find.byKey(const Key('maker-row-l1')), findsOneWidget);
    expect(find.byKey(const Key('maker-row-l1-2')), findsOneWidget);
    expect(find.textContaining('Turn the wheel to set your margin'), findsOneWidget);
    expect(find.text('1 m², no price yet'), findsOneWidget);
  });

  testWidgets("the wheel shows the engine's figure for where it stands without asking, and let go it prices the product and what goes with it", (t) async {
    final api = _Api();
    await _open(t, api);
    await _laminate(t);
    final before = api.asked.length, g = await t.startGesture(t.getCenter(find.byKey(const Key('margin-dial'))));
    await g.moveBy(const Offset(-40, 0));
    await g.moveBy(const Offset(-40, 0));
    await t.pump();
    expect(api.asked.length, before, reason: 'turning asks nothing');
    final at = double.parse(RegExp(r'([\d.]+)%').firstMatch(t.widget<MarginWheel>(find.byType(MarginWheel)).value.toStringAsFixed(1) + '%')![1]!);
    expect(at, greaterThan(30));
    expect(_words(t, 'maker-total'), 'R${(at * 2).toStringAsFixed(2)}');
    await g.up();
    await t.pumpAndSettle();
    final sent = _maps(api.asked.last['lines']).single;
    expect(sent['marginPercent'], isA<double>());
    expect((sent['marginPercent']! as double) * 2 % 1, 0, reason: 'in halves');
    expect(_maps(sent['companions']).single, <String, Object?>{'itemId': 2}, reason: 'the underlay follows its laminate');
  });

  testWidgets('the wheel turns the whole quote until the person says only the open line', (t) async {
    final api = _Api();
    await _open(t, api);
    await _laminate(t);
    await _tap(t, 'margin-plus');
    await t.tap(find.text('Underlay'));   // the test font is so wide that the middle of the row is its margin button
    await _wait(t);
    expect(api.asked.last['wheel'], 'all', reason: 'opening a line does not change what the wheel means');
    await _tap(t, 'maker-line-margin');
    expect(api.asked.last['wheel'], 'l1-2');
    expect(_words(t, 'maker-about'), 'Only underlay, 31.0%');
    await _tap(t, 'margin-plus');
    final sent = _maps(api.asked.last['lines']).single;
    expect(sent['marginPercent'], 31.0);
    expect(_maps(sent['companions']).single['marginPercent'], 32.0);
    expect(_words(t, 'maker-said-words'), startsWith('Underlay at 32.0%.'));
    await _tap(t, 'maker-wheel-done');
    expect(api.asked.last['wheel'], 'all');
  });

  testWidgets('the wheel is there until a margin is said, folds into what is kept, and opens for the quote or for one line', (t) async {
    final api = _Api();
    await _open(t, api);
    await _laminate(t);
    expect(_words(t, 'maker-about'), 'Turn the wheel to set your margin');
    expect(find.byKey(const Key('maker-wheel-done')), findsNothing, reason: 'it is needed, so it cannot be folded away');
    await _tap(t, 'margin-plus');
    expect(find.byKey(const Key('margin-dial')), findsOneWidget, reason: 'it does not vanish from under the thumb');
    await _tap(t, 'maker-wheel-done');
    expect(find.byKey(const Key('margin-dial')), findsNothing);
    expect(_words(t, 'maker-keep-percent'), 'Keep 31.0%');
    expect(find.text('Change'), findsOneWidget);
    await _tap(t, 'maker-keep');
    expect(_words(t, 'maker-about'), 'The whole quote');
    await _tap(t, 'maker-keep');
    expect(find.byKey(const Key('margin-dial')), findsNothing);
    await _tap(t, 'maker-keeps-l1-2');
    expect(find.byKey(const Key('maker-price')), findsNothing, reason: 'the line is not opened for it');
    expect(_words(t, 'maker-about'), 'Only underlay, 31.0%');
    expect(api.asked.last['wheel'], 'l1-2');
    await _tap(t, 'maker-row-l1');
    expect(api.asked.last['wheel'], 'all', reason: 'another line is being worked on now');
    expect(find.byKey(const Key('margin-dial')), findsNothing);
  });

  testWidgets('on the first quote on a phone the wheel is open, and once folded away it stays so', (t) async {
    final phone = _New()..kept = <String, Object?>{'options': <Object?>[<Object?>[<String, Object?>{'key': 'l1', 'itemId': 1, 'quantityMilli': 40000, 'marginPercent': 35}]]};
    await _open(t, _Api(), phone);
    expect(find.byKey(const Key('margin-dial')), findsOneWidget);
    await _tap(t, 'maker-wheel-done');
    expect(phone.met, isTrue);
    await t.pumpWidget(const SizedBox());
    await _open(t, _Api(), phone);
    expect(find.byKey(const Key('margin-dial')), findsNothing);
    expect(find.byKey(const Key('maker-keep')), findsOneWidget);
  });

  testWidgets('what goes with it can be taken off, and stays off', (t) async {
    final api = _Api();
    await _open(t, api);
    await _laminate(t);
    await _tap(t, 'maker-row-l1-2');
    await _tap(t, 'maker-remove');
    expect(find.byKey(const Key('maker-row-l1-2')), findsNothing);
    await _tap(t, 'margin-plus');
    expect(find.byKey(const Key('maker-row-l1-2')), findsNothing);
  });

  testWidgets('a line in their own words needs a price, a new customer is given on the spot, and one proposal carries the engine\'s own lines', (t) async {
    final api = _Api(), memory = _Memory();
    await _open(t, api, memory);
    await _laminate(t);
    await _tap(t, 'margin-plus');
    await t.enterText(find.byKey(const Key('maker-find')), 'Move the piano');
    await _wait(t);
    await _tap(t, 'maker-as-typed');
    await _tap(t, 'fresh-done');
    expect(_words(t, 'fresh-missing'), contains('what you charge'));
    await _type(t, 'fresh-price', '450');
    await _tap(t, 'fresh-done');
    expect(_words(t, 'maker-next'), 'Choose the customer');
    await _tap(t, 'maker-make');
    await t.enterText(find.byKey(const Key('maker-customer-name')), 'Mrs Botha');
    await t.pump();
    await t.enterText(find.byKey(const Key('maker-customer-phone')), '082 555 0000');
    await _tap(t, 'maker-customer-new');
    await t.pumpAndSettle();
    expect(api.proposed, isEmpty, reason: 'choosing who it is for is one step, approving is the next');
    expect(_words(t, 'maker-next'), 'Check and approve');
    await _tap(t, 'maker-make');
    await t.pumpAndSettle();
    expect(api.proposed.single['capability'], 'quotation.create');
    expect(api.proposed.single['payload'], <String, Object?>{
      'newCustomer': <String, Object?>{'on': 'new', 'name': 'Mrs Botha', 'phone': '082 555 0000', 'email': ''},
      'issuedOn': '2026-12-26',
      'currency': 'ZAR',
      'pricesAre': 'plus_vat',
      'lines': <Object?>[
        <String, Object?>{'description': 'Oak laminate', 'quantityMilli': 1000, 'unit': 'm2', 'unitPriceMinor': 14493},
        <String, Object?>{'description': 'Underlay', 'quantityMilli': 1000, 'unit': 'Roll', 'unitPriceMinor': 7246},
        <String, Object?>{'description': 'Move the piano', 'quantityMilli': 1000, 'unit': null, 'unitPriceMinor': 45000},
      ],
      'lineItems': <Object?>[<String, Object?>{'lineNo': 1, 'itemId': 1}, <String, Object?>{'lineNo': 2, 'itemId': 2}],
      'made': <Object?>[<String, Object?>{'lineNo': 1, 'askedMilli': 1000}, <String, Object?>{'lineNo': 2, 'askedMilli': 1000, 'of': 1}],
    });
    expect(find.byKey(const Key('maker-find')), findsNothing, reason: 'the page is finished with');
    expect(memory.kept, isNull);
  });

  testWidgets('what is half made is there again, and can be started over', (t) async {
    final memory = _Memory(<String, Object?>{'customer': <String, Object?>{'id': 3, 'name': 'Mokoena'}, 'options': <Object?>[<Object?>[<String, Object?>{'key': 'l1', 'itemId': 1, 'quantityMilli': 40000, 'marginPercent': 35}]]});
    await _open(t, _Api(), memory);
    expect(find.text('Mokoena'), findsOneWidget);
    expect(find.byKey(const Key('maker-carried')), findsOneWidget);
    expect(find.byKey(const Key('maker-row-l1')), findsOneWidget);
    await _tap(t, 'maker-over');
    expect(find.byKey(const Key('maker-row-l1')), findsNothing);
    expect(memory.kept, isNull);
  });

  testWidgets('the customer\'s side shows no cost and nothing kept', (t) async {
    await _open(t, _Api());
    await _laminate(t);
    await _tap(t, 'margin-plus');
    expect(find.textContaining('Azura'), findsWidgets);
    await _tap(t, 'maker-customer-sees');
    expect(find.textContaining('Azura'), findsNothing);
    expect(find.textContaining('keeps'), findsNothing);
    expect(find.byKey(const Key('maker-kept')), findsNothing);
    expect(find.byKey(const Key('margin-dial')), findsNothing);
    expect(find.byKey(const Key('maker-total')), findsOneWidget);
  });

  testWidgets('somebody who may not see costs still makes quotes, with no wheel', (t) async {
    await _open(t, _Api()..seesCost = false);
    await _laminate(t);
    expect(find.byKey(const Key('maker-row-l1')), findsOneWidget);
    expect(find.byKey(const Key('margin-dial')), findsNothing);
    expect(find.byKey(const Key('maker-kept')), findsNothing);
  });

  testWidgets('when it cannot be worked out it says so, makes nothing, and tries again', (t) async {
    final api = _Api();
    await _open(t, api);
    await _laminate(t);
    api.down = true;
    await _tap(t, 'margin-plus');
    expect(_words(t, 'maker-problem'), 'It is down.');
    expect(t.widget<FilledButton>(find.byKey(const Key('maker-make'))).onPressed, isNull);
    api.down = false;
    await _tap(t, 'maker-again');
    expect(find.byKey(const Key('maker-problem')), findsNothing);
    expect(t.widget<FilledButton>(find.byKey(const Key('maker-make'))).onPressed, isNotNull);
  });

  testWidgets('New quotation in the quotes room opens the page', (t) async {
    await t.pumpWidget(MaterialApp(home: Scaffold(body: QuotesRoom(api: _Api()))));
    await _wait(t);
    await t.tap(find.byKey(const Key('quotes-add')));
    await t.pumpAndSettle();
    expect(find.byKey(const Key('maker-who')), findsOneWidget);
  });

  testWidgets('a product with no price sends the red button to that line first', (t) async {
    await _open(t, _Api());
    await _laminate(t);
    expect(_words(t, 'maker-next'), 'Give it a price');
    await _tap(t, 'maker-make');
    expect(find.byKey(const Key('maker-price')), findsOneWidget, reason: 'the line is open at its price');
    expect(_words(t, 'maker-problem'), 'Type a price for Oak laminate, or turn the wheel.');
  });

  testWidgets('a line says what it became and what came with it, and one tap takes it back', (t) async {
    final api = _Api()..cutting = true;
    await _open(t, api);
    await _type(t, 'maker-find', 'oak');
    await _tap(t, 'maker-found-1');
    await _type(t, 'fresh-much', '40');
    await _type(t, 'fresh-price', '150');
    await _tap(t, 'fresh-done');
    expect(_words(t, 'maker-said-words'), 'Oak laminate: 40 m² plus 4 for cutting, R6,600.00. 1 roll of underlay came with it.');
    expect(find.text('40 measured + 4 for cutting'), findsOneWidget);
    await _tap(t, 'maker-row-l1');
    await _type(t, 'maker-quantity', '50');
    await _tap(t, 'maker-done');
    expect(find.byKey(const Key('maker-quantity')), findsNothing);
    expect(_words(t, 'maker-said-words'), 'Oak laminate: 50 m² plus 5 for cutting, R8,250.00.');
    await _tap(t, 'maker-undo');
    expect(find.text('40 measured + 4 for cutting'), findsOneWidget);
    await _tap(t, 'maker-row-l1');
    await _tap(t, 'maker-remove');
    expect(find.byKey(const Key('maker-row-l1')), findsNothing);
    expect(_words(t, 'maker-said-words'), 'Oak laminate removed.');
    // read, it makes way for the lines, and the way back stays
    await t.pump(const Duration(seconds: 9));
    expect(find.byKey(const Key('maker-said-words')), findsNothing);
    await _tap(t, 'maker-undo');
    expect(find.byKey(const Key('maker-row-l1')), findsOneWidget);
  });

  testWidgets('the next thing sold by the same measure is offered at the same amount', (t) async {
    final api = _Api();
    await _open(t, api);
    await _laminate(t, '40');
    await _type(t, 'maker-find', 'oak');
    await _tap(t, 'maker-found-1');
    expect(find.text('40 m², like the line above'), findsOneWidget);
    await _tap(t, 'fresh-same');
    expect(_maps(api.asked.last['lines']).map((l) => l['quantityMilli']), <int>[40000, 40000]);
  });

  testWidgets('VAT is one tap beside the total, on or off for this quote', (t) async {
    final api = _Api();
    await _open(t, api);
    await _laminate(t);
    await _tap(t, 'margin-plus');
    expect(find.text('Total with VAT'), findsOneWidget);
    await _tap(t, 'maker-vat');
    expect(api.asked.last['pricesAre'], 'no_vat');
    expect(find.text('Total, no VAT'), findsOneWidget);
    expect(_words(t, 'maker-said-words'), startsWith('No VAT on this quote.'));
    await _tap(t, 'maker-undo');
    expect(api.asked.last.containsKey('pricesAre'), isFalse);
  });

  testWidgets('a business that has not said whether it is registered is asked, and nothing is assumed', (t) async {
    final api = _Api()..vat = null;
    await _open(t, api, _Memory(<String, Object?>{'customer': <String, Object?>{'id': 3, 'name': 'Mokoena'}, 'options': <Object?>[<Object?>[<String, Object?>{'key': 'l1', 'itemId': 1, 'quantityMilli': 40000, 'marginPercent': 35}]]}));
    expect(_words(t, 'maker-next'), 'Say if VAT is added');
    expect(find.byKey(const Key('maker-vat')), findsNothing);
    await _tap(t, 'maker-plus_vat');
    expect(_words(t, 'maker-next'), 'Check and approve');
  });

  testWidgets('the red button leads all the way: approve, send, a change, send again, accepted', (t) async {
    t.binding.defaultBinaryMessenger.setMockMethodCallHandler(SystemChannels.platform, (c) async => null);
    addTearDown(() => t.binding.defaultBinaryMessenger.setMockMethodCallHandler(SystemChannels.platform, null));
    final api = _Books(), memory = _Memory(<String, Object?>{'customer': <String, Object?>{'id': 3, 'name': 'Mokoena'}, 'options': <Object?>[<Object?>[<String, Object?>{'key': 'l1', 'itemId': 1, 'quantityMilli': 40000, 'marginPercent': 35}]]});
    await _open(t, api, memory);
    await _tap(t, 'maker-make');
    await t.pumpAndSettle();
    expect(_words(t, 'here-total'), 'R6,923.10', reason: 'the total is in view beside Approve, however long the card');
    await _tap(t, 'here-approve');
    await t.pumpAndSettle();
    expect(find.byKey(const Key('maker-who')), findsOneWidget, reason: 'the page stays and carries on');
    expect(memory.kept, isNull);
    expect(_words(t, 'maker-stage-1'), 'Approved');
    expect(_words(t, 'maker-next'), 'Send to Mokoena');
    expect(_words(t, 'maker-said-words'), 'Approved. Next: send to Mokoena.');

    await _tap(t, 'maker-make');
    await t.pumpAndSettle();
    expect(api.readAt.last, contains('document%2F21'));
    await t.tapAt(const Offset(10, 10));   // put away without sending
    await t.pumpAndSettle();
    expect(_words(t, 'maker-next'), 'Send to Mokoena', reason: 'a link that went nowhere is not sent');
    await _tap(t, 'maker-make');
    await t.pumpAndSettle();
    await _tap(t, 'share-copy');
    await t.pumpAndSettle();
    expect(_words(t, 'maker-said-words'), 'Link copied. Paste it into a message.');
    expect(_words(t, 'maker-stage-2'), 'Sent');
    expect(_words(t, 'maker-next'), 'Mark it accepted');
    expect(find.byKey(const Key('maker-send-again')), findsOneWidget);

    await _tap(t, 'maker-row-l1');
    await _type(t, 'maker-quantity', '60');
    await _tap(t, 'maker-done');
    expect(_words(t, 'maker-stage-1'), 'Changed');
    expect(_words(t, 'maker-next'), 'Check the changes');
    await _tap(t, 'maker-make');
    await t.pumpAndSettle();
    expect(api.proposed.last['capability'], 'quotation.revise');
    final sent = (api.proposed.last['payload']! as Map).cast<String, Object?>();
    expect(sent['quotationId'], 21);
    expect(sent['pricesAre'], 'plus_vat');
    expect(sent['issuedOn'], '2026-12-20');
    expect(_maps(sent['lines']).first['quantityMilli'], 60000);
    expect(_maps(sent['lines']).first['unitPriceMinor'], 15385, reason: 'what the customer was quoted a metre does not move');
    expect(sent.containsKey('partyId'), isFalse);
    expect(sent.containsKey('validUntil') || sent.containsKey('reference'), isFalse, reason: 'what was not touched is not spoken of');
    await _tap(t, 'here-approve');
    await t.pumpAndSettle();
    expect(_words(t, 'maker-next'), 'Send the new one');

    await _tap(t, 'maker-make');
    await t.pumpAndSettle();
    await _tap(t, 'share-copy');
    await t.pumpAndSettle();
    await _tap(t, 'maker-make');
    await t.pumpAndSettle();
    expect(api.proposed.last['capability'], 'quotation.accept');
    expect(api.proposed.last['payload'], <String, Object?>{'quotationId': 22});
    await _tap(t, 'here-approve');
    await t.pumpAndSettle();
    expect(_words(t, 'maker-stage-2'), 'Accepted');
    expect(find.byKey(const Key('maker-find')), findsNothing, reason: 'an accepted quote is final');
    expect(find.byKey(const Key('maker-vat')), findsNothing);
  });

  testWidgets('the deposit is asked for on the quote, once, and the next quote starts with it', (t) async {
    final api = _Api(), memory = _Memory(<String, Object?>{'customer': <String, Object?>{'id': 3, 'name': 'Mokoena'}, 'options': <Object?>[<Object?>[<String, Object?>{'key': 'l1', 'itemId': 1, 'quantityMilli': 40000, 'marginPercent': 35}]]});
    await _open(t, api, memory);
    expect(find.byKey(const Key('maker-deposit')), findsNothing, reason: 'nobody asked for one, so none is put on');
    await _tap(t, 'maker-deposit-ask');
    expect(api.asked.last['depositPercent'], 80);
    expect(_words(t, 'maker-deposit'), 'Deposit 80%: R4,984.73 to start, R1,246.19 when the work is done');
    await _tap(t, 'yes-less');
    expect(api.asked.last['depositPercent'], 75);
    await _tap(t, 'maker-deposit-change');
    expect(find.byKey(const Key('yes-percent')), findsNothing);
    await _tap(t, 'maker-make');
    expect((api.proposed.last['payload']! as Map)['depositPercent'], 75);
  });

  testWidgets('a deposit the last quote asked for is on the next one, and can be taken off', (t) async {
    final api = _Api()..lastDeposit = 80, memory = _Memory(<String, Object?>{'customer': <String, Object?>{'id': 3, 'name': 'Mokoena'}, 'options': <Object?>[<Object?>[<String, Object?>{'key': 'l1', 'itemId': 1, 'quantityMilli': 40000, 'marginPercent': 35}]]});
    await _open(t, api, memory);
    expect(_words(t, 'maker-deposit'), startsWith('Deposit 80%'));
    await _tap(t, 'maker-customer-sees');
    expect(_words(t, 'maker-deposit'), startsWith('Deposit 80%'), reason: 'the customer reads it before saying yes');
    expect(find.byKey(const Key('maker-deposit-change')), findsNothing);
    await _tap(t, 'maker-customer-sees');
    await _tap(t, 'maker-deposit-change');
    await _tap(t, 'maker-deposit-none');
    expect(find.byKey(const Key('maker-deposit')), findsNothing);
    await _tap(t, 'maker-make');
    expect((api.proposed.last['payload']! as Map)['depositPercent'], 0, reason: 'none was said, so none is what is remembered');
  });

  testWidgets('a made quote opens as it was made, and is not left with changes by accident', (t) async {
    final api = _Books(_Books.quote()), memory = _Memory();
    await _open(t, api, memory, 21);
    expect(find.text('Mokoena'), findsOneWidget);
    expect(_maps(api.asked.last['lines']).single['quantityMilli'], 40000);
    expect(find.byKey(const Key('maker-over')), findsNothing);
    await _tap(t, 'maker-row-l1');
    await _type(t, 'maker-quantity', '45');
    await _tap(t, 'maker-done');
    expect(memory.kept, isNull, reason: 'a change to a made quote never takes the place of the one being made');
    await t.tap(find.text('Quotes'));
    await t.pumpAndSettle();
    expect(find.text('Leave without these changes?'), findsOneWidget);
    await t.tap(find.byKey(const Key('maker-stay')));
    await t.pumpAndSettle();
    expect(find.byKey(const Key('maker-who')), findsOneWidget);
    await _tap(t, 'maker-undo');
    expect(_words(t, 'maker-next'), 'Send to Mokoena', reason: 'put back, nothing differs from what was approved');
    await t.tap(find.text('Quotes'));
    await t.pumpAndSettle();
    expect(find.byKey(const Key('maker-who')), findsNothing);
  });

  testWidgets('a quote that cannot be worked on here says why, and can still be looked at', (t) async {
    await _open(t, _Books()..refuse = 'The lines do not all carry the same VAT.', null, 21);
    expect(_words(t, 'maker-shut'), 'The lines do not all carry the same VAT.');
    expect(find.byKey(const Key('maker-look')), findsOneWidget);
    expect(find.byKey(const Key('maker-make')), findsNothing);
  });

  test('a made quote with a line that cannot be read is not opened short', () {
    final q = _Books.quote();
    (q['lines']! as List).add(<String, Object?>{'key': 'l2'});
    expect(parseReopened(200, <String, Object?>{'result': q}), isNull);
  });

  test('a long product name is short in a message', () {
    expect(shortName('Click vinyl plank, natural weathered oak, 5 mm'), 'Click vinyl plank');
    expect(shortName('Underlay'), 'Underlay');
  });

  test('quantities read the way people write them', () {
    expect(howMuch(45600, 'm2'), '45.6 m²');
    expect(howMuch(1000, 'Roll'), '1 roll');
    expect(howMuch(3000, 'Box'), '3 boxes');
    expect(howMuch(2000, 'each'), '2');
    expect(howMuch(2000, null), '2');
    expect(percentWords(-3.2), 'loses 3.2%');
  });

  test('a line that cannot be read spoils the whole answer rather than going missing', () {
    expect(parseDraft(200, <String, Object?>{'result': <String, Object?>{'lines': <Object?>[<String, Object?>{'key': 'a'}], 'totals': <String, Object?>{'netMinor': 1}}}), isNull);
  });
}
