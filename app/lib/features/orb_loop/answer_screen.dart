// The answer: the figure at size, the lines under it, the proof one tap away, and two quiet actions. Everything shown is what the engine sent (core/orb_answer.dart); nothing is worked out here. An answer with only words (not understood, waiting for approval) is shown as a sentence.
import 'package:flutter/material.dart';

import '../../core/office_theme.dart';
import '../../core/orb_answer.dart';
import '../../core/ui/approval_here.dart';
import '../../core/ui/chip_group.dart';
import '../../core/ui/drill_sheet.dart';
import '../../core/ui/figure.dart';
import '../../core/ui/letter_card.dart';
import '../../core/ui/send_paper.dart';
import '../../core/ui/live_words.dart';
import '../../core/ui/orb_view.dart';
import '../../core/ui/room_row.dart';
import '../../core/ui/segments.dart';
import '../../core/ui/voice_switch.dart';
import '../../core/ui/weather_days.dart';
import '../../core/ui/which_one.dart';
import '../../core/voice_mode.dart';
import '../../data/where_choice.dart' show openMap;
import '../../data/speech_input.dart';
import '../../data/weather.dart' show weatherOf;

/// Titles that say nothing the question above did not say.
const Set<String> _plainTitles = <String>{'The Office', 'Answer'};
const String _defaultFooter = 'Facts from your records. Nothing was recorded.';

class AnswerScreen extends StatefulWidget {
  const AnswerScreen({super.key, required this.answer, this.asked, required this.onAgain, required this.onDone, this.onPick, this.onOpen, this.onSee, this.onPrint, this.onSend, this.voice, this.mic, this.listening = false, this.onVoice});

  /// Voice mode: it says the answer, then listens again with the answer still here. Null where there is none.
  final VoiceMode? voice;
  final SpeechInput? mic;
  final bool listening;
  final VoidCallback? onVoice;
  final SendLetter? onSend;

  /// The question, as it was heard or typed.
  final String? asked;
  final OrbAnswer answer;

  /// Goes on with what was asked for, once it is said who was meant.
  final void Function(String said, Future<OrbAnswer?> Function() go)? onPick;
  /// Opens the page of the record a line is about; and what can be printed of the answer. Null where there is nowhere to go (the gallery): the lines are then only read.
  final void Function(AnswerRow row)? onOpen;
  final void Function(String ask)? onPrint;

  /// Opens the page an answer can be seen on.
  final void Function(OrbGo go)? onSee;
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

  /// What voice mode is doing now, and what a tap on the orb does; the next question as it is heard.
  Widget _voiceLine(VoiceMode v) => ListenableBuilder(
        listenable: v,
        builder: (_, __) => !v.on
            ? const SizedBox.shrink()
            : Padding(
                padding: const EdgeInsets.only(top: 10),
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text(widget.listening ? 'Listening. Say what is next, or "that\'s all".' : v.speaking ? 'Speaking. Tap the orb to cut in.' : 'Tap the orb to go on.', key: const Key('voice-line'), style: const TextStyle(fontSize: 14, color: OfficeColors.orb)),
                  if (widget.listening) LiveWords(mic: widget.mic, style: const TextStyle(fontSize: 17, color: OfficeColors.ink, height: 1.35)),
                ]),
              ),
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
    final asked = widget.asked?.trim() ?? '', title = _plainTitles.contains(a.title) ? '' : a.title;
    return SafeArea(
      child: Column(children: [
        Expanded(
          child: ListView(padding: const EdgeInsets.fromLTRB(20, 14, 20, 20), children: [
            if (widget.voice != null) Align(alignment: Alignment.centerRight, child: VoiceSwitch(voice: widget.voice, small: true, onTurnedOn: widget.onVoice)),
            if (asked.isNotEmpty) AskedBubble(asked, key: const Key('answer-asked')),
            if (title.isNotEmpty) Padding(padding: const EdgeInsets.only(bottom: 6), child: Text(title, style: const TextStyle(fontSize: 14, color: OfficeColors.quiet))),
            if (said != null) Padding(padding: const EdgeInsets.only(bottom: 14), child: Text(said, key: const Key('answer-said'), style: officeFigure(size: said.length > 90 ? 20 : 24).copyWith(height: 1.3))),
            if (wordsOnly && notes.isNotEmpty) Text(notes.first, key: const Key('answer-said'), style: officeFigure(size: notes.first.length > 90 ? 20 : 24).copyWith(height: 1.3)),
            if (views.length > 1)
              Padding(
                padding: const EdgeInsets.only(bottom: 14),
                child: views.length <= 3
                    ? Segments(keys: 'answer-view', names: <String>[for (final x in views) x.label], at: _view.clamp(0, views.length - 1), onPick: (i) => setState(() => _view = i))
                    : ChipGroup<int>(options: {for (var i = 0; i < views.length; i++) i: views[i].label}, selected: {_view}, onChanged: (s) => setState(() => _view = s.first)),
              ),
            if (v != null)
              Container(
                padding: const EdgeInsets.fromLTRB(18, 16, 18, 8),
                decoration: BoxDecoration(color: OfficeColors.paper, borderRadius: BorderRadius.circular(22), border: Border.all(color: OfficeColors.line)),
                child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                  Figure(value: v.headline.isEmpty ? v.label : v.headline, caption: v.headline.isEmpty ? '' : v.label, size: v.headline.isEmpty ? 20 : 30),
                  const SizedBox(height: 6),
                  for (final row in v.rows)
                    Builder(builder: (c) => RoomRow(label: row.label, value: row.value.isEmpty ? null : row.value, onTap: _tap(c, row))),
                ]),
              ),
            if (a.weather != null && weatherOf(a.weather) != null) WeatherDays(days: weatherOf(a.weather)!.days, today: weatherOf(a.weather)!.today),
            if (a.which != null && widget.onPick != null) WhichOne(which: a.which!, onPick: widget.onPick!),
            for (final n in (wordsOnly ? notes.skip(1) : notes))
              Padding(padding: const EdgeInsets.only(top: 12), child: Text(n, style: const TextStyle(fontSize: 15, color: OfficeColors.quiet, height: 1.4))),
            if (a.letter != null && widget.onSend != null) LetterCard(letter: a.letter!, send: widget.onSend!),
            for (final w in a.approvals) Padding(padding: const EdgeInsets.only(top: 12), child: ApprovalHere(key: ValueKey('here-${w.actionId}'), approvable: w)),
            const SizedBox(height: 16),
            if (!deciding) Text(a.footer ?? _defaultFooter, style: const TextStyle(fontSize: 13, color: OfficeColors.quiet)),
            const SizedBox(height: 6),
            if (a.print != null && widget.onPrint != null) DrillAction(a.printWords ?? 'Open as a PDF', key: const Key('answer-print'), onTap: () => widget.onPrint!(a.print!)),
            if (a.paper != null && widget.onSend != null) DrillAction('Send it to ${a.paper!.to}', key: const Key('answer-send-paper'), onTap: () => showLetter(context, a.paper!, widget.onSend!)),
            for (final m in a.maps) DrillAction(m.label, key: ValueKey('answer-map-${m.label}'), onTap: () => openMap(m.url)),
            if (a.see != null && widget.onSee != null) DrillAction('Show me on the page', key: const Key('answer-see'), onTap: () => widget.onSee!(a.see!)),
            if (widget.voice != null) _voiceLine(widget.voice!),
          ]),
        ),
        // closing on one side and the next question on the other, where the thumb is
        Padding(
          padding: const EdgeInsets.fromLTRB(20, 6, 20, 14),
          child: Row(mainAxisAlignment: MainAxisAlignment.spaceBetween, children: [
            FilledButton(key: const Key('answer-close'), style: FilledButton.styleFrom(backgroundColor: OfficeColors.chosen, foregroundColor: OfficeColors.ink, minimumSize: const Size(110, 52)), onPressed: widget.onDone, child: const Text('Close', style: TextStyle(fontSize: 16, fontWeight: FontWeight.w600))),
            VoicePulse(mic: widget.mic, listening: widget.listening, child: Stack(alignment: Alignment.center, children: [OrbView(key: const Key('answer-orb'), size: 72, state: widget.listening ? OrbState.listening : OrbState.rest, onTap: widget.onAgain), const IgnorePointer(child: Icon(Icons.mic_none, color: OfficeColors.paper, size: 28))])),
          ]),
        ),
      ]),
    );
  }
}
