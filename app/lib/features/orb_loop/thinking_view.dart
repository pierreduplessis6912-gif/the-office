// While the person speaks, and while the Office reads their records: the orb alone, and the words they said drifting into place. And the one quiet screen for "I did not catch that".
import 'package:flutter/material.dart';

import '../../core/motion.dart';
import '../../core/office_theme.dart';
import '../../core/ui/drill_sheet.dart';
import '../../core/ui/live_words.dart';
import '../../core/ui/orb_view.dart';
import '../../core/ui/voice_switch.dart';
import '../../core/voice_mode.dart';
import '../../data/speech_input.dart';

class ListeningView extends StatelessWidget {
  const ListeningView({super.key, required this.thinking, required this.heard, required this.onOrb, this.mic, this.voice});
  final VoiceMode? voice;
  final SpeechInput? mic;
  final bool thinking;
  final String heard;
  final VoidCallback onOrb;

  @override
  Widget build(BuildContext context) {
    final words = officeFigure(size: 22).copyWith(fontWeight: FontWeight.w500, height: 1.3);
    return SafeArea(
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 28),
        // as wide as the screen, or the column shrinks to its words and the orb stands to the left
        child: SizedBox(width: double.infinity, child: Column(mainAxisAlignment: MainAxisAlignment.center, children: [
          VoicePulse(mic: mic, listening: !thinking, child: OrbView(state: thinking ? OrbState.thinking : OrbState.listening, size: 200, onTap: thinking ? null : onOrb)),
          const SizedBox(height: 28),
          if (!thinking) LiveWords(mic: mic, textAlign: TextAlign.center, maxHeight: 230, style: words),
          if (heard.isNotEmpty)
            TweenAnimationBuilder<double>(
              key: ValueKey(heard),
              tween: Tween(begin: mic is LiveSpeech ? 1 : 0, end: 1),   // already on the screen while they talked
              duration: OfficeMotion.of(context, OfficeMotion.fade),
              curve: OfficeMotion.curve,
              builder: (_, v, child) => Opacity(opacity: v, child: Transform.translate(offset: Offset(0, 14 * (1 - v)), child: child)),
              child: Text('“$heard”', textAlign: TextAlign.center, maxLines: 8, overflow: TextOverflow.ellipsis, style: words),
            ),
          const SizedBox(height: 14),
          Semantics(liveRegion: true, child: Text(thinking ? 'Reading your records…' : 'Listening… tap the orb when you are done', textAlign: TextAlign.center, style: const TextStyle(fontSize: 14, color: OfficeColors.quiet))),
          if (voice != null) Padding(padding: const EdgeInsets.only(top: 18), child: VoiceSwitch(voice: voice)),
        ])),
      ),
    );
  }
}

class UnclearView extends StatelessWidget {
  const UnclearView({super.key, required this.canSpeak, required this.onTryAgain, required this.onBack, this.why, this.kept, this.onSendAgain, this.onType});

  /// Given when there is no signal to hear with: the words are typed here, and kept until they get through.
  final void Function(String words)? onType;

  /// The words that did not get through, when only the connection was at fault.
  final String? kept;
  final VoidCallback? onSendAgain;
  final String? why;
  final bool canSpeak;
  final VoidCallback onTryAgain;
  final VoidCallback onBack;

  @override
  Widget build(BuildContext context) {
    return SafeArea(
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 28),
        child: Center(child: SingleChildScrollView(child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
          Center(child: OrbView(size: onType == null ? 140 : 100)),
          const SizedBox(height: 28),
          DrillStory(onType != null ? 'There is no signal, so I cannot hear you.' : kept == null ? 'I did not catch that. Nothing was done.' : 'I could not reach your Office.'),
          if (onType != null)
            Padding(
              padding: const EdgeInsets.only(top: 10, bottom: 10),
              child: TextField(key: const Key('no-signal-type'), textInputAction: TextInputAction.send, minLines: 1, maxLines: 4, keyboardType: TextInputType.text, onSubmitted: onType, decoration: const InputDecoration(labelText: 'Type it here', helperText: 'I keep it on this screen, to send when you have signal.', helperMaxLines: 2)),
            )
          else if (kept != null) ...[
            Padding(padding: const EdgeInsets.only(top: 10, bottom: 6), child: Text('“$kept”', key: const Key('kept-words'), maxLines: 6, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 17, height: 1.4, color: OfficeColors.ink))),
            const Padding(padding: EdgeInsets.only(bottom: 6), child: Text('Your words are kept. Sending them again never does anything twice.', style: TextStyle(fontSize: 14, height: 1.4, color: OfficeColors.quiet))),
            DrillAction('Send it again', onTap: onSendAgain ?? onBack),
          ] else if (why != null) Padding(padding: const EdgeInsets.only(top: 10, bottom: 6), child: Text('($why)', key: const Key('unclear-why'), style: const TextStyle(fontSize: 13, color: Color(0xFF6B635C)))),
          if (canSpeak) DrillAction(kept == null ? 'Try again' : 'Say something else', onTap: onTryAgain),
          DrillAction('Back', onTap: onBack),
        ]))),
      ),
    );
  }
}
