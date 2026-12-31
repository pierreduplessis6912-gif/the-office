// To do: what the person said they need to do, whether it came from the main orb, from a page's small orb, or typed here. Late first, then today, then what is coming, then what has no day. One tap ticks it (and says how to take that back); tapping the words opens what can be done with it: move its day, or drop it. The same list can be asked for one record or page only ([about]), which is how an invoice or a job shows its own. The engine keeps and sorts them; this page only shows and asks. Reminders are recorded at once, never held (docs/decisions/reminders.md).
import 'package:flutter/material.dart';

import '../../data/reminders.dart';
import '../../data/sent_once.dart';
import '../office_theme.dart';
import '../page_scope.dart';
import 'crumb.dart';
import 'drill_sheet.dart';
import 'orb_view.dart';
import 'reminder_tile.dart';

/// "kind:id" (party, document, job) or "page:key", as the engine's list route takes it, as the item the engine wants when adding.
Map<String, Object?>? aboutItem(String? about) {
  if (about == null) return null;
  final i = about.indexOf(':');
  if (i < 1) return null;
  final kind = about.substring(0, i), rest = about.substring(i + 1);
  if (kind == 'page') return <String, Object?>{'kind': 'page', 'key': rest};
  final id = int.tryParse(rest);
  return id == null ? null : <String, Object?>{'kind': kind, 'id': id};
}

String _iso(DateTime d) => '${d.year.toString().padLeft(4, '0')}-${d.month.toString().padLeft(2, '0')}-${d.day.toString().padLeft(2, '0')}';

class TodoPage extends StatefulWidget {
  const TodoPage({super.key, required this.api, this.about, this.title = 'To do', this.crumb = const <String>['Today', 'To do'], this.now, this.embedded = false, this.phoneNote, this.onCalendar});
  final RemindersApi api;

  /// Only this record's or page's own reminders ("kind:id" or "page:key"); null lists everything.
  final String? about;
  final String title;
  final List<String> crumb;
  final DateTime Function()? now;

  /// True when shown inside another page (a record's own strip): no crumb, no page chrome.
  final bool embedded;

  /// What the phone's calendar last did for these reminders, in plain words (for the page's foot); null where there is no phone calendar.
  final String? Function()? phoneNote;

  /// Opens the calendar, where the dates of everything live. Null where there is none (the recorded demo, the gallery): no link is shown.
  final VoidCallback? onCalendar;

  @override
  State<TodoPage> createState() => _TodoPageState();
}

class _TodoPageState extends State<TodoPage> {
  RemindersData? _data;
  bool _loading = true;
  bool _failed = false;
  String? _note;
  final Set<int> _ticked = <int>{};
  final TextEditingController _field = TextEditingController();

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void dispose() {
    _field.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    RemindersData? data;
    var failed = false;
    try {
      final r = await widget.api.listReminders(about: widget.about);
      data = parseReminders(r.status, r.body);
      failed = data == null;
    } catch (_) {
      failed = true;
    }
    if (!mounted) return;
    setState(() {
      _data = data;
      _failed = failed;
      _loading = false;
      _ticked.clear();
    });
  }

  Future<void> _act(Reminder r, String action, {String? dueOn, String? dueTime, String? said}) async {
    try {
      final x = await widget.api.reminderAction(r.id, action, dueOn: dueOn, dueTime: dueTime);
      if (x.status != 200) {
        final b = x.body;
        if (mounted) setState(() => _note = b is Map && b['message'] is String ? b['message'] as String : 'That did not go through. Nothing changed.');
        return;
      }
    } catch (e) {
      if (mounted) setState(() => _note = noAnswerWords(e, other: 'I could not reach your Office just now. Try again.'));
      return;
    }
    if (!mounted) return;
    setState(() => _note = said);
    await _load();
  }

  Future<void> _tick(Reminder r) async {
    final undo = _ticked.contains(r.id);
    setState(() {
      if (undo) {
        _ticked.remove(r.id);
      } else {
        _ticked.add(r.id);
      }
      _note = null;
    });
    try {
      final x = await widget.api.reminderAction(r.id, undo ? 'reopen' : 'done');
      if (x.status != 200 && mounted) {
        setState(() {
          if (undo) {
            _ticked.add(r.id);
          } else {
            _ticked.remove(r.id);
          }
          _note = 'That did not go through. Nothing changed.';
        });
      }
    } catch (e) {
      if (mounted) {
        setState(() {
          if (undo) {
            _ticked.add(r.id);
          } else {
            _ticked.remove(r.id);
          }
          _note = noAnswerWords(e, other: 'I could not reach your Office just now. Try again.');
        });
      }
    }
  }

  Future<void> _add() async {
    final text = _field.text.trim();
    if (text.isEmpty) return;
    final about = aboutItem(widget.about);
    try {
      final x = await widget.api.addReminders(<Map<String, Object?>>[<String, Object?>{'text': text, if (about != null) 'about': about}], said: text);
      if (x.status != 200) {
        final b = x.body;
        if (mounted) setState(() => _note = b is Map && b['message'] is String ? b['message'] as String : 'That did not go through. Nothing was added.');
        return;
      }
    } catch (e) {
      if (mounted) setState(() => _note = noAnswerWords(e, other: 'I could not reach your Office just now. Try again.'));
      return;
    }
    _field.clear();
    if (mounted) setState(() => _note = 'Added.');
    await _load();
  }

  /// A real day, then (optionally) a time. Closing the time picker keeps it all-day. The engine keeps both as a later event; the phone's own calendar is a separate step.
  Future<void> _pick(Reminder r, DateTime today) async {
    final first = DateTime(today.year, today.month, today.day);
    final day = await showDatePicker(context: context, initialDate: first, firstDate: first, lastDate: first.add(const Duration(days: 730)), helpText: 'Which day?');
    if (day == null || !mounted) return;
    final t = await showTimePicker(context: context, initialTime: const TimeOfDay(hour: 8, minute: 0), helpText: 'What time? Close for all day', builder: (c, w) => MediaQuery(data: MediaQuery.of(c).copyWith(alwaysUse24HourFormat: true), child: w!));
    if (!mounted) return;
    final clock = t == null ? null : '${t.hour.toString().padLeft(2, '0')}:${t.minute.toString().padLeft(2, '0')}';
    await _act(r, 'move', dueOn: _iso(day), dueTime: clock, said: clock == null ? 'Moved to ${dueWords(_iso(day), today)}.' : 'Moved to ${dueWords(_iso(day), today)}, $clock.');
  }

  void _more(BuildContext context, Reminder r) {
    final today = (widget.now ?? DateTime.now)();
    showDrill(context, origin: originOf(context), label: r.text, builder: (c) {
      Future<void> go(Future<void> Function() f) async {
        Navigator.of(c).maybePop();
        await f();
      }

      return DrillCard(children: [
        DrillStory(r.text),
        Ruled('Where it lives', whereWords(r)),
        Ruled('Day', whenWords(r.dueOn, r.dueTime, today) ?? 'No day'),
        if (r.said != null && r.said != r.text) Ruled('You said', r.said!),
        const SizedBox(height: 10),
        DrillAction('Pick a day and time', onTap: () => go(() => _pick(r, today))),
        DrillAction('Move to tomorrow', onTap: () => go(() => _act(r, 'move', dueOn: _iso(today.add(const Duration(days: 1))), said: 'Moved to tomorrow.'))),
        DrillAction('Move to next week', onTap: () => go(() => _act(r, 'move', dueOn: _iso(today.add(const Duration(days: 7))), said: 'Moved to next week.'))),
        if (r.dueOn != null) DrillAction('Take the day away', onTap: () => go(() => _act(r, 'move', said: 'The day was taken away.'))),
        DrillAction('Drop it', onTap: () => go(() => _act(r, 'drop', said: 'Dropped. It is no longer on your list.'))),
      ]);
    });
  }

  Widget _group(String name, List<Reminder> list, DateTime today) {
    if (list.isEmpty) return const SizedBox.shrink();
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      Padding(padding: const EdgeInsets.only(top: 18, bottom: 2), child: Text(name, style: const TextStyle(fontSize: 12, letterSpacing: 0.4, color: OfficeColors.quiet))),
      for (final r in list)
        Builder(
          builder: (c) => ReminderTile(
            key: ValueKey('reminder-${r.id}'),
            text: r.text,
            where: widget.about == null ? whereWords(r) : null,
            due: whenWords(r.dueOn, r.dueTime, today),
            isLate: r.overdue,
            done: _ticked.contains(r.id),
            onTick: () => _tick(r),
            onMore: () => _more(c, r),
          ),
        ),
    ]);
  }

  @override
  Widget build(BuildContext context) {
    final today = (widget.now ?? DateTime.now)();
    final list = _data?.reminders ?? const <Reminder>[];
    final lateOnes = list.where((r) => r.overdue).toList();
    final rest = list.where((r) => !r.overdue).toList();
    final todays = rest.where((r) => dueWords(r.dueOn, today) == 'Today').toList();
    final coming = rest.where((r) => r.dueOn != null && dueWords(r.dueOn, today) != 'Today').toList();
    final undated = rest.where((r) => r.dueOn == null).toList();
    final body = <Widget>[
      if (!widget.embedded) ...[
        Crumb(path: widget.crumb, onBack: (_) => Navigator.of(context).maybePop()),
        const SizedBox(height: 14),
      ],
      Row(children: [
        Expanded(
          child: TextField(
            key: const Key('reminder-add-field'),
            controller: _field,
            textInputAction: TextInputAction.done,
            onSubmitted: (_) => _add(),
            decoration: InputDecoration(hintText: widget.about == null ? 'Add something to do' : 'Add a reminder here', border: const UnderlineInputBorder(borderSide: BorderSide(color: OfficeColors.line))),
          ),
        ),
        TextButton(key: const Key('reminder-add'), onPressed: _add, child: const Text('Add')),
      ]),
      if (_note != null) Padding(padding: const EdgeInsets.only(top: 8), child: Text(_note!, key: const Key('reminder-note'), style: const TextStyle(fontSize: 13, color: OfficeColors.care))),
      if (_loading)
        const Padding(padding: EdgeInsets.only(top: 40), child: Center(child: OrbView(size: 90)))
      else if (_failed)
        const Padding(padding: EdgeInsets.only(top: 24), child: DrillStory('I could not load your list just now. Nothing has changed.'))
      else if (list.isEmpty)
        const Padding(padding: EdgeInsets.only(top: 30), child: Column(children: [OrbView(size: 100), SizedBox(height: 18), DrillStory('Nothing to do. When something comes to mind, tell the orb.')]))
      else ...[
        _group('Late', lateOnes, today),
        _group('Today', todays, today),
        _group('Coming up', coming, today),
        _group(lateOnes.isEmpty && todays.isEmpty && coming.isEmpty ? 'To do' : 'No day', undated, today),
      ],
    ];
    if (widget.embedded) return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: body);
    if (widget.onCalendar != null) body.add(DrillAction('Open the calendar', onTap: widget.onCalendar!));
    final note = widget.phoneNote?.call();
    if (note != null) body.add(Padding(padding: const EdgeInsets.only(top: 18), child: Text('Phone calendar: $note', key: const Key('phone-note'), style: const TextStyle(fontSize: 12, color: OfficeColors.quiet))));
    return PageTag.room('to_do', label: 'the to-do list', child: Scaffold(
      backgroundColor: OfficeColors.daylight,
      body: SafeArea(child: ListView(padding: const EdgeInsets.fromLTRB(20, 12, 20, 88), children: body)),
    ));
  }
}
