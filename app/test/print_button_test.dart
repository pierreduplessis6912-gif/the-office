import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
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

Widget _host(Widget child) => MaterialApp(home: Scaffold(body: Center(child: child)));

void main() {
  final fixtures = engineResponsesFrom(engineFixtureJson);

  test('what to print is asked for in one way: a record, or a report with its own parameters', () {
    expect(printAsk(record: 'document/12'), 'record=document%2F12');
    expect(printAsk(report: 'aged_receivables'), 'report=aged_receivables');
    expect(printAsk(report: 'aged_receivables', params: {'asOf': '2026-12-31'}), 'report=aged_receivables&asOf=2026-12-31');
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
}
