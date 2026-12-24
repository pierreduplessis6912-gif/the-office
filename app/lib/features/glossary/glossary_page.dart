// Your words (docs/decisions/orb-conversational-bi.md, "The business's glossary"): every word the business uses and what it means by it, taught by asking in the conversation or typed here. A word can be changed (saving the same word
// again replaces what it meant) or removed (it stops being used; the history keeps it). Nothing is guessed: the person types it and presses the button.
import 'package:flutter/material.dart';

import '../../data/glossary.dart';
import '../../engine/engine_api.dart';

class GlossaryPage extends StatefulWidget {
  const GlossaryPage({super.key, required this.api});
  final EngineApi api;

  @override
  State<GlossaryPage> createState() => _GlossaryPageState();
}

class _GlossaryPageState extends State<GlossaryPage> {
  GlossaryData? _data;
  bool _failed = false;
  bool _busy = false;
  String? _message;
  final TextEditingController _term = TextEditingController(), _meaning = TextEditingController();

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void dispose() {
    _term.dispose();
    _meaning.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    try {
      final r = await widget.api.read('/engine/glossary');
      if (!mounted) return;
      final d = parseGlossary(r.status, r.body);
      setState(() { _data = d; _failed = d == null; });
    } catch (_) {
      if (mounted) setState(() => _failed = true);
    }
  }

  Future<void> _save() async {
    final api = widget.api;
    if (api is! GlossaryWriter || _busy) return;
    final problem = wordProblem(_term.text, _meaning.text);
    if (problem != null) {
      setState(() => _message = problem);
      return;
    }
    setState(() { _busy = true; _message = null; });
    String said;
    try {
      final r = await (api as GlossaryWriter).saveWord(_term.text, _meaning.text);
      final b = r.body;
      if (r.status == 200) {
        final replaced = b is Map && b['result'] is Map && (b['result'] as Map)['replaced'] == true;
        said = replaced ? 'Changed. “${_term.text.trim()}” now means what you just said.' : 'Added.';
        _term.clear();
        _meaning.clear();
      } else {
        said = b is Map && b['message'] is String ? b['message'] as String : 'I could not save that word just now.';
      }
    } catch (_) {
      said = 'I could not save that word just now.';
    }
    if (!mounted) return;
    setState(() { _busy = false; _message = said; });
    await _load();
  }

  Future<void> _remove(GlossaryWord w) async {
    if (_busy) return;
    setState(() => _busy = true);
    String? said;
    try {
      final r = await widget.api.withdrawMemory(memoryId: w.id, reason: 'removed from your words');
      said = r.status == 200 ? '“${w.term}” removed. It is no longer used.' : 'I could not remove that word just now.';
    } catch (_) {
      said = 'I could not remove that word just now.';
    }
    if (!mounted) return;
    setState(() { _busy = false; _message = said; });
    await _load();
  }

  void _edit(GlossaryWord w) {
    setState(() { _term.text = w.term; _meaning.text = w.meaning; _message = null; });
  }

  @override
  Widget build(BuildContext context) {
    final data = _data;
    if (data == null && !_failed) return const Center(child: CircularProgressIndicator());
    if (data == null) return const Center(child: Padding(padding: EdgeInsets.all(24), child: Text('I could not load your words just now.')));
    final canWrite = widget.api is GlossaryWriter;
    return ListView(padding: const EdgeInsets.fromLTRB(16, 16, 16, 88), children: <Widget>[
      Text('Your words', style: Theme.of(context).textTheme.titleLarge),
      const SizedBox(height: 4),
      const Text('What you call things and what you mean by it. When you ask something and I do not know a word, I ask, and it lands here once you agree.'),
      const SizedBox(height: 12),
      if (data.words.isEmpty) const Padding(padding: EdgeInsets.symmetric(vertical: 12), child: Text('No words yet.', key: Key('glossary-empty'))),
      for (final w in data.words)
        Card(child: ListTile(
          key: ValueKey<String>('glossary-word-${w.id}'),
          title: Text(w.term),
          subtitle: Text(w.meaning),
          isThreeLine: w.meaning.length > 60,
          onTap: canWrite ? () => _edit(w) : null,
          trailing: TextButton(key: ValueKey<String>('glossary-remove-${w.id}'), onPressed: _busy ? null : () => _remove(w), child: const Text('Remove')),
        )),
      const SizedBox(height: 12),
      Text('Add or change a word', style: Theme.of(context).textTheme.titleMedium),
      if (!canWrite) const Padding(padding: EdgeInsets.only(top: 4), child: Text('Adding words here is not available in this version of the app.')),
      if (canWrite) ...<Widget>[
        TextField(key: const Key('glossary-term'), controller: _term, enabled: !_busy, decoration: const InputDecoration(labelText: 'The word')),
        TextField(key: const Key('glossary-meaning'), controller: _meaning, enabled: !_busy, minLines: 1, maxLines: 3, decoration: const InputDecoration(labelText: 'What it means')),
        const SizedBox(height: 8),
        FilledButton(key: const Key('glossary-save'), onPressed: _busy ? null : _save, child: Text(_busy ? 'Working…' : 'Save')),
        Padding(padding: const EdgeInsets.only(top: 4), child: Text('${data.words.length} of ${data.max} words. Do not put account numbers or passwords here.', style: const TextStyle(fontSize: 12))),
      ],
      if (_message != null) Padding(padding: const EdgeInsets.only(top: 8), child: Text(_message!, key: const Key('glossary-message'))),
    ]);
  }
}
