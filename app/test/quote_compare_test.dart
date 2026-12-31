// The quote workspace (lib/features/quoting/quote_workspace_page.dart) and its parser (parseQuoteCompare). Pinned: the original and one option show the engine's own figures (price, cost, what it keeps, the difference);
// an option that cannot be shown says why; an option with an unpriced line cannot be taken; taking one sends a held proposal (quotation.take_option) and says it is waiting for approval; an unreadable answer says so.
// Recorded client, no network.
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:the_office/core/page_scope.dart';
import 'package:the_office/data/quote_compare.dart';
import 'package:the_office/data/stock.dart';
import 'package:the_office/engine/engine_api.dart';
import 'package:the_office/engine/engine_fixtures.dart';
import 'package:the_office/features/quoting/quote_workspace_page.dart';

class _CompareApi extends FixtureEngineApi implements QuoteCompareApi, StockApi {
  final EngineResponse answer;
  final List<String> sentCaps = <String>[];
  Object? lastPayload;
  _CompareApi(Map<String, EngineResponse> fixtures, this.answer) : super(fixtures);
  final List<String> made = <String>[];
  final List<int> dropped = <int>[];
  final List<double> margins = <double>[];
  final List<double> previews = <double>[];
  final List<double> reprices = <double>[];
  int repricedLines = 3;
  EngineResponse? repriceRefusal;
  @override
  Future<EngineResponse> quoteCompare(int quotationId) async {
    reads++;
    return answer;
  }
  int reads = 0;
  final List<Map<String, Object?>?> scopes = <Map<String, Object?>?>[];
  @override
  Future<EngineResponse> interpret(String text, {Map<String, Object?>? scope, String? previous}) async {
    scopes.add(scope);
    return const EngineResponse(200, <String, Object?>{'status': 'ok', 'understood': <String, Object?>{'capability': 'quotes.compare', 'interpreter': 'model'}, 'result': <String, Object?>{}});
  }
  @override
  Future<EngineResponse> addQuoteOption({required int quotationId, required int fromItemId, required int toItemId, String? unit, String? name}) async {
    made.add('$fromItemId>$toItemId');
    return const EngineResponse(200, <String, Object?>{'status': 'ok', 'result': <String, Object?>{}});
  }
  @override
  Future<EngineResponse> previewQuoteMargin({required int quotationId, required int scenarioId, required double marginPercent}) async {
    previews.add(marginPercent);
    return answer;
  }
  @override
  Future<EngineResponse> setQuoteMargin({required int scenarioId, required double marginPercent}) async {
    margins.add(marginPercent);
    return const EngineResponse(200, <String, Object?>{'status': 'ok', 'result': <String, Object?>{}});
  }
  @override
  Future<EngineResponse> previewQuoteReprice({required int quotationId, required double marginPercent}) async {
    reprices.add(marginPercent);
    if (repriceRefusal != null) return repriceRefusal!;
    return EngineResponse(200, <String, Object?>{
      'status': 'ok',
      'result': <String, Object?>{
        'quotationId': quotationId,
        'options': <Object?>[_original],
        'repriced': <String, Object?>{
          'marginPercent': marginPercent,
          'lines': <Object?>[],
          'totals': _totals(1000000, 520000, marginPercent, 0),
          'vsOriginal': <String, Object?>{'netMinor': 14000, 'profitMinor': -6000},
          'repricedLines': repricedLines,
          'leftAsIs': 1,
          'note': 'Only lines with a listed cost are repriced; the rest stay as they are.',
        },
      },
    });
  }
  @override
  Future<EngineResponse> dropQuoteOption(int scenarioId) async {
    dropped.add(scenarioId);
    return const EngineResponse(200, <String, Object?>{'status': 'ok', 'result': <String, Object?>{}});
  }
  @override
  Future<EngineResponse> stockItems() async => const EngineResponse(200, <String, Object?>{
        'status': 'ok',
        'result': <String, Object?>{
          'items': <Object?>[
            <String, Object?>{'id': 5, 'sku': 'AZ-1', 'name': 'Azura laminate', 'unit': 'm2', 'quantityMilli': 1000},
            <String, Object?>{'id': 6, 'sku': 'FF-1', 'name': 'Stick-down vinyl', 'unit': 'm2', 'quantityMilli': 2000},
          ],
        },
      });
  @override
  Future<EngineResponse> stockLedger(int itemId) async => const EngineResponse(404, <String, Object?>{});
  @override
  Future<EngineResponse> propose(String capability, Map<String, Object?> payload, String transcript) async {
    sentCaps.add(capability);
    lastPayload = payload;
    return const EngineResponse(200, <String, Object?>{'status': 'held', 'actionId': 7, 'summary': 'Take the option'});
  }
}

Map<String, Object?> _line(String d, int net, int? cost, String source) =>
    <String, Object?>{'description': d, 'quantityMilli': 22000, 'unit': 'm2', 'netMinor': net, 'costMinor': cost, 'source': source, 'itemId': 5};

Map<String, Object?> _totals(int net, int cost, double? margin, int unpriced) =>
    <String, Object?>{'netMinor': net, 'costMinor': cost, 'profitMinor': net - cost, 'marginPercent': margin, 'unpricedLines': unpriced};

EngineResponse _answer(List<Object?> options) => EngineResponse(200, <String, Object?>{
      'status': 'ok',
      'result': <String, Object?>{'quotationId': 3, 'options': options, 'note': 'Costs cover the lines that have a listed cost.'},
    });

final Map<String, Object?> _original = <String, Object?>{'id': 0, 'scenarioId': null, 'label': 'Azura laminate', 'lines': <Object?>[_line('Azura laminate', 986000, 506000, 'original')], 'totals': _totals(986000, 506000, 48.7, 0)};
final Map<String, Object?> _vinyl = <String, Object?>{
  'id': 1,
  'scenarioId': 11,
  'label': 'Stick-down vinyl',
  'marginPercent': 37.2,
  'carriedMarginPercent': 37.2,
  'marginChosen': false,
  'lines': <Object?>[_line('Stick-down vinyl', 1174451, 624319, 'new')],
  'totals': _totals(1174451, 624319, 46.8, 0),
  'vsOriginal': <String, Object?>{'netMinor': 188451, 'profitMinor': 70132},
};

Future<void> _open(WidgetTester tester, EngineApi api) async {
  tester.view.physicalSize = const Size(800, 3200);
  tester.view.devicePixelRatio = 1.0;
  addTearDown(tester.view.reset);
  await tester.pumpWidget(MaterialApp(home: QuoteWorkspacePage(key: UniqueKey(), api: api, quotationId: 3, title: 'Mokoena')));
  await tester.pump(const Duration(milliseconds: 100));
  await tester.pump(const Duration(milliseconds: 100));
}

void main() {
  final fixtures = engineResponsesFrom(engineFixtureJson);

  test('the usual margin of the product swapped in is read when present and null when not', () {
    final withUsual = parseQuoteCompare(200, _answer(<Object?>[_original, <String, Object?>{..._vinyl, 'usualMarginPercent': 41.5}]).body);
    expect(withUsual!.options[1].usualMarginPercent, 41.5);
    final without = parseQuoteCompare(200, _answer(<Object?>[_original, _vinyl]).body);
    expect(without!.options[1].usualMarginPercent, isNull);
  });

  test('the parser reads the original first and says null for an unreadable answer', () {
    final view = parseQuoteCompare(200, _answer(<Object?>[_original, _vinyl]).body);
    expect(view!.options.map((o) => o.scenarioId).toList(), <int>[0, 11]);
    expect(view.options.last.vsNetMinor, 188451);
    expect(view.options.last.canBeTaken, isTrue);
    expect(view.options.first.canBeTaken, isFalse);
    expect(parseQuoteCompare(500, <String, Object?>{'error': 'x'}), isNull);
    expect(parseQuoteCompare(200, 'nonsense'), isNull);
    expect(parseQuoteCompare(200, _answer(<Object?>[]).body), isNull);
  });

  testWidgets('the original and the option show the engine figures and the difference', (tester) async {
    await _open(tester, _CompareApi(fixtures, _answer(<Object?>[_original, _vinyl])));
    expect(find.byKey(const Key('compare-card-0')), findsOneWidget);
    expect(find.byKey(const Key('compare-card-11')), findsOneWidget);
    expect(find.textContaining('9'), findsWidgets);
    expect(find.byKey(const Key('compare-delta')), findsOneWidget);
    expect(find.byKey(const Key('compare-take')), findsOneWidget);
    expect(find.text('In-house only'), findsOneWidget);
  });

  testWidgets('the quote itself is on the page: its price, its cost and margin, each line with its own cost, and a way to the customer copy', (tester) async {
    await _open(tester, _CompareApi(fixtures, _answer(<Object?>[_original, _vinyl])));
    expect(find.byKey(const Key('workspace-quote')), findsOneWidget);
    expect(tester.widget<Text>(find.byKey(const Key('workspace-price'))).data, 'R9,860.00');
    expect(find.text('cost R5,060.00 \u00B7 keeps R4,800.00 \u00B7 48.7%'), findsOneWidget);
    expect(find.byKey(const Key('workspace-customer-copy')), findsOneWidget);
    expect(find.text('Quote'), findsOneWidget);
  });

  testWidgets('a line with no listed cost shows its price only', (tester) async {
    final bare = <String, Object?>{..._original, 'lines': <Object?>[_line('Fitting labour', 450000, null, 'original')], 'totals': _totals(450000, 0, null, 1)};
    await _open(tester, _CompareApi(fixtures, _answer(<Object?>[bare])));
    expect(find.text('Fitting labour'), findsOneWidget);
    expect(find.textContaining('keeps'), findsNothing);
    expect(find.text('before tax'), findsOneWidget);
  });

  testWidgets('taking the option sends a held proposal and says it is waiting for approval', (tester) async {
    final api = _CompareApi(fixtures, _answer(<Object?>[_original, _vinyl]));
    await _open(tester, api);
    await tester.tap(find.byKey(const Key('compare-take')));
    await tester.pump(const Duration(milliseconds: 100));
    await tester.pump(const Duration(milliseconds: 100));
    expect(api.sentCaps, <String>['quotation.take_option']);
    expect((api.lastPayload as Map)['scenarioId'], 11);
    expect(find.byKey(const Key('compare-sent')), findsOneWidget);
  });

  testWidgets('an option with an unpriced line cannot be taken', (tester) async {
    final unpriced = <String, Object?>{..._vinyl, 'totals': _totals(1174451, 624319, 46.8, 2)};
    final api = _CompareApi(fixtures, _answer(<Object?>[_original, unpriced]));
    await _open(tester, api);
    final button = tester.widget<FilledButton>(find.byKey(const Key('compare-take')));
    expect(button.onPressed, isNull);
  });

  testWidgets('an option that cannot be shown says why, and with no options the page says so', (tester) async {
    final gone = <String, Object?>{'id': 1, 'scenarioId': 12, 'label': 'Old option', 'unavailable': 'a product in this option no longer exists'};
    await _open(tester, _CompareApi(fixtures, _answer(<Object?>[_original, gone])));
    expect(find.byKey(const Key('compare-unavailable')), findsOneWidget);
    await _open(tester, _CompareApi(fixtures, _answer(<Object?>[_original])));
    expect(find.byKey(const Key('compare-none')), findsOneWidget);
  });

  testWidgets('an unreadable answer says so', (tester) async {
    await _open(tester, _CompareApi(fixtures, const EngineResponse(500, <String, Object?>{'error': 'x'})));
    expect(find.byKey(const Key('compare-error')), findsOneWidget);
  });

  testWidgets('making an option: pick the product to swap out, then the one to try, and the engine is asked', (tester) async {
    final api = _CompareApi(fixtures, _answer(<Object?>[_original]));
    await _open(tester, api);
    await tester.tap(find.byKey(const Key('compare-make')));
    await tester.pump(const Duration(milliseconds: 200));
    await tester.pump(const Duration(milliseconds: 400));
    expect(find.byKey(const Key('compare-to-6')), findsOneWidget);
    expect(find.byKey(const Key('compare-to-5')), findsNothing);
    await tester.tap(find.byKey(const Key('compare-to-6')));
    await tester.pump(const Duration(milliseconds: 200));
    await tester.pump(const Duration(milliseconds: 400));
    expect(api.made, <String>['5>6']);
  });

  testWidgets('putting an option away asks the engine to drop it', (tester) async {
    final api = _CompareApi(fixtures, _answer(<Object?>[_original, _vinyl]));
    await _open(tester, api);
    await tester.ensureVisible(find.byKey(const Key('compare-drop')));
    await tester.tap(find.byKey(const Key('compare-drop')));
    await tester.pump(const Duration(milliseconds: 100));
    await tester.pump(const Duration(milliseconds: 100));
    expect(api.dropped, <int>[11]);
  });

  testWidgets('the dial shows the margin the option is at and the plus button asks the engine to set one point more', (tester) async {
    final api = _CompareApi(fixtures, _answer(<Object?>[_original, _vinyl]));
    await _open(tester, api);
    expect(find.byKey(const Key('margin-dial')), findsOneWidget);
    expect(tester.widget<Text>(find.byKey(const Key('margin-value'))).data, '37.2%');
    await tester.tap(find.byKey(const Key('margin-plus')));
    await tester.pump(const Duration(milliseconds: 100));
    await tester.pump(const Duration(milliseconds: 100));
    expect(api.margins.length, 1);
    expect(api.margins.first, closeTo(38.2, 0.001));
  });

  testWidgets('while the dial is being turned the engine is asked to preview, and nothing is recorded until it is let go', (tester) async {
    final api = _CompareApi(fixtures, _answer(<Object?>[_original, _vinyl]));
    await _open(tester, api);
    final center = tester.getCenter(find.byKey(const Key('margin-dial')));
    final gesture = await tester.startGesture(center);
    await gesture.moveBy(const Offset(-40, 0));
    await gesture.moveBy(const Offset(-40, 0));
    await tester.pump(const Duration(milliseconds: 400));
    expect(api.previews, isNotEmpty);
    expect(api.margins, isEmpty);
    await gesture.up();
    await tester.pump(const Duration(milliseconds: 100));
    await tester.pump(const Duration(milliseconds: 100));
    expect(api.margins.length, 1);
  });

  testWidgets('the quote page tells the one orb it is a quotation, and reads the quote again after the orb answers', (tester) async {
    final registry = PageScopeRegistry();
    final api = _CompareApi(fixtures, _answer(<Object?>[_original, _vinyl]));
    tester.view.physicalSize = const Size(800, 3200);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.reset);
    await tester.pumpWidget(PageScopeHost(registry: registry, child: MaterialApp(home: QuoteWorkspacePage(key: UniqueKey(), api: api, quotationId: 3, title: 'Mokoena'))));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 100));
    expect(registry.current?.kind, 'quotation');
    expect(registry.current?.id, 3);
    final before = api.reads;
    await registry.current!.ask!('why is there adhesive on this?', null);
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 100));
    expect(api.scopes.single, <String, Object?>{'kind': 'quotation', 'id': 3});
    expect(api.reads, before + 1);
    expect(find.byKey(const Key('compare-mic')), findsNothing);
  });

  testWidgets('lines with no product are listed with the engine\'s suggestions, and a tap proposes the link (held, nothing recorded here)', (tester) async {
    final res = EngineResponse(200, <String, Object?>{
      'status': 'ok',
      'result': <String, Object?>{
        'quotationId': 3,
        'options': <Object?>[_original],
        'note': '',
        'unlinked': <Object?>[
          <String, Object?>{'lineNo': 2, 'description': 'Adhesive', 'unit': 'tub', 'candidates': <Object?>[<String, Object?>{'itemId': 4, 'name': 'Adhesive', 'sku': 'ADH-1'}]},
          <String, Object?>{'lineNo': 4, 'description': 'Fitting labour', 'unit': 'm2', 'candidates': <Object?>[]},
        ],
      },
    });
    final api = _CompareApi(fixtures, res);
    await _open(tester, api);
    expect(find.byKey(const Key('link-panel')), findsOneWidget);
    expect(find.byKey(const Key('link-line-2')), findsOneWidget);
    expect(find.byKey(const Key('link-line-4')), findsOneWidget);
    expect(find.byKey(const Key('link-4-0')), findsNothing);
    await tester.tap(find.byKey(const Key('link-2-4')));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 50));
    expect(api.sentCaps, contains('quotation.link_lines'));
    expect((api.lastPayload as Map)['links'], <Object?>[<String, Object?>{'lineNo': 2, 'itemId': 4}]);
    expect((api.lastPayload as Map)['quotationId'], 3);
  });

  testWidgets('a quote whose lines all name a product shows no link panel', (tester) async {
    await _open(tester, _CompareApi(fixtures, _answer(<Object?>[_original])));
    expect(find.byKey(const Key('link-panel')), findsNothing);
  });

  Finder inPanel(String key) => find.descendant(of: find.byKey(const Key('reprice-panel')), matching: find.byKey(Key(key)));

  testWidgets('the dial on the quote is closed until asked, then starts at the margin the quote is at', (tester) async {
    await _open(tester, _CompareApi(fixtures, _answer(<Object?>[_original])));
    expect(find.byKey(const Key('reprice-panel')), findsNothing);
    await tester.tap(find.byKey(const Key('reprice-open')));
    await tester.pump();
    expect(find.byKey(const Key('reprice-panel')), findsOneWidget);
    expect(tester.widget<Text>(inPanel('margin-value')).data, '48.7%');
  });

  testWidgets('turning the dial on the quote asks the engine what the quote would be and records nothing', (tester) async {
    final api = _CompareApi(fixtures, _answer(<Object?>[_original]));
    await _open(tester, api);
    await tester.tap(find.byKey(const Key('reprice-open')));
    await tester.pump();
    await tester.tap(inPanel('margin-plus'));
    await tester.pump(const Duration(milliseconds: 100));
    await tester.pump(const Duration(milliseconds: 100));
    expect(api.reprices.length, 1);
    expect(api.reprices.first, closeTo(49.7, 0.001));
    expect(tester.widget<Text>(find.byKey(const Key('reprice-figure'))).data, 'R10,000.00');
    expect(tester.widget<Text>(find.byKey(const Key('reprice-delta'))).data, '+R140.00 on the quote, profit \u2212R60.00');
    expect(api.sentCaps, isEmpty);
    expect(api.margins, isEmpty);
  });

  testWidgets('applying the margin sends the held proposal quotation.reprice and says it is waiting for approval', (tester) async {
    final api = _CompareApi(fixtures, _answer(<Object?>[_original]));
    await _open(tester, api);
    await tester.tap(find.byKey(const Key('reprice-open')));
    await tester.pump();
    await tester.tap(inPanel('margin-plus'));
    await tester.pump(const Duration(milliseconds: 100));
    await tester.pump(const Duration(milliseconds: 100));
    await tester.ensureVisible(find.byKey(const Key('reprice-apply')));
    await tester.tap(find.byKey(const Key('reprice-apply')));
    await tester.pump(const Duration(milliseconds: 100));
    await tester.pump(const Duration(milliseconds: 100));
    expect(api.sentCaps, <String>['quotation.reprice']);
    expect((api.lastPayload as Map)['quotationId'], 3);
    expect(((api.lastPayload as Map)['marginPercent'] as num).toDouble(), closeTo(49.7, 0.001));
    expect(find.byKey(const Key('reprice-sent')), findsOneWidget);
  });

  testWidgets('when no line could be repriced the margin cannot be applied', (tester) async {
    final api = _CompareApi(fixtures, _answer(<Object?>[_original]))..repricedLines = 0;
    await _open(tester, api);
    await tester.tap(find.byKey(const Key('reprice-open')));
    await tester.pump();
    await tester.tap(inPanel('margin-plus'));
    await tester.pump(const Duration(milliseconds: 100));
    await tester.pump(const Duration(milliseconds: 100));
    await tester.ensureVisible(find.byKey(const Key('reprice-apply')));
    expect(tester.widget<FilledButton>(find.byKey(const Key('reprice-apply'))).onPressed, isNull);
  });

  testWidgets('a quote with no listed cost says there is no margin to set, and the engine refusing is shown', (tester) async {
    final bare = <String, Object?>{..._original, 'totals': _totals(450000, 0, null, 1)};
    await _open(tester, _CompareApi(fixtures, _answer(<Object?>[bare])));
    await tester.tap(find.byKey(const Key('reprice-open')));
    await tester.pump();
    expect(find.byKey(const Key('reprice-none')), findsOneWidget);
    final refused = _CompareApi(fixtures, _answer(<Object?>[_original]))..repriceRefusal = const EngineResponse(422, <String, Object?>{'error': 'invalid_input', 'message': 'That margin is not allowed.'});
    await _open(tester, refused);
    await tester.tap(find.byKey(const Key('reprice-open')));
    await tester.pump();
    await tester.tap(inPanel('margin-plus'));
    await tester.pump(const Duration(milliseconds: 100));
    await tester.pump(const Duration(milliseconds: 100));
    expect(find.text('That margin is not allowed.'), findsOneWidget);
  });
}
