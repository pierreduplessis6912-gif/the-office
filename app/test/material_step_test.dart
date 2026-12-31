// The material step after a yes (lib/features/quoting/material_card.dart). Pinned: it waits for the deposit but can be done sooner; who supplies it and VAT are asked before anything can be ordered; what was chosen is what is sent; what nobody prices is left out and said; the orders are then sent one by one, and one that was looked at does not hold up the job.
import 'package:flutter/material.dart' hide Material;
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:the_office/data/after_yes.dart';
import 'package:the_office/data/approvable.dart';
import 'package:the_office/data/material.dart';
import 'package:the_office/engine/engine_api.dart';
import 'package:the_office/engine/engine_fixtures.dart';
import 'package:the_office/features/quoting/after_yes_page.dart';

EngineResponse _ok(Object? result) => EngineResponse(200, <String, Object?>{'status': 'ok', 'result': result});

class _Api extends FixtureEngineApi implements AfterYesApi, MaterialApi, PendingOne {
  _Api({this.owed = 0, this.may = true}) : super(engineResponsesFrom(engineFixtureJson));
  int owed;
  final bool may;
  bool ordered = false;
  final Set<int> locals = <int>{};

  @override
  Future<EngineResponse> quoteLocal(int quotationId, int itemId, bool local) async {
    local ? locals.add(itemId) : locals.remove(itemId);
    return _ok(<String, Object?>{'eventId': 1});
  }
  final List<Map<String, Object?>> asked = <Map<String, Object?>>[], proposed = <Map<String, Object?>>[];

  @override
  Future<EngineResponse> quoteNext(int quotationId, {int? percent, int? amountMinor}) async => _ok(<String, Object?>{
        'quotation': <String, Object?>{'id': 14, 'number': 13, 'status': 'accepted', 'customerId': 3, 'customer': 'Naidoo', 'what': 'Vinyl', 'grossMinor': 1000000},
        'percent': 80,
        'leftMinor': 200000,
        'started': true,
        'invoices': <Object?>[<String, Object?>{'id': 60, 'number': 55, 'part': 'deposit', 'grossMinor': 800000, 'outstandingMinor': owed, 'credited': false, 'sent': true, 'opened': true}],
        'suggested': <String, Object?>{'description': 'Vinyl', 'siteAddress': ''},
        'people': <Object?>[],
        'may': <String, Object?>{'invoice': true, 'job': true},
      });

  @override
  Future<EngineResponse> quoteMaterial(int quotationId, Map<String, Object?> say) async {
    asked.add(say);
    if (!may) return const EngineResponse(403, <String, Object?>{'error': 'not available for your role'});
    final choose = <int, Map<String, Object?>>{for (final c in (say['choose'] as List<Object?>? ?? const <Object?>[])) (c! as Map)['itemId'] as int: (c as Map).cast<String, Object?>()};
    Map<String, Object?> row(int id, String name, {int keep = 0, int count = 0, int? supplier, String? asks, int kept = 0, int coming = 0}) {
      final q = choose[id]?['quantityMilli'] as int?, off = choose[id]?['off'] == true, n = q == null ? count : (q / 2215).ceil();
      return <String, Object?>{'local': locals.contains(id), if (coming > 0 || count > 0) 'lack': <String, Object?>{'quantityMilli': 4430, 'pack': <String, Object?>{'name': 'Box', 'holdsMilli': 2215}}, 'itemId': id, 'name': name, 'unit': 'm2', 'neededMilli': 44300, 'usedMilli': 0, 'keptMilli': kept, 'comingMilli': coming, 'keepMilli': off ? 0 : keep, 'off': off, 'asks': off ? null : asks, 'buy': supplier == null || off ? null : <String, Object?>{'supplierId': supplier, 'supplier': supplier == 5 ? 'Mill Floors' : 'Glue Co', 'unit': 'm2', 'quantityMilli': n * 2215, 'pack': <String, Object?>{'name': 'Box', 'count': n, 'holdsMilli': 2215}, 'netMinor': n * 44300}, 'from': id == 2 ? <Object?>[<String, Object?>{'supplierId': 5, 'supplier': 'Mill Floors', 'netMinor': 45000}, <String, Object?>{'supplierId': 6, 'supplier': 'Glue Co', 'netMinor': 54000}] : <Object?>[]};
    }

    if (ordered) {
      return _ok(<String, Object?>{'rows': <Object?>[row(1, 'Oak vinyl', kept: 6860, coming: 37655)], 'vat': true, 'orders': <Object?>[], 'made': <Object?>[for (final (i, s) in <String>['Mill Floors', 'Glue Co'].indexed) <String, Object?>{'id': 70 + i, 'number': 8 + i, 'supplier': s, 'status': 'open', 'grossMinor': 866065, 'sent': false}], 'ready': true, 'may': true});
    }
    final glue = choose[2]?['supplierId'] as int?, vat = say['vat'] as bool?;
    return _ok(<String, Object?>{
      'rows': <Object?>[row(1, 'Oak vinyl', keep: 6860, count: 17, supplier: 5), row(2, 'Glue', count: 3, supplier: glue, asks: glue == null ? 'who' : null), row(3, 'Trim', asks: 'price')],
      'vat': vat,
      'orders': <Object?>[<String, Object?>{'netMinor': 753100, 'taxMinor': vat == true ? 112965 : 0}, if (glue == 6) <String, Object?>{'netMinor': 100000, 'taxMinor': 0}],
      'made': <Object?>[],
      'ready': false,
      'may': true,
    });
  }

  @override
  Future<EngineResponse> propose(String capability, Map<String, Object?> payload, String transcript) async {
    proposed.add(<String, Object?>{'capability': capability, 'payload': payload});
    return const EngineResponse(200, <String, Object?>{'status': 'held', 'actionId': 7, 'message': 'Waiting for approval.'});
  }

  @override
  Future<EngineResponse> pendingOne(int actionId) async => EngineResponse(200, <String, Object?>{
        'pending': <Object?>[
          <String, Object?>{'id': actionId, 'type': 'engine.x', 'payload': '{}', 'source_transcript': 'x', 'card': <String, Object?>{'title': 'A card', 'lines': <Object?>[<String, Object?>{'label': 'Total', 'value': 'R1.00'}]}},
        ],
      });

  @override
  Future<EngineResponse> confirm(int actionId) async {
    ordered = true;
    return const EngineResponse(200, <String, Object?>{'status': 'confirmed', 'outcome': <String, Object?>{'documentId': 70}});
  }

  @override
  Future<EngineResponse> read(String path) async {
    if (!path.startsWith('/engine/export/share')) return super.read(path);
    return _ok(<String, Object?>{'title': 'Order #8', 'to': 'Mill Floors', 'businessName': 'X', 'expiresInSeconds': 5184000});
  }
}

Future<void> _open(WidgetTester t, _Api api) async {
  t.view.physicalSize = const Size(400, 1600);
  t.view.devicePixelRatio = 1;
  addTearDown(t.view.reset);
  t.binding.defaultBinaryMessenger.setMockMethodCallHandler(SystemChannels.platform, (c) async => null);
  addTearDown(() => t.binding.defaultBinaryMessenger.setMockMethodCallHandler(SystemChannels.platform, null));
  await t.pumpWidget(MaterialApp(home: AfterYesPage(api: api, quotationId: 13)));
  await t.pumpAndSettle();
}

Future<void> _tap(WidgetTester t, String key) async {
  await t.ensureVisible(find.byKey(Key(key)));
  await t.pumpAndSettle();
  await t.tap(find.byKey(Key(key)));
  await t.pumpAndSettle();
}

/// Opens a step it is not at.
Future<void> _unfold(WidgetTester t, String step) => _tap(t, 'step-$step');

String _words(WidgetTester t, String key) => t.widget<Text>(find.byKey(Key(key))).data!;

void main() {
  testWidgets('what is ordered can be got locally instead, with a list to send, and taken back', (t) async {
    final api = _Api()..ordered = true;
    await _open(t, api);
    if (find.byKey(const Key('step-material')).evaluate().isNotEmpty) await _unfold(t, 'material');
    expect(find.text('Get it locally'), findsOneWidget);
    expect(find.byKey(const Key('yes-shopping')), findsNothing);
    await _tap(t, 'yes-local-1');
    expect(_words(t, 'yes-need-words-1'), '2 boxes, 4.43 m² to get locally. It is still on order too');
    expect(find.text('Send the shopping list'), findsOneWidget);
    expect(find.text('Got it'), findsNothing, reason: 'no job yet to put it on');
    expect(find.textContaining('Once the job is planned'), findsOneWidget);
    await _tap(t, 'yes-local-1');
    expect((api.locals.length, find.byKey(const Key('yes-shopping')).evaluate().length), (0, 0));
  });

  testWidgets('who supplies it and VAT are asked, then it is ordered and each order is sent', (t) async {
    final api = _Api();
    await _open(t, api);
    expect(_words(t, 'yes-need-words-1'), '6.86 m² from your stock, 17 boxes from Mill Floors');
    expect(_words(t, 'yes-need-words-2'), 'Who supplies it?');
    expect(_words(t, 'yes-need-words-3'), 'No supplier has a price for it, so order it by hand');
    expect(_words(t, 'yes-next'), 'Choose a supplier');
    await _tap(t, 'yes-go');
    await _tap(t, 'yes-from-2-6');
    expect(_words(t, 'yes-next'), 'Say if VAT is added');
    await _tap(t, 'yes-go');
    expect(api.proposed, isEmpty, reason: 'the button only leads to the question');
    await _tap(t, 'yes-vat-on');
    expect(_words(t, 'yes-material-total'), 'R9,660.65 with VAT, 2 orders');
    await _tap(t, 'yes-need-1');
    await _tap(t, 'yes-need-more-1');
    expect(_words(t, 'yes-need-amount-1'), '18 boxes');
    await _tap(t, 'yes-need-less-1');
    expect(_words(t, 'yes-need-amount-1'), '17 boxes');
    expect(_words(t, 'yes-next'), 'Make the 2 orders');
    await _tap(t, 'yes-go');
    final p = api.proposed.single['payload']! as Map<String, Object?>, choose = (p['choose']! as List<Object?>).cast<Map<String, Object?>>();
    expect(api.proposed.single['capability'], 'quotation.order');
    expect(p['vat'], isTrue);
    expect(choose.firstWhere((c) => c['itemId'] == 2)['supplierId'], 6);
    expect(choose.firstWhere((c) => c['itemId'] == 3)['off'], isTrue, reason: 'what nobody prices is not in it');
    await _tap(t, 'here-approve');

    expect(_words(t, 'yes-order-70'), 'Not sent yet');
    expect(_words(t, 'yes-next'), 'Send order #8');
    await _tap(t, 'yes-go');
    await t.tapAt(const Offset(20, 40));
    await t.pumpAndSettle();
    expect(_words(t, 'yes-next'), 'Send order #9');
    await _tap(t, 'yes-go');
    await t.tapAt(const Offset(20, 40));
    await t.pumpAndSettle();
    expect(_words(t, 'yes-next'), 'Plan the job', reason: 'some suppliers are phoned');
  });

  testWidgets('it waits for the deposit, and can be ordered sooner or passed by', (t) async {
    final api = _Api(owed: 800000);
    await _open(t, api);
    expect(_words(t, 'yes-next'), 'Plan the job');
    expect(_words(t, 'step-note-material'), 'After the deposit');
    await _unfold(t, 'material');
    expect(find.byKey(const Key('yes-material-waits')), findsOneWidget);
    await _tap(t, 'yes-need-2');
    await _tap(t, 'yes-need-off-2');
    expect(_words(t, 'yes-need-words-2'), 'Left out');
    await _tap(t, 'yes-vat-off');
    await _tap(t, 'yes-material-now');
    expect((api.proposed.single['payload']! as Map)['vat'], isFalse);
    await _tap(t, 'here-later');
    await _tap(t, 'yes-material-skip');
    expect(find.byKey(const Key('yes-material-now')), findsNothing);
    await _tap(t, 'yes-material-after-all');
    expect(find.byKey(const Key('yes-material-now')), findsOneWidget);
  });

  testWidgets('somebody who may not buy sees nothing of it', (t) async {
    await _open(t, _Api(may: false));
    expect(find.text('Material'), findsNothing);
    expect(_words(t, 'yes-next'), 'Plan the job');
  });

  test('an answer that cannot be read is nothing, never a guess', () {
    expect(parseMaterial(404, <String, Object?>{'message': 'x'}), isNull);
    expect(parseMaterial(200, <String, Object?>{'result': <String, Object?>{'rows': <Object?>[<String, Object?>{'name': 'x'}]}}), isNull);
  });
}
