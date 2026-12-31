// Today: who is where, and what is waiting (Pierre, 2026-12-31: of the three drawings of Home, "C. feels right"). The jobs of the day stand on top, then a customer's yes, then one line for each thing that waits, with the first of it in words. Nothing is worked out here. The orb, the rooms, Find and the keyboard are on the bar under it (features/orb/office_bar.dart).
import 'package:flutter/foundation.dart' show ValueListenable;
import 'package:flutter/material.dart';

import '../../accessibility.dart';
import '../../core/office_theme.dart';
import '../../core/plain_words.dart';
import '../../engine/assistant_model.dart' show AttentionEntry, JobEntry;
import '../../data/weather.dart';
import 'embers.dart';
import 'today_weather.dart';
import 'yes_card.dart';

/// One line of the day: the job, what is done there today, and who goes. A job whose work is done comes back on the day its snag is fixed.
typedef DayJob = ({JobEntry job, String what, String who});

/// Everything Today shows, read together. [jobs] is null for somebody who may not see them; [unread] when what waits could not be read.
class TodayFacts {
  const TodayFacts({this.jobs, this.said = const <AttentionEntry>[], this.first = const <EmberKind, String>{}, this.unread = false, this.read = false});
  final List<DayJob>? jobs;

  /// Customers who said yes, until something is made of it (yes_card.dart).
  final List<AttentionEntry> said;

  /// The first thing behind each line, in words.
  final Map<EmberKind, String> first;
  final bool unread, read;
}

const List<String> _days = <String>['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const List<String> _months = <String>['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const List<String> _counts = <String>['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten'];
const Map<EmberKind, String> _names = <EmberKind, String>{EmberKind.approve: 'To approve', EmberKind.jobs: 'Jobs', EmberKind.money: 'Money', EmberKind.todo: 'To do', EmberKind.inbox: 'Inbox'};

String todayHeading(List<DayJob>? jobs) => jobs == null ? 'Today' : '${jobs.length < _counts.length ? _counts[jobs.length] : jobs.length} ${jobs.length == 1 ? 'job' : 'jobs'} today';

class HomeView extends StatefulWidget {
  const HomeView({super.key, required this.embers, required this.facts, required this.typing, required this.onEmber, required this.onType, required this.onRefresh, this.weather, this.onWeather, this.onJob, this.onSaid, this.now = DateTime.now});
  final List<EmberCount> embers;
  final TodayFacts facts;

  /// Set by the keyboard on the bar.
  final ValueNotifier<bool> typing;
  final void Function(EmberKind kind) onEmber;
  final void Function(String sentence) onType;
  final Future<void> Function() onRefresh;

  /// Fetched behind everything else: Today never waits for it, and without it nothing is said.
  final ValueListenable<Weather?>? weather;
  final VoidCallback? onWeather;
  final void Function(JobEntry job)? onJob;
  final VoidCallback? onSaid;
  final DateTime Function() now;

  @override
  State<HomeView> createState() => _HomeViewState();
}

class _HomeViewState extends State<HomeView> {
  final TextEditingController _text = TextEditingController();
  static const TextStyle _quiet = TextStyle(fontSize: 14, color: OfficeColors.quiet), _strong = TextStyle(fontSize: 16, fontWeight: FontWeight.w600, color: OfficeColors.ink);

  @override
  void dispose() {
    _text.dispose();
    super.dispose();
  }

  void _send(String s) {
    final said = s.trim();
    if (said.isEmpty) return;
    _text.clear();
    widget.typing.value = false;
    widget.onType(said);
  }

  Widget _job(DayJob d, bool last) {
    final j = d.job;
    return InkWell(
        key: Key('today-job-${j.id}'),
        onTap: widget.onJob == null ? null : () => widget.onJob!(j),
        child: Container(
          constraints: const BoxConstraints(minHeight: 64),
          padding: const EdgeInsets.symmetric(vertical: 10),
          decoration: last ? null : const BoxDecoration(border: Border(bottom: BorderSide(color: OfficeColors.line))),
          child: Row(children: [
            Expanded(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(j.customer, style: _strong),
                Text(plain(d.what), maxLines: 2, overflow: TextOverflow.ellipsis, style: _quiet),
              ]),
            ),
            if (d.who.isNotEmpty) Flexible(child: Padding(padding: const EdgeInsets.only(left: 12), child: Text(d.who, textAlign: TextAlign.right, maxLines: 1, overflow: TextOverflow.ellipsis, style: _quiet))),
          ]),
        ),
      );
  }

  Widget _waiting(EmberCount e) {
    final name = _names[e.kind]!, first = widget.facts.first[e.kind];
    return A11yButton(
      label: '${emberLabel(name, e.count)}${first == null ? '' : '. $first'}',
      onTap: () => widget.onEmber(e.kind),
      child: InkWell(
        key: Key('today-${e.kind.name}'),
        onTap: () => widget.onEmber(e.kind),
        child: Container(
          constraints: const BoxConstraints(minHeight: 64),
          padding: const EdgeInsets.symmetric(vertical: 10),
          decoration: const BoxDecoration(border: Border(bottom: BorderSide(color: OfficeColors.line))),
          child: Row(children: [
            Container(
              constraints: const BoxConstraints(minWidth: 36, minHeight: 36),
              padding: const EdgeInsets.symmetric(horizontal: 8),
              alignment: Alignment.center,
              decoration: BoxDecoration(color: OfficeColors.careLight, borderRadius: BorderRadius.circular(18)),
              child: Text('${e.count}', style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w600, color: OfficeColors.care)),
            ),
            const SizedBox(width: 14),
            Expanded(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(name, style: _strong),
                if (first != null) Text(plain(first), maxLines: 1, overflow: TextOverflow.ellipsis, style: _quiet),
              ]),
            ),
            const Icon(Icons.chevron_right, color: OfficeColors.quiet),
          ]),
        ),
      ),
    );
  }

  Widget _box() => Padding(
        padding: const EdgeInsets.fromLTRB(16, 8, 16, 12),
        child: TextField(
          key: const Key('home-type'),
          controller: _text,
          autofocus: true,
          textInputAction: TextInputAction.send,
          onSubmitted: _send,
          onTapOutside: (_) => widget.typing.value = false,
          decoration: InputDecoration(
            hintText: 'Ask or tell the Office',
            filled: true,
            fillColor: OfficeColors.paper,
            enabledBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(26), borderSide: const BorderSide(color: OfficeColors.edge)),
            focusedBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(26), borderSide: const BorderSide(color: OfficeColors.ink)),
            suffixIcon: IconButton(tooltip: 'Send', icon: const Icon(Icons.arrow_upward), onPressed: () => _send(_text.text)),
          ),
        ),
      );

  @override
  Widget build(BuildContext context) {
    final f = widget.facts, d = widget.now(), jobs = f.jobs, lit = widget.embers.where((e) => e.lit).toList();
    return SafeArea(
      child: Column(children: [
        Expanded(
          child: RefreshIndicator(
            color: OfficeColors.ink,
            onRefresh: widget.onRefresh,
            child: ListView(physics: const AlwaysScrollableScrollPhysics(), padding: const EdgeInsets.fromLTRB(20, 26, 20, 28), children: [
              Row(children: [
                Expanded(child: Text('${_days[d.weekday - 1]} ${d.day} ${_months[d.month - 1]}', style: const TextStyle(fontSize: 15, color: OfficeColors.quiet))),
                if (widget.weather != null) TodayWeather(weather: widget.weather!, onTap: widget.onWeather),
              ]),
              const SizedBox(height: 6),
              Semantics(header: true, child: Text(todayHeading(jobs), key: const Key('today-heading'), style: officeFigure(size: 34))),
              if (jobs != null && jobs.isNotEmpty)
                Container(
                  margin: const EdgeInsets.only(top: 18),
                  padding: const EdgeInsets.symmetric(horizontal: 18, vertical: 4),
                  decoration: BoxDecoration(color: OfficeColors.paper, borderRadius: BorderRadius.circular(20), border: Border.all(color: OfficeColors.line)),
                  child: Material(type: MaterialType.transparency, child: Column(children: [for (final (i, j) in jobs.indexed) _job(j, i == jobs.length - 1)])),
                ),
              if (widget.weather != null) TodayRain(weather: widget.weather!, onTap: widget.onWeather),
              if (f.said.isNotEmpty && widget.onSaid != null) Padding(padding: const EdgeInsets.only(top: 18), child: HomeYesCard(items: f.said, onTap: widget.onSaid!)),
              const SizedBox(height: 26),
              if (f.unread)
                const Text('I could not read what is waiting. Pull down to try again.', key: Key('today-unread'), style: TextStyle(fontSize: 15, color: OfficeColors.care))
              else if (lit.isNotEmpty)
                const Text('Waiting for you', style: TextStyle(fontSize: 15, fontWeight: FontWeight.w600, color: OfficeColors.quiet))
              else if (f.read)
                const Text('Nothing is waiting for you.', key: Key('today-clear'), style: TextStyle(fontSize: 15, color: OfficeColors.quiet)),
              for (final e in lit) _waiting(e),
            ]),
          ),
        ),
        ValueListenableBuilder<bool>(valueListenable: widget.typing, builder: (_, on, __) => on ? _box() : const SizedBox.shrink()),
      ]),
    );
  }
}
