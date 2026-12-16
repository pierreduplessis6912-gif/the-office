import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:the_office/core/office_theme.dart';
import 'package:the_office/core/ui/charts.dart';
import 'package:the_office/core/ui/chip_group.dart';
import 'package:the_office/core/ui/connection_web.dart';
import 'package:the_office/core/ui/cost_bar.dart';
import 'package:the_office/core/ui/crumb.dart';
import 'package:the_office/core/ui/date_ranker.dart';
import 'package:the_office/core/ui/ember.dart';
import 'package:the_office/core/ui/figure.dart';
import 'package:the_office/core/ui/office_slider.dart';
import 'package:the_office/core/ui/orb_view.dart';
import 'package:the_office/core/ui/pivot_table.dart';
import 'package:the_office/core/ui/proof_line.dart';
import 'package:the_office/core/ui/room_row.dart';

Widget host(Widget child, {bool reduced = false, bool accessible = false}) => MaterialApp(
      theme: officeTheme(),
      builder: (c, w) => MediaQuery(data: MediaQuery.of(c).copyWith(disableAnimations: reduced, accessibleNavigation: accessible), child: w!),
      home: Scaffold(body: SingleChildScrollView(child: child)),
    );

void sem(String name, Future<void> Function(WidgetTester t) body) => testWidgets(name, (t) async {
      final h = t.ensureSemantics();
      await body(t);
      h.dispose();
    });

void main() {
  sem('OrbView: says its state, taps, and holds still when motion is reduced', (t) async {
    var taps = 0;
    await t.pumpWidget(host(OrbView(state: OrbState.listening, onTap: () => taps++), reduced: true));
    expect(find.bySemanticsLabel('The Office, listening'), findsOneWidget);
    await t.tap(find.byType(OrbView));
    expect(taps, 1);
    await t.pump(const Duration(seconds: 5));
    expect(t.hasRunningAnimations, isFalse);
  });

  sem('OrbView: breathes when motion is allowed', (t) async {
    await t.pumpWidget(host(const OrbView()));
    await t.pump(const Duration(milliseconds: 500));
    expect(t.hasRunningAnimations, isTrue);
    await t.pumpWidget(const SizedBox());
  });

  sem('Ember: lit names what is waiting; tap opens it', (t) async {
    var taps = 0;
    await t.pumpWidget(host(Ember(label: 'Tasks', count: 3, onTap: () => taps++)));
    expect(find.bySemanticsLabel('Tasks, 3 waiting'), findsOneWidget);
    await t.tap(find.text('Tasks'));
    expect(taps, 1);
    await t.pumpWidget(host(const Ember(label: 'Tasks')));
    expect(find.bySemanticsLabel('Tasks'), findsOneWidget);
  });

  sem('Figure and ProofLine: tap through to proof', (t) async {
    var proof = 0, open = 0;
    await t.pumpWidget(host(Column(children: [Figure(value: 'R 42 300', caption: 'Margin this month', onProof: () => proof++), ProofLine(text: 'From 12 invoices.', onOpen: () => open++)])));
    await t.tap(find.text('R 42 300'));
    await t.tap(find.text('From 12 invoices.'));
    expect([proof, open], [1, 1]);
  });

  sem('Crumb: earlier parts go back, the last is where you are', (t) async {
    final back = <int>[];
    await t.pumpWidget(host(Crumb(path: const ['Home', 'Jobs', 'Mokoena'], onBack: back.add)));
    await t.tap(find.text('Jobs'));
    expect(back, [1]);
    expect(find.bySemanticsLabel('You are in Mokoena'), findsOneWidget);
  });

  sem('RoomRow: label, value, tap; a very long value does not overflow', (t) async {
    var taps = 0;
    await t.pumpWidget(host(RoomRow(label: 'Customer', value: 'A very long customer name that will not fit on one line of a phone ' * 2, onTap: () => taps++)));
    await t.tap(find.text('Customer'));
    expect(taps, 1);
    expect(t.takeException(), isNull);
  });

  sem('ChipGroup: single replaces, multi adds and removes', (t) async {
    Set<String>? got;
    await t.pumpWidget(host(ChipGroup<String>(options: const {'a': 'Gate', 'b': 'Door'}, selected: const {'a'}, onChanged: (s) => got = s)));
    await t.tap(find.text('Door'));
    expect(got, {'b'});
    await t.pumpWidget(host(ChipGroup<String>(options: const {'a': 'Gate', 'b': 'Door'}, selected: const {'a'}, multi: true, onChanged: (s) => got = s)));
    await t.tap(find.text('Door'));
    expect(got, {'a', 'b'});
    await t.tap(find.text('Gate'));
    expect(got, <String>{});
  });

  sem('OfficeSlider: shows its value and snaps to the step', (t) async {
    double v = 10;
    await t.pumpWidget(host(StatefulBuilder(builder: (c, set) => OfficeSlider(label: 'Days', value: v, min: 0, max: 20, step: 5, onChanged: (n) => set(() => v = n)))));
    expect(find.text('10'), findsOneWidget);
    await t.drag(find.byType(Slider), const Offset(60, 0));
    await t.pump();
    expect(v % 5, 0);
  });

  sem('CostBar: legend carries the words and amounts', (t) async {
    await t.pumpWidget(host(const CostBar(segments: [CostSegment('Plank', 60, 'R 6 000', Colors.brown), CostSegment('Margin', 40, 'R 4 000', Colors.green)])));
    expect(find.text('Plank R 6 000'), findsOneWidget);
    expect(find.bySemanticsLabel('Cost split: Plank R 6 000, Margin R 4 000'), findsOneWidget);
    await t.pumpWidget(host(const CostBar(segments: [])));
    expect(find.bySemanticsLabel('No costs yet'), findsOneWidget);
  });

  sem('DateRanker: ranks up to three, ignores blocked days, tap removes', (t) async {
    var ranked = <DateTime>[];
    Widget build() => host(DateRanker(month: DateTime(2026, 12, 1), ranked: ranked, blocked: (d) => d.day == 25, onChanged: (n) => ranked = n));
    await t.pumpWidget(build());
    await t.tap(find.text('3'));
    expect(ranked.single.day, 3);
    await t.tap(find.text('25'));
    expect(ranked.length, 1);
    await t.pumpWidget(build());
    expect(find.text('1'), findsWidgets);
    await t.tap(find.bySemanticsLabel('December 3, choice 1'));
    expect(ranked, isEmpty);
  });

  sem('PivotTable: header, rows, heat, empty state, dropdown', (t) async {
    var picked = '';
    await t.pumpWidget(host(PivotTable(columns: const ['Customer', 'Revenue'], rows: const [['Mokoena', 'R 12 000'], ['Dlamini', 'R 8 000']], heat: (r, c) => c == 1 ? 0.5 : null, choices: [PivotChoice(label: 'Group by', options: const ['Customer', 'Month'], value: 'Customer', onChanged: (v) => picked = v)])));
    expect(find.text('R 12 000'), findsOneWidget);
    await t.tap(find.byType(DropdownButton<String>));
    await t.pumpAndSettle();
    await t.tap(find.text('Month').last);
    await t.pumpAndSettle();
    expect(picked, 'Month');
    await t.pumpWidget(host(const PivotTable(columns: ['A'], rows: [])));
    expect(find.text('Nothing to show for this choice yet.'), findsOneWidget);
  });

  sem('LineChart and Sparkline: spoken summary, no crash on one or no point', (t) async {
    await t.pumpWidget(host(const Column(children: [LineChart(values: [1, 3, 2, 5], summary: 'Revenue rose from 1 to 5', labels: ['Jan', 'Apr']), Sparkline(values: [2], summary: 'Flat'), Sparkline(values: [], summary: 'Nothing yet')])));
    expect(find.bySemanticsLabel('Revenue rose from 1 to 5'), findsOneWidget);
    expect(find.text('Jan'), findsOneWidget);
    expect(t.takeException(), isNull);
  });

  sem('ConnectionWeb: dots tap; screen-reader mode is a list that says what is linked', (t) async {
    final opened = <String>[];
    const nodes = [WebNode('c1', 'Mokoena'), WebNode('j1', 'Floor job'), WebNode('s1', 'Floornet')];
    const edges = [WebEdge('c1', 'j1'), WebEdge('s1', 'j1')];
    await t.pumpWidget(host(ConnectionWeb(nodes: nodes, edges: edges, onOpen: opened.add)));
    await t.tap(find.text('Floor job'));
    expect(opened, ['j1']);
    await t.pumpWidget(host(ConnectionWeb(nodes: nodes, edges: edges, onOpen: opened.add), accessible: true));
    expect(find.bySemanticsLabel('Floor job, linked to Mokoena, Floornet'), findsOneWidget);
    await t.pumpWidget(host(ConnectionWeb(nodes: const [], edges: const [], onOpen: opened.add)));
    expect(find.text('No connections to show yet.'), findsOneWidget);
  });
}
