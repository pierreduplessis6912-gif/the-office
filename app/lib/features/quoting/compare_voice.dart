// The orb on the compare screen: tap it, say "make it 30 percent" (or "add five points", "take it down to 25", "match the quote"), and it hands the margin to the screen, which moves the dial and asks the engine. It only listens and
// understands the number; it never prices anything. What it heard is shown for a moment, so a mistake is plain to see.
import 'package:flutter/material.dart';

import '../../data/spoken_margin.dart';
import '../../data/speech_input.dart';
import '../../data/speech_input_device.dart';

class CompareVoice extends StatefulWidget {
  final SpeechInput? speech;
  final bool enabled;
  final double Function() current;
  final double? quoted;
  final ValueChanged<double> onMargin;
  const CompareVoice({super.key, required this.speech, required this.enabled, required this.current, required this.quoted, required this.onMargin});

  @override
  State<CompareVoice> createState() => _CompareVoiceState();
}

class _CompareVoiceState extends State<CompareVoice> {
  SpeechInput? _speech;
  bool _listening = false;
  String _heard = '';
  String _reply = '';

  Future<void> _tap() async {
    if (!widget.enabled) return;
    final speech = _speech ??= widget.speech ?? DeviceSpeechInput();
    if (_listening) {
      await speech.stop();
      return;
    }
    setState(() {
      _listening = true;
      _heard = '';
      _reply = '';
    });
    String? words;
    try {
      words = await speech.listen();
    } catch (_) {
      words = null;
    }
    if (!mounted) return;
    if (words == null) {
      setState(() {
        _listening = false;
        _reply = 'I could not hear that. Check the microphone and try again.';
      });
      return;
    }
    final result = understandMargin(words, current: widget.current(), quoted: widget.quoted);
    setState(() {
      _listening = false;
      _heard = words!;
      _reply = result.say ?? '';
    });
    if (result.margin != null) widget.onMargin(result.margin!);
  }

  @override
  Widget build(BuildContext context) {
    final line = _listening ? 'Listening\u2026' : (_reply.isNotEmpty ? _reply : (_heard.isNotEmpty ? '\u201C$_heard\u201D' : 'Say it: "make it 30 percent"'));
    return Row(children: [
      Semantics(
        button: true,
        label: 'Say a margin',
        child: GestureDetector(
          key: const Key('compare-mic'),
          onTap: _tap,
          child: Container(
            width: 56,
            height: 56,
            decoration: BoxDecoration(
              shape: BoxShape.circle,
              gradient: RadialGradient(center: const Alignment(-0.3, -0.4), colors: widget.enabled ? const [Color(0xFFFFD59A), Color(0xFFEE8A45), Color(0xFFD2542A)] : const [Color(0xFFE7DBC5), Color(0xFFD9CBB0), Color(0xFFCDBFA6)]),
              boxShadow: _listening ? const [BoxShadow(color: Color(0x66D2542A), blurRadius: 18, spreadRadius: 4)] : const [],
            ),
            child: const Icon(Icons.mic, color: Color(0xFF2A1A0E)),
          ),
        ),
      ),
      const SizedBox(width: 12),
      Expanded(child: Text(line, key: const Key('compare-heard'), style: const TextStyle(fontSize: 14, color: Color(0xFF4A4034)))),
    ]);
  }
}
