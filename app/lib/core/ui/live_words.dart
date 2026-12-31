// What a person says: what they asked stands above its answer in a bubble (drawn 2026-12-31), and while they talk: their words as they are heard, and the orb moving with their voice (docs/decisions/orb-hearing.md). A microphone that cannot show its words leaves both as they were.
import 'package:flutter/widgets.dart';

import '../../accessibility.dart';
import '../../data/speech_input.dart';
import '../office_theme.dart';

/// The question as it was heard or typed, on the side of the person who asked it.
class AskedBubble extends StatelessWidget {
  const AskedBubble(this.words, {super.key});
  final String words;

  @override
  Widget build(BuildContext context) => Align(
        alignment: Alignment.centerRight,
        child: Container(
          margin: const EdgeInsets.only(left: 44, bottom: 14),
          padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 11),
          decoration: const BoxDecoration(color: OfficeColors.chosen, borderRadius: BorderRadius.only(topLeft: Radius.circular(20), topRight: Radius.circular(20), bottomLeft: Radius.circular(20), bottomRight: Radius.circular(6))),
          child: Text(words.trim(), maxLines: 5, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 16, height: 1.35, color: OfficeColors.ink)),
        ),
      );
}

class LiveWords extends StatelessWidget {
  const LiveWords({super.key, required this.mic, required this.style, this.textAlign = TextAlign.start, this.maxHeight = 120});
  final SpeechInput? mic;
  final TextStyle style;
  final TextAlign textAlign;
  final double maxHeight;

  @override
  Widget build(BuildContext context) {
    final m = mic;
    if (m is! LiveSpeech) return const SizedBox.shrink();
    return ValueListenableBuilder<String>(
      valueListenable: (m as LiveSpeech).soFar,
      builder: (_, words, __) => words.isEmpty
          ? const SizedBox.shrink()
          // a long message keeps its newest words in sight
          : ConstrainedBox(constraints: BoxConstraints(maxHeight: maxHeight), child: SingleChildScrollView(reverse: true, child: Text(words, key: const Key('live-words'), textAlign: textAlign, style: style))),
    );
  }
}

class VoicePulse extends StatelessWidget {
  const VoicePulse({super.key, required this.mic, required this.listening, required this.child});
  final SpeechInput? mic;
  final bool listening;
  final Widget child;

  @override
  Widget build(BuildContext context) {
    final m = mic;
    if (m is! LiveSpeech || reducedMotion(context)) return child;
    return ValueListenableBuilder<double>(
      valueListenable: (m as LiveSpeech).loudness,
      child: child,
      builder: (_, loud, inner) => AnimatedScale(scale: listening ? 1 + 0.16 * loud : 1, duration: const Duration(milliseconds: 120), child: inner),
    );
  }
}
