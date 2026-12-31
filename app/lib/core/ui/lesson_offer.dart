// "Should I remember that?" (docs/decisions/lessons.md): under a card that was approved after it had to be put right, when there was an expression in it that this business uses in its own way. The Office only asks; the person may change what it means, and
// nothing is kept until they say so. Kept, it is one of "Your words", where it can be seen and taken away. When there is nothing to learn, which is most of the time, nothing is shown at all.
import 'package:flutter/material.dart';

import '../../data/glossary.dart';
import '../../engine/engine_api.dart';
import '../office_theme.dart';

class Lesson {
  const Lesson(this.term, this.meaning);
  final String term, meaning;

  static Lesson? from(int status, Object? body) {
    final l = status == 200 && body is Map ? body['lesson'] : null;
    if (l is! Map || l['term'] is! String || l['meaning'] is! String) return null;
    return wordProblem(l['term'] as String, l['meaning'] as String) == null ? Lesson(l['term'] as String, l['meaning'] as String) : null;
  }
}

class LessonOffer extends StatefulWidget {
  const LessonOffer({super.key, required this.api, required this.actionId});
  final EngineApi api;
  final int actionId;

  /// Said no to since the app was opened: not asked again.
  static final Set<String> refused = <String>{};

  @override
  State<LessonOffer> createState() => _LessonOfferState();
}

class _LessonOfferState extends State<LessonOffer> {
  final TextEditingController _meaning = TextEditingController();
  Lesson? _lesson;
  bool _busy = false;
  String? _note, _done;

  @override
  void initState() {
    super.initState();
    _read();
  }

  @override
  void dispose() {
    _meaning.dispose();
    super.dispose();
  }

  Future<void> _read() async {
    if (widget.api is! GlossaryWriter) return;
    try {
      final r = await widget.api.read('/engine/lesson?action=${widget.actionId}'), l = Lesson.from(r.status, r.body);
      if (!mounted || l == null || LessonOffer.refused.contains(l.term.toLowerCase())) return;
      _meaning.text = l.meaning;
      setState(() => _lesson = l);
    } catch (_) {
      // nothing is lost: it is only an offer
    }
  }

  Future<void> _keep() async {
    final l = _lesson!, meaning = _meaning.text.trim(), problem = wordProblem(l.term, meaning);
    if (problem != null) return setState(() => _note = problem);
    setState(() {
      _busy = true;
      _note = null;
    });
    String? said;
    var ok = false;
    try {
      final r = await (widget.api as GlossaryWriter).saveWord(l.term, meaning), b = r.body;
      ok = r.status == 200;
      said = b is Map && b['message'] is String ? b['message'] as String : null;
    } catch (_) {}
    if (!mounted) return;
    setState(() {
      _busy = false;
      if (ok) {
        _done = 'I will remember that. It is under Settings, Your words.';
      } else {
        _note = said ?? 'That could not be kept. Try again.';
      }
    });
  }

  void _no() {
    LessonOffer.refused.add(_lesson!.term.toLowerCase());
    setState(() => _lesson = null);
  }

  @override
  Widget build(BuildContext context) {
    final l = _lesson;
    if (l == null) return const SizedBox.shrink();
    if (_done != null) return Padding(padding: const EdgeInsets.only(top: 10), child: Text(_done!, key: const Key('lesson-done'), style: const TextStyle(fontSize: 14, color: OfficeColors.quiet)));
    return Padding(
      padding: const EdgeInsets.only(top: 14),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, mainAxisSize: MainAxisSize.min, children: [
        Text('Should I remember that? When you say “${l.term}”, you mean:', key: const Key('lesson-ask'), style: const TextStyle(fontSize: 15, height: 1.4, color: OfficeColors.ink)),
        TextField(key: const Key('lesson-meaning'), controller: _meaning, enabled: !_busy, minLines: 1, maxLines: 3, maxLength: 300, decoration: const InputDecoration(counterText: '')),
        if (_note != null) Padding(padding: const EdgeInsets.only(top: 8), child: Text(_note!, key: const Key('lesson-note'), style: const TextStyle(color: OfficeColors.care))),
        const SizedBox(height: 8),
        Wrap(spacing: 6, crossAxisAlignment: WrapCrossAlignment.center, children: [
          FilledButton.tonal(key: const Key('lesson-keep'), onPressed: _busy ? null : _keep, child: Text(_busy ? 'One moment…' : 'Remember it')),
          TextButton(key: const Key('lesson-no'), onPressed: _busy ? null : _no, child: const Text('No', style: TextStyle(color: OfficeColors.ink))),
        ]),
      ]),
    );
  }
}
