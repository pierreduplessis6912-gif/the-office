// One answer in the small orb's panel: The Office's sentence, the figure, the lines (each opens to what is behind it, or opens its record), a message to send, and what waits for approval. Nothing is worked out here.
import 'package:flutter/material.dart';

import '../../core/office_theme.dart';
import '../../core/orb_answer.dart';
import '../../core/page_scope.dart';
import '../../core/ui/approval_here.dart';
import '../../core/ui/letter_card.dart';
import '../../core/ui/send_paper.dart';
import '../../core/ui/weather_days.dart';
import '../../core/ui/which_one.dart';
import '../../data/weather.dart' show weatherOf;

const Color _orbRed = OfficeColors.care;
const Color _ink = OfficeColors.ink;
const Color _quiet = OfficeColors.quiet;

class OrbAnswerView extends StatefulWidget {
  const OrbAnswerView({super.key, required this.answer, required this.house, required this.navigator, required this.onOpen, this.onPick});
  final OrbAnswer answer;

  /// What the orb can do with an answer; null where there is nobody signed in (the gallery, tests): it is then only read.
  final OrbHouse? house;
  final NavigatorState? navigator;
  final void Function(AnswerRow row) onOpen;

  /// Goes on with what was asked for, once it is said who was meant.
  final void Function(String said, Future<OrbAnswer?> Function() go)? onPick;

  @override
  State<OrbAnswerView> createState() => _OrbAnswerViewState();
}

class _OrbAnswerViewState extends State<OrbAnswerView> {
  int _view = 0;
  final Set<String> _opened = <String>{};

  bool _opens(AnswerRow row) => row.open != null && widget.house?.open != null;

  @override
  Widget build(BuildContext context) {
    final a = widget.answer, house = widget.house;
    const grey = TextStyle(color: _quiet, fontSize: 13);
    final view = a.views.isEmpty ? null : a.views[_view.clamp(0, a.views.length - 1)];
    return Column(key: const Key('orb-answer'), crossAxisAlignment: CrossAxisAlignment.start, children: [
      const SizedBox(height: 6),
      if (a.title != 'The Office' && a.title != 'Answer') Text(a.title, style: const TextStyle(color: _quiet, fontSize: 14)),
      if (a.views.length > 1)
        Padding(
          padding: const EdgeInsets.symmetric(vertical: 8),
          child: Row(children: [
            for (var i = 0; i < a.views.length; i++)
              Expanded(
                child: Padding(
                  padding: EdgeInsets.only(right: i == a.views.length - 1 ? 0 : 8),
                  child: GestureDetector(
                    key: Key('orb-view-$i'),
                    onTap: () => setState(() { _view = i; _opened.clear(); }),
                    child: Container(
                      padding: const EdgeInsets.symmetric(vertical: 10),
                      alignment: Alignment.center,
                      decoration: BoxDecoration(color: i == _view ? _ink : Colors.transparent, borderRadius: BorderRadius.circular(22), border: Border.all(color: i == _view ? _ink : OfficeColors.line)),
                      child: Text(a.views[i].label, style: TextStyle(fontSize: 13, fontWeight: FontWeight.w600, color: i == _view ? OfficeColors.paper : _ink)),
                    ),
                  ),
                ),
              ),
          ]),
        ),
      if (a.words != null && view != null) Padding(padding: const EdgeInsets.symmetric(vertical: 4), child: Text(a.words!, key: const Key('orb-words'), style: const TextStyle(color: _ink, fontSize: 17, height: 1.35, fontWeight: FontWeight.w500))),
      if (view != null) ...[
        Padding(padding: const EdgeInsets.symmetric(vertical: 4), child: Text(view.headline.isEmpty ? view.label : view.headline, key: const Key('orb-headline'), style: officeFigure(size: view.headline.isEmpty ? 18 : 25))),
        for (var i = 0; i < view.rows.length; i++) _row(view.rows[i], '${view.label}/$i'),
      ],
      for (final n in (a.approvals.isEmpty ? a.notes : a.beside).where((n) => view == null || n != a.words))
        Padding(padding: const EdgeInsets.only(top: 8), child: Text(n, key: const Key('orb-note'), style: const TextStyle(color: _orbRed, fontSize: 14))),
      if (a.weather != null && weatherOf(a.weather) != null) Padding(padding: const EdgeInsets.symmetric(vertical: 8), child: WeatherDays(days: weatherOf(a.weather)!.days, today: weatherOf(a.weather)!.today)),
      if (a.which != null && widget.onPick != null) WhichOne(which: a.which!, onPick: widget.onPick!),
      if (a.letter != null && house?.send != null) LetterCard(key: ValueKey(a.letter), letter: a.letter!, send: house!.send!),
      for (final w in a.approvals) Padding(padding: const EdgeInsets.only(top: 8), child: ApprovalHere(key: ValueKey('here-${w.actionId}'), approvable: w)),
      if (a.see != null && house?.go != null && widget.navigator != null)
        TextButton.icon(
          key: const Key('orb-see'),
          onPressed: () {
            final to = house!.go!(a.see!);
            if (to != null) widget.navigator!.push(MaterialPageRoute<void>(builder: (_) => to));
          },
          icon: const Icon(Icons.show_chart, size: 18),
          label: const Text('Show me on the page'),
        ),
      if (a.print != null && house?.print != null && widget.navigator != null) TextButton.icon(key: const Key('orb-print'), onPressed: () => house!.print!(widget.navigator!.context, a.print!), icon: const Icon(Icons.picture_as_pdf_outlined, size: 18), label: Text(a.printWords ?? 'Open as a PDF')),
      if (a.paper != null && house?.send != null && widget.navigator != null) TextButton.icon(key: const Key('orb-send-paper'), onPressed: () => showLetter(widget.navigator!.context, a.paper!, house!.send!), icon: const Icon(Icons.send_outlined, size: 18), label: Text('Send it to ${a.paper!.to}')),
      if (a.approvals.isEmpty) Padding(padding: const EdgeInsets.only(top: 8), child: Text(a.footer ?? 'These are facts from your records. Nothing has been recorded.', style: grey)),
    ]);
  }

  Widget _row(AnswerRow r, String key) {
    final open = _opened.contains(key);
    final has = r.sources.isNotEmpty;
    final line = Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
      if (has) Icon(open ? Icons.expand_less : Icons.expand_more, size: 16, color: _quiet),
      Expanded(child: Text(r.label, style: const TextStyle(color: _ink, fontSize: 15))),
      if (r.value.isNotEmpty) Text(r.value, style: const TextStyle(color: _ink, fontSize: 15, fontWeight: FontWeight.w600)),
      if (!has && _opens(r)) const Icon(Icons.chevron_right, size: 16, color: _quiet),
    ]);
    return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      Padding(
        padding: const EdgeInsets.symmetric(vertical: 7),
        child: has ? InkWell(key: Key('orb-row-$key'), onTap: () => setState(() { open ? _opened.remove(key) : _opened.add(key); }), child: line) : (_opens(r) ? InkWell(key: Key('orb-open-$key'), onTap: () => widget.onOpen(r), child: line) : line),
      ),
      if (open)
        for (final c in r.sources)
          Padding(
            padding: const EdgeInsets.only(left: 18, bottom: 2),
            child: InkWell(
              onTap: _opens(c) ? () => widget.onOpen(c) : null,
              child: Row(children: [
                Expanded(child: Text(c.label, style: const TextStyle(color: _quiet, fontSize: 12))),
                if (c.value.isNotEmpty) Text(c.value, style: const TextStyle(color: _quiet, fontSize: 12)),
                if (_opens(c)) const Icon(Icons.chevron_right, size: 14, color: _quiet),
              ]),
            ),
          ),
      if (open && _opens(r)) TextButton(key: Key('orb-open-$key'), onPressed: () => widget.onOpen(r), child: const Text('Open it')),
    ]);
  }
}
