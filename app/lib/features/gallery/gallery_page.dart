// The gallery: every shared part in every state it can be in (normal, long text, empty), on one scrolling page, with a switch that forces reduced motion. It is how a visual mistake is caught before a screen uses a part; it holds no business data and reaches no network.
import 'package:flutter/material.dart';

import '../../core/office_theme.dart';
import '../../core/ui/charts.dart';
import '../../core/ui/chip_group.dart';
import '../../core/ui/connection_web.dart';
import '../../core/ui/cost_bar.dart';
import '../../core/ui/crumb.dart';
import '../../core/ui/date_ranker.dart';
import '../../core/ui/ember.dart';
import '../../core/ui/figure.dart';
import '../../core/ui/office_slider.dart';
import '../../core/ui/orb_view.dart';
import '../../core/ui/pivot_table.dart';
import '../../core/ui/proof_line.dart';
import '../../core/ui/room_row.dart';
import 'gallery_calendar.dart';
import 'gallery_count.dart';
import 'gallery_stock.dart';
import '../../core/ui/rooms_page.dart';
import 'gallery_drills.dart';
import 'gallery_reminders.dart';

const String _longName = 'Mokoena & Sons Building and Renovation Contractors (Pty) Ltd, Richards Bay';

class GalleryPage extends StatefulWidget {
  const GalleryPage({super.key});

  @override
  State<GalleryPage> createState() => _GalleryPageState();
}

class _GalleryPageState extends State<GalleryPage> {
  bool _reduced = false;
  double _days = 10;
  double _margin = 25;
  Set<String> _entry = {'gate'};
  Set<String> _gear = {'boots'};
  List<DateTime> _ranked = [];
  DateTime _month = DateTime(2026, 12, 1);
  String _group = 'Customer';
  String _note = 'Tap something';

  void _said(String s) => setState(() => _note = s);

  Widget _section(String title, Widget child) => Padding(
        padding: const EdgeInsets.only(bottom: 28),
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Text(title, style: officeFigure(size: 20)),
          const SizedBox(height: 10),
          child,
        ]),
      );

  Widget _sub(String t) => Padding(padding: const EdgeInsets.only(top: 12, bottom: 4), child: Text(t, style: const TextStyle(fontSize: 12, color: OfficeColors.quiet)));

  @override
  Widget build(BuildContext context) {
    return MediaQuery(
      data: MediaQuery.of(context).copyWith(disableAnimations: _reduced || MediaQuery.of(context).disableAnimations),
      child: Scaffold(
        appBar: AppBar(title: const Text('Component gallery')),
        body: ListView(padding: const EdgeInsets.fromLTRB(20, 8, 20, 40), children: [
          SwitchListTile(contentPadding: EdgeInsets.zero, title: const Text('Reduced motion'), subtitle: const Text('Holds every moving part still'), value: _reduced, onChanged: (v) => setState(() => _reduced = v)),
          Text(_note, key: const Key('gallery-note'), style: const TextStyle(color: OfficeColors.orb)),
          const SizedBox(height: 16),
          _section('Drill-downs and an orb answer', const DrillSamples()),
          _section('Reminders', const ReminderSamples()),
          _section('Calendar', const CalendarSamples()),
          _section('Daily count', const CountSamples()),
          _section('Everything (the rooms)', RoomsPage(embedded: true, rooms: [RoomEntry('Stock', () {}, note: 'Levels, history, counts'), RoomEntry('Calendar', () {}), RoomEntry('Everything else', () {})])),
          _section('Stock room', const StockSamples()),
          _section('Orb', Wrap(alignment: WrapAlignment.spaceEvenly, crossAxisAlignment: WrapCrossAlignment.end, spacing: 12, runSpacing: 12, children: [
            for (final s in OrbState.values) Column(children: [OrbView(state: s, size: 110, onTap: () => _said('Orb: ${s.name}')), Text(s.name, style: const TextStyle(fontSize: 12))]),
          ])),
          _section('Embers', Wrap(alignment: WrapAlignment.spaceEvenly, spacing: 12, runSpacing: 8, children: [
            Ember(label: 'Tasks', count: 3, onTap: () => _said('Ember: Tasks')),
            Ember(label: 'Money', count: 1, onTap: () => _said('Ember: Money')),
            const Ember(label: 'Stock'),
            Ember(label: _longName.substring(0, 12), count: 2, onTap: () => _said('Ember: long')),
          ])),
          _section('Figure and proof line', Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Figure(value: 'R 42 300', caption: 'Margin this month', onProof: () => _said('Figure: proof')),
            _sub('Very large figure'),
            const Figure(value: 'R 1 284 906,50', caption: 'Owed to you by customers, all time', size: 34),
            ProofLine(text: 'From 12 invoices and 3 payments between 1 and 16 December.', onOpen: () => _said('Proof: records')),
          ])),
          _section('Crumb', Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Crumb(path: const ['Home', 'Jobs', 'Floor job'], onBack: (i) => _said('Crumb: back to $i')),
            _sub('Long path'),
            Crumb(path: ['Home', 'Customers', _longName, 'Quotes', 'Quote 0042'], onBack: (i) => _said('Crumb: back to $i')),
          ])),
          _section('Room rows', Column(children: [
            RoomRow(label: 'Customers', value: '48', onTap: () => _said('Row: Customers')),
            RoomRow(label: _longName, value: 'R 12 400,00 outstanding for 41 days', onTap: () => _said('Row: long')),
            const RoomRow(label: 'Not tappable', value: 'plain'),
          ])),
          _section('Chips', Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            ChipGroup<String>(options: const {'gate': 'Gate', 'door': 'Front door', 'key': 'Key box'}, selected: _entry, onChanged: (s) => setState(() => _entry = s)),
            _sub('Pick several'),
            ChipGroup<String>(multi: true, options: const {'boots': 'Safety boots', 'hat': 'Hard hat', 'vest': 'Vest', 'mask': 'Dust mask'}, selected: _gear, onChanged: (s) => setState(() => _gear = s)),
          ])),
          _section('Sliders', Column(children: [
            OfficeSlider(label: 'Travel days', value: _days, min: 0, max: 30, step: 1, format: (v) => '${v.round()} days', onChanged: (v) => setState(() => _days = v)),
            OfficeSlider(label: 'Margin', value: _margin, min: 0, max: 60, step: 5, format: (v) => '${v.round()}%', onChanged: (v) => setState(() => _margin = v)),
          ])),
          _section('Cost bar', Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            const CostBar(segments: [CostSegment('Plank', 6200, 'R 6 200', Color(0xFF8A5A3B)), CostSegment('Fitting', 1800, 'R 1 800', Color(0xFFB88B5E)), CostSegment('Travel', 900, 'R 900', Color(0xFF6B625B)), CostSegment('Stay', 1200, 'R 1 200', Color(0xFFD9892B)), CostSegment('Margin', 3400, 'R 3 400', Color(0xFF4F7A52))]),
            _sub('No costs yet'),
            const CostBar(segments: []),
          ])),
          _section('Date ranker', DateRanker(month: _month, ranked: _ranked, blocked: (d) => d.weekday == 7 || (d.month == 12 && (d.day == 16 || d.day == 25 || d.day == 26)), onMonth: (m) => setState(() => _month = m), onChanged: (r) => setState(() => _ranked = r))),
          _section('Pivot table', PivotTable(
            columns: const ['Customer', 'Revenue', 'Margin'],
            rows: [['Mokoena', 'R 42 300', '31%'], [_longName, 'R 18 900', '12%'], ['Dlamini', 'R 9 100', '27%']],
            heat: (r, c) => c == 2 ? [0.9, 0.2, 0.7][r] : null,
            choices: [PivotChoice(label: 'Group by', options: const ['Customer', 'Month'], value: _group, onChanged: (v) => setState(() => _group = v))],
            maxHeight: 220,
          )),
          _section('Charts', Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            const LineChart(values: [12, 18, 15, 22, 30, 27, 36], summary: 'Revenue rose from 12 000 in June to 36 000 in December', labels: ['Jun', 'Dec']),
            _sub('Sparklines: rising, flat, one point, none'),
            const Wrap(spacing: 20, children: [Sparkline(values: [1, 2, 4, 7], summary: 'Rising'), Sparkline(values: [3, 3, 3], summary: 'Flat'), Sparkline(values: [5], summary: 'One point'), Sparkline(values: [], summary: 'No data')]),
          ])),
          _section('Connection web', ConnectionWeb(
            nodes: const [WebNode('c', 'Mokoena'), WebNode('j', 'Floor job'), WebNode('s', 'Floornet'), WebNode('q', 'Quote 42'), WebNode('i', 'Invoice 17')],
            edges: const [WebEdge('c', 'j'), WebEdge('s', 'j'), WebEdge('c', 'q'), WebEdge('j', 'i')],
            onOpen: (id) => _said('Web: $id'),
          )),
        ]),
      ),
    );
  }
}
