// Your backup (lib/features/settings/backup_page.dart) and how a page is named in a report. Pinned: when it was last copied, in the phone's own time; what is wrong stands above it; a page that could not be read says so; "Rooms", never "everything".
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:the_office/core/office_theme.dart';
import 'package:the_office/core/page_scope.dart';
import 'package:the_office/engine/engine_api.dart';
import 'package:the_office/features/settings/backup_page.dart';

class _Api extends FixtureEngineApi {
  _Api(this.answer) : super(<String, EngineResponse>{});
  final EngineResponse answer;
  final List<String> asked = <String>[];
  @override
  Future<EngineResponse> read(String path) async {
    asked.add(path);
    return answer;
  }
}

Future<_Api> show(WidgetTester t, EngineResponse r) async {
  final api = _Api(r);
  await t.pumpWidget(MaterialApp(theme: officeTheme(), home: Scaffold(body: BackupPage(api: api))));
  await t.pumpAndSettle();
  return api;
}

EngineResponse ok({String? last, int kept = 0, String? oldest, List<Object?> wrong = const <Object?>[]}) => EngineResponse(200, <String, Object?>{'status': 'ok', 'result': <String, Object?>{'lastAt': last, 'kept': kept, 'oldestAt': oldest, 'wrong': wrong}});

void main() {
  testWidgets('a business that is copied', (t) async {
    final api = await show(t, ok(last: '2027-01-02T12:05:00Z', kept: 14, oldest: '2026-12-20T12:05:00Z'));
    expect(api.asked, ['/engine/business/backup']);
    expect(find.text('Everything is copied'), findsOneWidget);
    expect(find.textContaining('2 Jan 2027, '), findsOneWidget);
    expect(find.text('14'), findsOneWidget);
    expect(find.text('20 Dec 2026'), findsOneWidget);
  });
  testWidgets('what is wrong stands first', (t) async {
    await show(t, ok(last: '2027-01-02T12:05:00Z', kept: 3, wrong: <Object?>[<String, Object?>{'title': 'Your business was not copied today', 'body': 'It is tried again every hour.'}]));
    expect(find.text('This needs attention'), findsOneWidget);
    expect(find.text('Your business was not copied today'), findsOneWidget);
  });
  testWidgets('a new business, and a page that could not be read', (t) async {
    await show(t, ok());
    expect(find.text('The first copy is on its way'), findsOneWidget);
    await t.pumpWidget(const SizedBox());
    await show(t, const EngineResponse(500, null));
    expect(find.textContaining('could not be read'), findsOneWidget);
    await t.pumpWidget(const SizedBox());
    await show(t, const EngineResponse(403, <String, Object?>{'message': 'Only whoever runs the business sees this.'}));
    expect(find.text('Only whoever runs the business sees this.'), findsOneWidget);
  });
  test('a page is named as it stands on the screen', () {
    expect(const PageInfo('room', null, 'everything').onScreen, 'Rooms');
    expect(const PageInfo('room', null, 'the settings').onScreen, 'Settings');
    expect(const PageInfo('document', 17, 'invoice 17').onScreen, 'Invoice 17');
    expect(PageInfo.business.onScreen, isNull);
  });
}
