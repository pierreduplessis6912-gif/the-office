// Calendar: one week at a time, look only. Seven days down the page, each with what falls on it (reminders with their time, jobs on their booked day, what you owe and are owed when it falls due). Today is marked; a day with nothing says so quietly. There is nothing to edit here: a job's date and a reminder's day and time are changed on the thing itself. Arrows (and a swipe) move by a week; "This week" comes back.
import 'package:flutter/material.dart';

import '../../accessibility.dart';
import '../../data/calendar.dart';
import '../office_theme.dart';
import '../page_scope.dart';
import 'crumb.dart';
import 'drill_sheet.dart';
import 'orb_view.dart';

const List<String> _dayNames = <String>['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const List<String> _monthNames = <String>['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

String _iso(DateTime d) => '${d.year.toString().padLeft(4, '0')}-${d.month.toString().padLeft(2, '0')}-${d.day.toString().padLeft(2, '0')}';
DateTime _monday(DateTime d) => DateTime(d.year, d.month, d.day - (d.weekday - 1));

/// What a kind of entry is called under its words.
String kindWords(CalendarKind k) => switch (k) {
      CalendarKind.reminder => 'Reminder',
      CalendarKind.job => 'Job',
      CalendarKind.invoiceDue => 'Owed to you',
      CalendarKind.billDue => 'You owe',
    };

/// What the button on an entry's card says: where it goes.
String openWords(CalendarEntry e) => switch (e.kind) {
      CalendarKind.reminder => 'Open in To do',
      CalendarKind.job => 'Open the job',
      CalendarKind.invoiceDue => 'Open the invoice',
      CalendarKind.billDue => 'Open the bill',
    };

class CalendarPage extends StatefulWidget {
  const CalendarPage({super.key, required this.api, this.now, this.embedded = false, this.onOpen});
  final CalendarApi api;

  /// Goes to the thing an entry is about (a reminder to the To do list, anything else to the rooms that hold it). Null where there is nowhere to go (the gallery): no button is shown.
  final void Function(CalendarEntry entry)? onOpen;
  final DateTime Function()? now;

  /// True when shown inside another page (the gallery): no crumb, no page chrome.
  final bool embedded;

  @override
  State<CalendarPage> createState() => _CalendarPageState();
}

class _CalendarPageState extends State<CalendarPage> {
  late DateTime _week = _monday((widget.now ?? DateTime.now)());
  List<CalendarEntry> _entries = const <CalendarEntry>[];
  bool _loading = true;
  bool _failed = false;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    final week = _week;
    setState(() => _loading = true);
    List<CalendarEntry>? got;
    try {
      final today = (widget.now ?? DateTime.now)();
      final r = await widget.api.calendar(from: _iso(week), to: _iso(DateTime(week.year, week.month, week.day + 6)), asOf: _iso(today));
      got = parseCalendar(r.status, r.body);
    } catch (_) {
      got = null;
    }
    if (!mounted || week != _week) return;
    setState(() {
      _entries = got ?? const <CalendarEntry>[];
      _failed = got == null;
      _loading = false;
    });
  }

  void _go(int weeks) {
    setState(() => _week = DateTime(_week.year, _week.month, _week.day + 7 * weeks));
    _load();
  }

  void _thisWeek() {
    setState(() => _week = _monday((widget.now ?? DateTime.now)()));
    _load();
  }

  String get _title {
    final end = DateTime(_week.year, _week.month, _week.day + 6);
    return _week.month == end.month ? '${_week.day} to ${end.day} ${_monthNames[end.month - 1]} ${end.year}' : '${_week.day} ${_monthNames[_week.month - 1]} to ${end.day} ${_monthNames[end.month - 1]}';
  }

  void _open(BuildContext context, CalendarEntry e) {
    showDrill(context, origin: originOf(context), label: e.title, builder: (c) => DrillCard(children: [
          DrillStory(e.title),
          Ruled('What', kindWords(e.kind)),
          Ruled('Day', e.time == null ? e.day : '${e.day}, ${e.time}'),
          if (e.label != null) Ruled('With', e.label!),
          if (e.amountMinor != null) Ruled('Amount', randWords(e.amountMinor!), strong: true),
          if (e.isLate) const Ruled('State', 'Late'),
          const SizedBox(height: 8),
          if (widget.onOpen != null) DrillAction(openWords(e), onTap: () {
            Navigator.of(context).maybePop();
            widget.onOpen!(e);
          }) else const DrillStory('The calendar only shows.'),
        ]));
  }

  Widget _entry(CalendarEntry e) => Builder(
        builder: (c) => Semantics(
          button: true,
          label: [if (e.time != null) e.time! else 'All day', kindWords(e.kind), e.title, if (e.label != null) e.label!, if (e.isLate) 'late'].join(', '),
          excludeSemantics: true,
          onTap: () => _open(c, e),
          child: InkWell(
            onTap: () => _open(c, e),
            child: ConstrainedBox(
              constraints: const BoxConstraints(minHeight: 48),
              child: Padding(
                padding: const EdgeInsets.symmetric(vertical: 8),
                child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  SizedBox(width: MediaQuery.textScalerOf(context).scale(62), child: Text(e.time ?? 'All day', style: const TextStyle(fontSize: 13, color: OfficeColors.quiet))),
                  Container(width: 8, height: 8, margin: const EdgeInsets.only(top: 6, right: 10), decoration: BoxDecoration(shape: BoxShape.circle, color: _dot(e), border: e.kind == CalendarKind.reminder ? Border.all(color: OfficeColors.quiet, width: 1.4) : null)),
                  Expanded(
                    child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      Text(e.title, style: TextStyle(fontSize: 15, height: 1.3, color: e.isLate ? OfficeColors.care : OfficeColors.ink)),
                      Text([kindWords(e.kind), if (e.label != null) e.label!, if (e.amountMinor != null) randWords(e.amountMinor!)].join(' · '), style: const TextStyle(fontSize: 12, color: OfficeColors.quiet)),
                    ]),
                  ),
                ]),
              ),
            ),
          ),
        ),
      );

  Color _dot(CalendarEntry e) => switch (e.kind) {
        CalendarKind.reminder => Colors.transparent,
        CalendarKind.job => OfficeColors.ink,
        CalendarKind.invoiceDue => OfficeColors.ember,
        CalendarKind.billDue => OfficeColors.care,
      };

  Widget _day(int i, DateTime today) {
    final d = DateTime(_week.year, _week.month, _week.day + i);
    final isToday = _iso(d) == _iso(today);
    final list = _entries.where((e) => e.day == _iso(d)).toList();
    return Container(
      padding: const EdgeInsets.symmetric(vertical: 10),
      decoration: const BoxDecoration(border: Border(bottom: BorderSide(color: OfficeColors.line, width: 0.8))),
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Row(children: [
          Text('${_dayNames[i]} ${d.day}', style: TextStyle(fontSize: 15, fontWeight: isToday ? FontWeight.w700 : FontWeight.w500, color: isToday ? OfficeColors.act : OfficeColors.ink)),
          if (isToday) const Padding(padding: EdgeInsets.only(left: 8), child: Text('Today', style: TextStyle(fontSize: 12, color: OfficeColors.act))),
        ]),
        if (list.isEmpty)
          const Padding(padding: EdgeInsets.only(top: 4), child: Text('Nothing', style: TextStyle(fontSize: 13, color: OfficeColors.quiet)))
        else
          for (final e in list) _entry(e),
      ]),
    );
  }

  @override
  Widget build(BuildContext context) {
    final today = (widget.now ?? DateTime.now)();
    final onThisWeek = _week == _monday(today);
    final body = <Widget>[
      if (!widget.embedded) ...[
        Crumb(path: const <String>['Today', 'Calendar'], onBack: (_) => Navigator.of(context).maybePop()),
        const SizedBox(height: 14),
      ],
      Row(children: [
        A11yButton(label: 'Earlier week', onTap: () => _go(-1), child: IconButton(tooltip: 'Earlier week', icon: const Icon(Icons.chevron_left), onPressed: () => _go(-1))),
        Expanded(child: Text(_title, textAlign: TextAlign.center, style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w600, color: OfficeColors.ink))),
        A11yButton(label: 'Later week', onTap: () => _go(1), child: IconButton(tooltip: 'Later week', icon: const Icon(Icons.chevron_right), onPressed: () => _go(1))),
      ]),
      if (!onThisWeek) Align(child: TextButton(onPressed: _thisWeek, child: const Text('This week', style: TextStyle(color: OfficeColors.act)))),
      if (_loading)
        const Padding(padding: EdgeInsets.only(top: 40), child: Center(child: OrbView(size: 90)))
      else if (_failed)
        const Padding(padding: EdgeInsets.only(top: 24), child: DrillStory('I could not load the calendar just now. Nothing has changed.'))
      else
        for (var i = 0; i < 7; i++) _day(i, today),
    ];
    final content = GestureDetector(
      behavior: HitTestBehavior.translucent,
      onHorizontalDragEnd: (d) {
        final v = d.primaryVelocity ?? 0;
        if (v < -300) _go(1);
        if (v > 300) _go(-1);
      },
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: body),
    );
    if (widget.embedded) return content;
    return PageTag.room('calendar', label: 'the calendar', child: Scaffold(backgroundColor: OfficeColors.daylight, body: SafeArea(child: ListView(padding: const EdgeInsets.fromLTRB(20, 12, 20, 24), children: [content]))));
  }
}
