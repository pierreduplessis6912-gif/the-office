// WHAT THE BUSINESS REMEMBERS. Say or type something worth keeping (a note, a decision, an idea, a measurement, a promise) and find it again by the words used. A memory can be about a customer, supplier or
// document (opened from that record) or about nothing in particular. Remembering is direct and attributed, never held for approval; withdrawing keeps the history. The engine decides who may see what; this
// screen shows exactly what it returns (GET /engine/memory, POST /engine/memory, POST /engine/memory/void).
import 'package:flutter/material.dart';

import 'engine_api.dart';
import 'shared_links_page.dart' show shortTime;

class MemoryItem {
  final int id;
  final String kind, text, at, status;
  final String? author, aboutKind;
  final int? aboutId;
  const MemoryItem({required this.id, required this.kind, required this.text, required this.at, required this.status, required this.author, required this.aboutKind, required this.aboutId});

  bool get active => status == 'active';
}

const memoryKinds = <String>['note', 'decision', 'idea', 'measurement', 'promise'];
String kindWords(String k) => switch (k) { 'note' => 'Note', 'decision' => 'Decision', 'idea' => 'Idea', 'measurement' => 'Measurement', 'promise' => 'Promise', _ => k };

/// The memories the engine listed (newest first), or null when the answer cannot be read. [message] carries the engine's own words when it refused.
({List<MemoryItem>? items, String? message}) parseMemories(int status, Object? body) {
  if (body is! Map) return (items: null, message: null);
  if (status != 200 || body['status'] != 'ok' || body['result'] is! Map || (body['result'] as Map)['memories'] is! List) {
    return (items: null, message: body['message'] is String ? body['message'] as String : null);
  }
  final out = <MemoryItem>[];
  for (final m in (body['result'] as Map)['memories'] as List) {
    if (m is! Map) continue;
    final id = m['id'], text = m['text'], kind = m['kind'], at = m['at'];
    if (id is! int || text is! String || kind is! String || at is! String) continue;
    final s = m['subject'];
    out.add(MemoryItem(
      id: id, kind: kind, text: text, at: at, status: m['status'] is String ? m['status'] as String : 'active',
      author: m['author'] is String ? m['author'] as String : null,
      aboutKind: s is Map && s['kind'] is String ? s['kind'] as String : null,
      aboutId: s is Map && s['id'] is int ? s['id'] as int : null,
    ));
  }
  return (items: out, message: null);
}

String aboutWords(MemoryItem m) => m.aboutKind == null ? 'About nothing in particular' : m.aboutKind == 'party' ? 'About customer or supplier ${m.aboutId}' : 'About document ${m.aboutId}';

class MemoryRoom extends StatefulWidget {
  final EngineApi api;
  /// When both are given the room is about that one record: it lists what is remembered about it and new notes are attached to it.
  final String? aboutKind;
  final int? aboutId;
  final String? aboutTitle;
  const MemoryRoom({super.key, required this.api, this.aboutKind, this.aboutId, this.aboutTitle});

  bool get scoped => aboutKind != null && aboutId != null;

  @override
  State<MemoryRoom> createState() => _MemoryRoomState();
}

class _MemoryRoomState extends State<MemoryRoom> {
  final _ask = TextEditingController(), _say = TextEditingController();
  List<MemoryItem>? _items;
  String? _message, _problem, _kind = 'note';
  bool _loading = true, _busy = false;
  String _asked = '';

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void dispose() {
    _ask.dispose();
    _say.dispose();
    super.dispose();
  }

  String? get _about => widget.scoped ? '${widget.aboutKind}:${widget.aboutId}' : null;

  Future<void> _load() async {
    setState(() => _loading = true);
    ({List<MemoryItem>? items, String? message}) p;
    try {
      final q = _asked.trim();
      if (q.isEmpty && !widget.scoped) {
        p = (items: const <MemoryItem>[], message: null);
      } else {
        final path = q.isNotEmpty ? '/engine/memory?q=${Uri.encodeQueryComponent(q)}${_about == null ? '' : '&about=$_about'}' : '/engine/memory?about=$_about';
        final r = await widget.api.read(path);
        p = parseMemories(r.status, r.body);
      }
    } catch (_) {
      p = (items: null, message: null);
    }
    if (!mounted) return;
    setState(() {
      _loading = false;
      _items = p.items;
      _message = p.items == null ? (p.message ?? 'What is remembered could not be loaded. Try again.') : null;
    });
  }

  Future<void> _remember() async {
    final text = _say.text.trim();
    if (text.isEmpty) return;
    setState(() {
      _busy = true;
      _problem = null;
    });
    String? problem;
    try {
      final r = await widget.api.rememberNote(text: text, kind: _kind ?? 'note', aboutKind: widget.aboutKind, aboutId: widget.aboutId);
      final ok = r.status == 200 && r.body is Map && (r.body as Map)['status'] == 'ok';
      if (!ok) problem = r.body is Map && (r.body as Map)['message'] is String ? (r.body as Map)['message'] as String : 'That could not be remembered. Try again.';
    } catch (_) {
      problem = 'That could not be remembered. Try again.';
    }
    if (!mounted) return;
    setState(() {
      _busy = false;
      _problem = problem;
      if (problem == null) _say.clear();
    });
    if (problem == null && (widget.scoped || _asked.trim().isNotEmpty)) await _load();
  }

  Future<void> _withdraw(MemoryItem m) async {
    setState(() {
      _busy = true;
      _problem = null;
    });
    String? problem;
    try {
      final r = await widget.api.withdrawMemory(memoryId: m.id);
      final ok = r.status == 200 && r.body is Map && (r.body as Map)['status'] == 'ok';
      if (!ok) problem = r.body is Map && (r.body as Map)['message'] is String ? (r.body as Map)['message'] as String : 'That could not be withdrawn. Try again.';
    } catch (_) {
      problem = 'That could not be withdrawn. Try again.';
    }
    if (!mounted) return;
    setState(() {
      _busy = false;
      _problem = problem;
    });
    await _load();
  }

  Widget _card(MemoryItem m) => Card(
        key: Key('memory-${m.id}'),
        child: Padding(
          padding: const EdgeInsets.all(12),
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Row(children: [
              Chip(label: Text(kindWords(m.kind), key: Key('memory-kind-${m.id}'))),
              const SizedBox(width: 8),
              Expanded(child: Text('${shortTime(m.at)}${m.author == null ? '' : ' · ${m.author}'}', style: const TextStyle(fontSize: 12, color: Color(0xFF8A8A90)))),
            ]),
            const SizedBox(height: 6),
            Text(m.text, key: Key('memory-text-${m.id}')),
            if (!widget.scoped) Padding(padding: const EdgeInsets.only(top: 4), child: Text(aboutWords(m), style: const TextStyle(fontSize: 12, color: Color(0xFF8A8A90)))),
            if (m.active) Align(alignment: Alignment.centerRight, child: TextButton(key: Key('memory-withdraw-${m.id}'), onPressed: _busy ? null : () => _withdraw(m), child: const Text('Withdraw'))),
          ]),
        ),
      );

  @override
  Widget build(BuildContext context) {
    final items = _items;
    Widget results;
    if (_loading) {
      results = const Padding(padding: EdgeInsets.all(24), child: Center(child: CircularProgressIndicator()));
    } else if (items == null) {
      results = Padding(padding: const EdgeInsets.all(16), child: Column(children: [
        Text(_message ?? '', key: const Key('memory-refused'), textAlign: TextAlign.center),
        TextButton(key: const Key('memory-retry'), onPressed: _load, child: const Text('Try again')),
      ]));
    } else if (items.isEmpty) {
      results = Padding(padding: const EdgeInsets.all(16), child: Text(
        _asked.trim().isNotEmpty ? 'Nothing remembered uses those words.' : widget.scoped ? 'Nothing is remembered about this yet.' : 'Ask by the words that were used, or remember something below.',
        key: const Key('memory-empty'), textAlign: TextAlign.center));
    } else {
      results = Column(children: [for (final m in items) _card(m)]);
    }
    final title = widget.scoped ? (widget.aboutTitle == null ? 'Notes' : 'Notes: ${widget.aboutTitle}') : 'Memory';
    return Scaffold(
      appBar: widget.scoped ? AppBar(title: Text(title)) : null,
      body: SafeArea(
        child: ListView(padding: const EdgeInsets.fromLTRB(12, 12, 12, 88), children: [
          Row(children: [
            Expanded(child: TextField(key: const Key('memory-ask'), controller: _ask, textInputAction: TextInputAction.search, decoration: InputDecoration(hintText: widget.scoped ? 'Search these notes' : 'What did we say about…', border: const OutlineInputBorder()), onSubmitted: (v) { _asked = v; _load(); })),
            const SizedBox(width: 8),
            IconButton(key: const Key('memory-search'), icon: const Icon(Icons.search), onPressed: () { _asked = _ask.text; _load(); }),
          ]),
          const SizedBox(height: 8),
          results,
          const Divider(height: 24),
          Text(widget.scoped ? 'Remember something about this' : 'Remember something', style: const TextStyle(fontWeight: FontWeight.w600)),
          const SizedBox(height: 8),
          Wrap(spacing: 6, children: [
            for (final k in memoryKinds) ChoiceChip(key: Key('memory-pick-$k'), label: Text(kindWords(k)), selected: _kind == k, onSelected: (_) => setState(() => _kind = k)),
          ]),
          const SizedBox(height: 8),
          TextField(key: const Key('memory-say'), controller: _say, minLines: 2, maxLines: 5, maxLength: 2000, decoration: const InputDecoration(hintText: 'e.g. Mr Mokoena wants the grey grout, not the white', border: OutlineInputBorder())),
          if (_problem != null) Padding(padding: const EdgeInsets.only(bottom: 8), child: Text(_problem!, key: const Key('memory-problem'), style: const TextStyle(color: Color(0xFFB3261E)))),
          Align(alignment: Alignment.centerRight, child: FilledButton(key: const Key('memory-remember'), onPressed: _busy ? null : _remember, child: const Text('Remember'))),
        ]),
      ),
    );
  }
}
