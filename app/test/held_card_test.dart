// The approval card as the engine worded it (lib/data/held_card.dart) and the page that draws it. Pinned: the engine's title and every line are shown as sent; a card that cannot be read whole is not used; without a card, what the app cannot
// draw is said, not left out. Recorded client, no network.
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:the_office/engine/assistant_model.dart';
import 'package:the_office/engine/engine_api.dart';
import 'package:the_office/engine/engine_fixtures.dart';
import 'package:the_office/features/orb_loop/approvals_page.dart';

const Map<String, Object?> _order = <String, Object?>{
  'id': 4,
  'type': 'engine.purchase_order.create',
  'payload': '{"supplierId":2,"lines":[{"description":"Oak laminate"}]}',
  'source_transcript': 'Order oak laminate from Azura',
  'card': <String, Object?>{
    'title': 'Order from a supplier',
    'lines': <Object?>[
      <String, Object?>{'label': 'Supplier', 'value': 'Azura'},
      <String, Object?>{'label': 'Oak laminate', 'value': '40 m2 at R189.00'},
      <String, Object?>{'label': 'Total', 'value': 'R8,694.00'},
    ],
  },
};

class _Api extends FixtureEngineApi {
  _Api() : super(const <String, EngineResponse>{});
  @override
  Future<EngineResponse> pending() async => const EngineResponse(200, <String, Object?>{'pending': <Object?>[_order]});
}

void main() {
  test('the engine\'s title and lines are used as sent', () {
    final h = parseHeld(200, const <String, Object?>{'pending': <Object?>[_order]}, 4)!;
    expect(heldHeading(h), 'Order from a supplier');
    expect(heldLines(h).map((l) => '${l.label}: ${l.value}').toList(), <String>['Supplier: Azura', 'Oak laminate: 40 m2 at R189.00', 'Total: R8,694.00']);
  });

  test('a card that cannot be read whole is not used', () {
    expect(parseHeldCard(null), isNull);
    expect(parseHeldCard(const <String, Object?>{'title': 'Order', 'lines': <Object?>[<String, Object?>{'label': 'Total'}]}), isNull);
  });

  test('without a card, a part the app cannot draw is said', () {
    const h = HeldAction(id: 4, type: 'engine.purchase_order.create', transcript: '', payload: <String, Object?>{'reference': 'Q-7', 'lines': <Object?>[1]});
    expect(heldLines(h).map((l) => l.label).toList(), <String>['Reference', 'Not shown here']);
    const plain = HeldAction(id: 5, type: 'engine.stock.release', transcript: '', payload: <String, Object?>{'reason': 'lapsed', 'basedOn': <String, Object?>{'x': 1}});
    expect(heldLines(plain).map((l) => l.label).toList(), <String>['Reason']);
  });

  testWidgets('the approval page shows every line of an order', (tester) async {
    await tester.pumpWidget(MaterialApp(home: ApprovalsPage(api: _Api())));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 100));
    expect(find.text('Order from a supplier'), findsOneWidget);
    expect(find.text('40 m2 at R189.00'), findsOneWidget);
    expect(find.text('R8,694.00'), findsOneWidget);
    expect(find.byKey(const Key('approve')), findsOneWidget);
  });
}
