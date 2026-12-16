// OrbReply: a small answer from the orb. The question, quietly, then the orb beside one plain sentence, the figure it is about, and the proof line. The whole reply fades in on the fade duration (not at all when motion is reduced). Tapping the proof line opens what it comes from.
import 'package:flutter/material.dart';

import '../motion.dart';
import '../office_theme.dart';
import 'figure.dart';
import 'orb_view.dart';
import 'proof_line.dart';

class OrbReply extends StatelessWidget {
  const OrbReply({super.key, required this.question, required this.sentence, this.figure, this.figureCaption, this.proof, this.onProof});
  final String question;
  final String sentence;
  final String? figure;
  final String? figureCaption;
  final String? proof;
  final VoidCallback? onProof;

  @override
  Widget build(BuildContext context) {
    return TweenAnimationBuilder<double>(
      tween: Tween(begin: 0, end: 1),
      duration: OfficeMotion.of(context, OfficeMotion.fade),
      curve: OfficeMotion.curve,
      builder: (_, v, child) => Opacity(opacity: v, child: Transform.translate(offset: Offset(0, 8 * (1 - v)), child: child)),
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Align(alignment: Alignment.centerRight, child: Padding(padding: const EdgeInsets.only(left: 48, bottom: 12), child: Text(question, textAlign: TextAlign.right, style: const TextStyle(fontSize: 14, color: OfficeColors.quiet, fontStyle: FontStyle.italic)))),
        Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
          const Padding(padding: EdgeInsets.only(top: 4, right: 12), child: OrbView(size: 44)),
          Expanded(
            child: Semantics(
              liveRegion: true,
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(sentence, style: officeFigure(size: 19).copyWith(fontWeight: FontWeight.w500, height: 1.35)),
                if (figure != null) Padding(padding: const EdgeInsets.only(top: 12), child: Figure(value: figure!, caption: figureCaption ?? '', size: 28)),
                if (proof != null) Padding(padding: const EdgeInsets.only(top: 4), child: ProofLine(text: proof!, onOpen: onProof)),
              ]),
            ),
          ),
        ]),
      ]),
    );
  }
}
