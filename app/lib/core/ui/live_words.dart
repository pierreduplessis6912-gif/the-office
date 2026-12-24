// While a person talks: their words as they are heard, and the orb moving with their voice (docs/decisions/orb-hearing.md). A microphone that cannot show its words leaves both as they were.
import 'package:flutter/widgets.dart';

import '../../accessibility.dart';
import '../../data/speech_input.dart';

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
