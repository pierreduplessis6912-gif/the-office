// The name at the top of a page leads to the person (lib/core/ui/person_heading.dart). Pinned: it opens their card and back is where one was; calling, writing and driving are there only for what is on file.
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:the_office/core/office_theme.dart';
import 'package:the_office/core/ui/person_heading.dart';
import 'package:the_office/engine/engine_api.dart';
import 'package:the_office/engine/engine_fixtures.dart';
import 'package:the_office/engine/record_page.dart';

class _Api extends FixtureEngineApi {
  _Api(this.contact) : super(engineResponsesFrom(engineFixtureJson));
  final Map<String, Object?>? contact;
  @override
  Future<EngineResponse> read(String path) async => path == '/engine/parties?id=7' ? EngineResponse(200, <String, Object?>{'status': 'ok', 'result': <String, Object?>{'parties': <Object?>[<String, Object?>{'id': 7, 'name': 'Mr Ward', 'roles': <Object?>['customer'], 'contact': contact}]}}) : await super.read(path);
}

void main() {
  Future<List<Uri>> show(WidgetTester t, Map<String, Object?>? contact, {VoidCallback? back}) async {
    final went = <Uri>[];
    await t.pumpWidget(MaterialApp(theme: officeTheme(), home: Scaffold(body: PersonHeading(key: UniqueKey(), api: _Api(contact), id: 7, name: 'Mr Ward', onBack: back, opener: (u) async { went.add(u); return true; }))));
    await t.pumpAndSettle();
    return went;
  }

  testWidgets('call and WhatsApp go to their number', (t) async {
    final went = await show(t, <String, Object?>{'phone': '083 123 4567', 'address': '12 Palm Road'});
    await t.tap(find.byKey(const Key('person-call')));
    await t.tap(find.byKey(const Key('person-whatsapp')));
    await t.pump();
    expect(went.first.toString(), 'tel:0831234567');
    expect(went.last.toString(), startsWith('https://wa.me/27831234567'));
    expect(find.byKey(const Key('person-map')), findsOneWidget);
  });

  testWidgets('nothing on file: only the name, and it opens their card', (t) async {
    var back = 0;
    await show(t, null, back: () => back++);
    for (final k in const <String>['call', 'whatsapp', 'map']) {
      expect(find.byKey(Key('person-$k')), findsNothing);
    }
    await t.tap(find.byKey(const Key('person-open')));
    await t.pump();
    await t.pump(const Duration(seconds: 1));
    expect(t.widget<RecordPage>(find.byType(RecordPage)).id, 7);
    Navigator.of(t.element(find.byType(RecordPage))).pop();
    await t.pumpAndSettle();
    expect(back, 1);
  });
}
