// The answer: the figure at size, the lines under it, the proof one tap away, and two quiet actions. Everything shown is what the engine sent (core/orb_answer.dart); nothing is worked out here. An answer with only words (not understood, waiting for approval) is shown as a sentence.
import 'package:flutter/material.dart';

import '../../core/office_theme.dart';
import '../../core/orb_answer.dart';
import '../../core/ui/approval_here.dart';
import '../../core/ui/chip_group.dart';
import '../../core/ui/drill_sheet.dart';
import '../../core/ui/figure.dart';
import '../../core/ui/letter_card.dart';
import '../../core/ui/orb_view.dart';
import '../../core/ui/room_row.dart';

const String _defaultFooter = 'Facts from your records. Nothing was recorded.';

class AnswerScreen extends StatefulWidget {
  const AnswerScreen({super.key, required this.answer, required this.onAgain, required this.onDone, this.onOpen, this.onPrint, this.onSend});
  final SendLetter? onSend;
  final OrbAnswer answer;
  /// Opens the page of the record a line is about; and what can be printed of the answer. Null where there is nowhere to go (the gallery): the lines are then only read.
  final void Function(AnswerRow row)? onOpen;
  final void Function(String ask)? onPrint;
  final VoidCallback onAgain;
  final VoidCallback onDone;

  @override
  State<AnswerScreen> createState() => _AnswerScreenState();
}

class _AnswerScreenState extends State<AnswerScreen> {
  int _view = 0;

  void _proof(BuildContext context, AnswerRow row) => showDrill(
        context,
        origin: originOf(context),
        label: row.label,
        builder: (_) => DrillCard(children: [
          DrillStory(row.label),
          for (final s in row.sources) s.open == null || widget.onOpen == null ? Ruled(s.label, s.value) : RoomRow(label: s.label, value: s.value, onTap: () => widget.onOpen!(s)),
          if (row.open != null && widget.onOpen != null) DrillAction('Open it', onTap: () => widget.onOpen!(row)),
        ]),
      );

  VoidCallback? _tap(BuildContext c, AnswerRow row) => row.sources.isNotEmpty ? () => _proof(c, row) : (row.open == null || widget.onOpen == null ? null : () => widget.onOpen!(row));

  @override
  Widget build(BuildContext context) {
    final a = widget.answer;
    final views = a.views;
    final v = views.isEmpty ? null : views[_view.clamp(0, views.length - 1)];
    final wordsOnly = views.isEmpty;
    final deciding = a.approvals.isNotEmpty;
    final said = wordsOnly ? null : a.words;
    final notes = (deciding ? a.beside : a.notes).where((n) => n != said).toList();
    return SafeArea(
      child: ListView(padding: const EdgeInsets.fromLTRB(26, 20, 26, 32), children: [
        Row(children: [
          const OrbView(size: 52),
          const SizedBox(width: 14),
          Expanded(child: Text(a.title, style: const TextStyle(fontSize: 14, color: OfficeColors.quiet))),
        ]),
        const SizedBox(height: 22),
        if (said != null) DrillStory(said),
        if (wordsOnly && notes.isNotEmpty) DrillStory(notes.first),
        if (views.length > 1)
          Padding(
            padding: const EdgeInsets.only(bottom: 14),
            child: ChipGroup<int>(options: {for (var i = 0; i < views.length; i++) i: views[i].label}, selected: {_view}, onChanged: (s) => setState(() => _view = s.first)),
          ),
        if (v != null) ...[
          Figure(value: v.headline, caption: v.label, size: 30),
          const SizedBox(height: 16),
          for (final row in v.rows)
            Builder(builder: (c) => RoomRow(label: row.label, value: row.value.isEmpty ? null : row.value, onTap: _tap(c, row))),
        ],
        for (final n in (wordsOnly ? notes.skip(1) : notes))
          Padding(padding: const EdgeInsets.only(top: 12), child: Text(n, style: const TextStyle(fontSize: 14, color: OfficeColors.quiet, height: 1.4))),
        if (a.letter != null && widget.onSend != null) LetterCard(letter: a.letter!, send: widget.onSend!),
        for (final w in a.approvals) Padding(padding: const EdgeInsets.only(top: 12), child: ApprovalHere(key: ValueKey('here-${w.actionId}'), approvable: w)),
        const SizedBox(height: 16),
        if (!deciding) Text(a.footer ?? _defaultFooter, style: const TextStyle(fontSize: 12, color: OfficeColors.quiet)),
        const SizedBox(height: 12),
        if (a.print != null && widget.onPrint != null) DrillAction(a.printWords ?? 'Open as a PDF', key: const Key('answer-print'), onTap: () => widget.onPrint!(a.print!)),
        DrillAction('Ask something else', onTap: widget.onAgain),
        DrillAction('Done', onTap: widget.onDone),
      ]),
    );
  }
}
