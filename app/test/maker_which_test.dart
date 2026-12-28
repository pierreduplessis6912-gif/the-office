// "Which vinyl?" (features/quoting/maker_row.dart): several products that fit are asked about by name; one that was only guessed is asked as a guess, and can be turned down.
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:the_office/data/quote_draft.dart';
import 'package:the_office/features/quoting/maker_row.dart';

void main() {
  testWidgets('one is a guess, several are a question', (t) async {
    final chosen = <int?>[];
    Future<void> show(List<DraftWhich> which) => t.pumpWidget(MaterialApp(home: Scaffold(body: MakerWhich(name: 'Tides wingy', which: which, onChoose: (w) => chosen.add(w?.itemId)))));
    const click = (itemId: 5, name: 'Tides Wenge vinyl click'), glued = (itemId: 6, name: 'Tides Wenge vinyl stick-down');
    await show(<DraftWhich>[click]);
    expect(find.text('Did you mean this one?'), findsOneWidget);
    await t.tap(find.byKey(const Key('which-as-said')));
    await t.tap(find.byKey(const Key('which-5')));
    expect(chosen, <int?>[null, 5]);
    await show(<DraftWhich>[click, glued]);
    expect(find.text('Which tides wingy?'), findsOneWidget);
  });
}
