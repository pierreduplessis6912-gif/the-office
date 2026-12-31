// The daily count: the items the engine says to count today, one place at a time. The person types what they actually counted; the page does not show what the books expect, so the count is honest. Sending a place's count proposes ONE stock count for it (held for approval, with the differences worked out and shown by the engine); nothing here works out a difference or changes stock.
import 'package:flutter/material.dart';

import '../../data/count_plan.dart';
import '../office_theme.dart';
import '../page_scope.dart';
import 'crumb.dart';
import 'drill_sheet.dart';
import 'orb_view.dart';

/// Sends one place's count: its items with the quantity counted (thousandths). True when it was sent for approval.
typedef SendCount = Future<bool> Function(int locationId, List<Map<String, Object?>> lines);

class CountPage extends StatefulWidget {
  const CountPage({super.key, required this.api, required this.onSend, this.embedded = false});
  final CountApi api;
  final SendCount onSend;

  /// True when shown inside another page (the gallery): no crumb, no page chrome.
  final bool embedded;

  @override
  State<CountPage> createState() => _CountPageState();
}

class _CountPageState extends State<CountPage> {
  CountPlanView? _plan;
  bool _loading = true, _failed = false;
  final Map<String, TextEditingController> _typed = <String, TextEditingController>{};
  final Set<int> _sending = <int>{}, _sent = <int>{};
  final Map<int, String> _problem = <int, String>{};

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void dispose() {
    for (final c in _typed.values) {
      c.dispose();
    }
    super.dispose();
  }

  String _key(CountItem i) => '${i.itemId}:${i.locationId}';
  TextEditingController _field(CountItem i) => _typed.putIfAbsent(_key(i), () => TextEditingController());

  Future<void> _load() async {
    CountPlanView? plan;
    try {
      final r = await widget.api.countPlan();
      plan = parseCountPlan(r.status, r.body);
    } catch (_) {
      plan = null;
    }
    if (!mounted) return;
    setState(() {
      _plan = plan;
      _failed = plan == null;
      _loading = false;
    });
  }

  /// What was typed for a place: the lines to send, or a reason it cannot be sent yet.
  ({List<Map<String, Object?>> lines, String? problem}) _lines(List<CountItem> items) {
    final lines = <Map<String, Object?>>[];
    for (final i in items) {
      final text = _field(i).text.trim();
      if (text.isEmpty) continue;
      final milli = countedToMilli(text);
      if (milli == null) return (lines: lines, problem: 'Type ${i.name} as a plain number, like 12 or 2.5.');
      lines.add(<String, Object?>{'itemId': i.itemId, 'countedMilli': milli});
    }
    return (lines: lines, problem: lines.isEmpty ? 'Type at least one count first.' : null);
  }

  Future<void> _send(int place, List<CountItem> items) async {
    final got = _lines(items);
    if (got.problem != null) {
      setState(() => _problem[place] = got.problem!);
      return;
    }
    setState(() {
      _sending.add(place);
      _problem.remove(place);
    });
    var ok = false;
    try {
      ok = await widget.onSend(place, got.lines);
    } catch (_) {
      ok = false;
    }
    if (!mounted) return;
    setState(() {
      _sending.remove(place);
      if (ok) {
        _sent.add(place);
      } else {
        _problem[place] = 'That count was not recorded. Nothing has changed.';
      }
    });
  }

  Widget _row(CountItem i, bool locked) => Container(
        padding: const EdgeInsets.symmetric(vertical: 10),
        decoration: const BoxDecoration(border: Border(bottom: BorderSide(color: OfficeColors.line, width: 0.8))),
        child: Row(crossAxisAlignment: CrossAxisAlignment.center, children: [
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(i.name, style: const TextStyle(fontSize: 16, color: OfficeColors.ink)),
              Padding(padding: const EdgeInsets.only(top: 2), child: Text(i.why, style: const TextStyle(fontSize: 13, color: OfficeColors.quiet))),
            ]),
          ),
          SizedBox(
            width: 96,
            child: TextField(
              key: Key('count-${i.itemId}-${i.locationId}'),
              controller: _field(i),
              enabled: !locked,
              textAlign: TextAlign.right,
              keyboardType: const TextInputType.numberWithOptions(decimal: true),
              decoration: InputDecoration(hintText: 'Counted', suffixText: i.unit, isDense: true),
            ),
          ),
        ]),
      );

  List<Widget> _place(int place, List<CountItem> items) {
    final locked = _sent.contains(place) || _sending.contains(place);
    return <Widget>[
      Padding(padding: const EdgeInsets.only(top: 18, bottom: 2), child: Text(items.first.locationName, style: const TextStyle(fontSize: 12, letterSpacing: 1.2, color: OfficeColors.quiet, fontWeight: FontWeight.w600))),
      for (final i in items) _row(i, locked),
      if (_sent.contains(place))
        Padding(padding: const EdgeInsets.only(top: 8), child: Text('This count has been sent.', key: Key('count-sent-$place'), style: const TextStyle(fontSize: 13, color: OfficeColors.quiet)))
      else
        DrillAction(_sending.contains(place) ? 'Sending it' : 'Send this count', onTap: () => _sending.contains(place) ? null : _send(place, items)),
      if (_problem[place] != null) Padding(padding: const EdgeInsets.only(top: 6), child: Text(_problem[place]!, key: Key('count-problem-$place'), style: const TextStyle(fontSize: 13, color: OfficeColors.quiet))),
    ];
  }

  @override
  Widget build(BuildContext context) {
    final plan = _plan;
    final places = <int, List<CountItem>>{};
    for (final i in plan?.items ?? const <CountItem>[]) {
      places.putIfAbsent(i.locationId, () => <CountItem>[]).add(i);
    }
    final body = <Widget>[
      if (!widget.embedded) ...[
        Crumb(path: const <String>['Today', 'Count'], onBack: (_) => Navigator.of(context).maybePop()),
        const SizedBox(height: 18),
      ],
      if (_loading)
        const Padding(padding: EdgeInsets.only(top: 40), child: Center(child: OrbView(size: 90)))
      else if (plan == null || _failed)
        const DrillStory('I could not load today\'s count just now. Nothing has changed.')
      else ...[
        DrillStory(countStory(plan)),
        const Padding(padding: EdgeInsets.only(bottom: 4), child: Text('Count what is really there. The books are not shown, so the count is honest.', style: TextStyle(fontSize: 13, color: OfficeColors.quiet))),
        for (final e in places.entries) ..._place(e.key, e.value),
      ],
    ];
    if (widget.embedded) return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: body);
    return PageTag.room('items', label: 'the stock being counted', child: Scaffold(backgroundColor: OfficeColors.daylight, body: SafeArea(child: ListView(padding: const EdgeInsets.fromLTRB(20, 12, 20, 88), children: body))));
  }
}
