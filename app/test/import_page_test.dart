// Adding a list (lib/features/setup/import_page.dart, lib/data/import_preview.dart): the engine's preview is shown (which column was taken for what, which rows will not be added and why), only the rows it accepted are proposed,
// the proposal is ONE held item, and nothing is proposed from a list with nothing to add. Recorded client, no network.
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:the_office/data/import_preview.dart';
import 'package:the_office/engine/engine_api.dart';
import 'package:the_office/features/setup/import_page.dart';

class _IApi extends FixtureEngineApi implements Importer {
  _IApi(this.preview) : super(<String, EngineResponse>{});
  final EngineResponse preview;
  final List<(String, String?, String)> previews = <(String, String?, String)>[];
  final List<(String, Map<String, Object?>)> proposed = <(String, Map<String, Object?>)>[];

  @override
  Future<EngineResponse> previewImport(String entity, String? role, String csv) async {
    previews.add((entity, role, csv));
    return preview;
  }

  @override
  Future<EngineResponse> propose(String capability, Map<String, Object?> payload, String transcript) async {
    proposed.add((capability, payload));
    return const EngineResponse(200, <String, Object?>{'status': 'held', 'actionId': 5, 'message': 'x'});
  }
}

Map<String, Object?> _row(int line, String name) => <String, Object?>{'line': line, 'ok': true, 'row': <String, Object?>{'kind': 'person', 'name': name}};

EngineResponse _preview({List<Object?>? rows, int accepted = 2, int refused = 1, String? problem}) => EngineResponse(200, <String, Object?>{
      'status': 'ok',
      'result': <String, Object?>{
        'headers': [<String, Object?>{'header': 'Customer Name', 'field': 'name'}, <String, Object?>{'header': 'Notes', 'field': null}],
        'rows': rows ?? [_row(2, 'Dube'), _row(3, 'Zola'), <String, Object?>{'line': 4, 'ok': false, 'reason': 'that name is already on record'}],
        'accepted': accepted,
        'refused': refused,
        'truncated': false,
        if (problem != null) 'problem': problem,
      },
    });

Future<_IApi> _show(WidgetTester tester, EngineResponse preview) async {
  final api = _IApi(preview);
  await tester.pumpWidget(MaterialApp(home: Scaffold(body: ImportPage(api: api))));
  await tester.pumpAndSettle();
  return api;
}

void main() {
  test('the preview is read, and only the accepted rows are the ones proposed', () {
    final p = parseImportPreview(200, _preview().body)!;
    expect(p.columns.map((c) => c.field), ['name', null]);
    expect(p.accepted, 2);
    expect(p.acceptedRows.map((r) => r['name']), ['Dube', 'Zola']);
    expect(parseImportPreview(500, null), isNull);
    expect(parseImportPreview(200, <String, Object?>{'result': 'x'}), isNull);
  });

  testWidgets('the list is checked, what was understood is shown, and refused lines say why', (tester) async {
    final api = await _show(tester, _preview());
    await tester.enterText(find.byKey(const Key('import-text')), 'Customer Name,Notes\nDube,x');
    await tester.tap(find.byKey(const Key('import-check')));
    await tester.pumpAndSettle();
    expect(api.previews.single, ('parties', 'customer', 'Customer Name,Notes\nDube,x'));
    expect(find.byKey(const Key('import-col-Customer Name')), findsOneWidget);
    expect(find.text('Customer Name  →  name'), findsOneWidget);
    expect(find.text('Notes  →  not used'), findsOneWidget);
    expect(find.text('2 will be added, 1 will not.'), findsOneWidget);
    expect(find.text('Line 4: that name is already on record'), findsOneWidget);
    expect(api.proposed, isEmpty, reason: 'checking proposes nothing');
  });

  testWidgets('proposing sends ONE held item with exactly the rows shown', (tester) async {
    final api = await _show(tester, _preview());
    await tester.enterText(find.byKey(const Key('import-text')), 'x\ny');
    await tester.tap(find.byKey(const Key('import-check')));
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('import-propose')));
    await tester.pumpAndSettle();
    expect(api.proposed.length, 1);
    expect(api.proposed.single.$1, 'parties.import');
    expect(api.proposed.single.$2['role'], 'customer');
    expect((api.proposed.single.$2['rows'] as List).map((r) => (r as Map)['name']), ['Dube', 'Zola']);
    expect(find.textContaining('Waiting for your approval: add 2 customers'), findsOneWidget);
  });

  testWidgets('suppliers and products go to their own preview and their own proposal', (tester) async {
    final api = await _show(tester, _preview());
    await tester.tap(find.byKey(const Key('import-kind-1')));
    await tester.enterText(find.byKey(const Key('import-text')), 'a\nb');
    await tester.tap(find.byKey(const Key('import-check')));
    await tester.pumpAndSettle();
    expect(api.previews.last.$1, 'parties');
    expect(api.previews.last.$2, 'supplier');
    await tester.tap(find.byKey(const Key('import-kind-2')));
    await tester.pumpAndSettle();
    expect(find.byKey(const Key('import-summary')), findsNothing, reason: 'changing what the list is clears the old preview');
    await tester.enterText(find.byKey(const Key('import-text')), 'a\nb');
    await tester.tap(find.byKey(const Key('import-check')));
    await tester.pumpAndSettle();
    expect(api.previews.last.$1, 'items');
    expect(api.previews.last.$2, isNull);
    await tester.tap(find.byKey(const Key('import-propose')));
    await tester.pumpAndSettle();
    expect(api.proposed.single.$1, 'items.import');
    expect(api.proposed.single.$2.containsKey('role'), isFalse);
  });

  testWidgets('a list the engine cannot read shows its problem and offers nothing to propose', (tester) async {
    final api = await _show(tester, _preview(rows: <Object?>[], accepted: 0, refused: 0, problem: 'I could not find a column for the name. Name the column "Name".'));
    await tester.enterText(find.byKey(const Key('import-text')), 'Phone\n082');
    await tester.tap(find.byKey(const Key('import-check')));
    await tester.pumpAndSettle();
    expect(find.byKey(const Key('import-problem')), findsOneWidget);
    expect(find.byKey(const Key('import-propose')), findsNothing);
    expect(api.proposed, isEmpty);
  });

  testWidgets('a list with nothing to add cannot be proposed, and an empty box checks nothing', (tester) async {
    final api = await _show(tester, _preview(rows: <Object?>[<String, Object?>{'line': 2, 'ok': false, 'reason': 'no name'}], accepted: 0, refused: 1));
    await tester.tap(find.byKey(const Key('import-check')));
    await tester.pumpAndSettle();
    expect(api.previews, isEmpty, reason: 'nothing was typed');
    await tester.enterText(find.byKey(const Key('import-text')), 'Name\n');
    await tester.tap(find.byKey(const Key('import-check')));
    await tester.pumpAndSettle();
    final button = tester.widget<FilledButton>(find.byKey(const Key('import-propose')));
    expect(button.onPressed, isNull);
  });

  testWidgets('a list that could not be read at all says nothing was changed', (tester) async {
    await _show(tester, const EngineResponse(500, null));
    await tester.enterText(find.byKey(const Key('import-text')), 'Name\nA');
    await tester.tap(find.byKey(const Key('import-check')));
    await tester.pumpAndSettle();
    expect(find.byKey(const Key('import-failed')), findsOneWidget);
  });
}
