// What needs attention: the list the engine works out (GET /engine/attention), shown in the engine's own order with its own reason under each line. It only READS; nothing here changes anything.
import 'package:flutter/material.dart';

import '../data/setup_next.dart';
import '../features/setup/setup_card.dart';
import 'assistant_model.dart';
import 'daily_summary.dart' show parseMorningNote;
import 'engine_api.dart';

class AttentionRoom extends StatefulWidget {
  final EngineApi api;

  /// Opens the screen for adding a list (the setup card offers it).
  final VoidCallback? onImport;

  /// Opens the business card's screen, for the setup step that offers it.
  final VoidCallback? onCard;

  /// Opens what a line is about. Null: the lines are only read.
  final void Function(AttentionEntry item)? onOpen;
  const AttentionRoom({super.key, required this.api, this.onImport, this.onOpen, this.onCard});

  /// What a line can be about that has a page of its own.
  static const Set<String> opens = <String>{'after_yes', 'document', 'party', 'job', 'item', 'lead', 'case', 'asset', 'message'};

  @override
  State<AttentionRoom> createState() => _AttentionRoomState();
}

class _AttentionRoomState extends State<AttentionRoom> {
  List<AttentionEntry> _rows = <AttentionEntry>[];
  bool _loading = true;
  bool _failed = false;
  bool _truncated = false;
  List<String> _note = <String>[];
  SetupNext? _setup;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _failed = false;
    });
    ({List<AttentionEntry> items, bool truncated, int count})? parsed;
    try {
      final response = await widget.api.attention();
      parsed = parseAttention(response.status, response.body);
    } catch (_) {
      parsed = null;
    }
    var note = <String>[];
    try {
      final r = await widget.api.read('/engine/reports/morning-note');
      note = parseMorningNote(r.status, r.body, max: 4);
    } catch (_) {
      note = <String>[];
    }
    SetupNext? setup;
    try {
      final r = await widget.api.read('/engine/setup');
      setup = parseSetupNext(r.status, r.body);
    } catch (_) {
      setup = null;
    }
    if (!mounted) return;
    setState(() {
      _setup = setup;
      _note = note;
      _rows = parsed?.items ?? <AttentionEntry>[];
      _truncated = parsed?.truncated ?? false;
      _failed = parsed == null;
      _loading = false;
    });
  }

  VoidCallback? _tap(AttentionEntry i) => widget.onOpen == null || i.refId == null || !AttentionRoom.opens.contains(i.refKind) ? null : () => widget.onOpen!(i);

  Color _colour(String kind) => switch (kind) {
        'bill_overdue' || 'invoice_late' || 'job_overdue' || 'job_snag' => const Color(0xFFB3261E),
        _ => const Color(0xFF6B625B),
      };

  @override
  Widget build(BuildContext context) {
    if (_loading) return const Center(child: CircularProgressIndicator(key: Key('attention-loading')));
    if (_failed) {
      return Center(child: Column(mainAxisSize: MainAxisSize.min, children: [
        const Text('I could not read what needs attention.', key: Key('attention-failed')),
        TextButton(key: const Key('attention-retry'), onPressed: _load, child: const Text('Try again')),
      ]));
    }
    if (_rows.isEmpty && _note.isEmpty && _setup == null) return const Center(child: Text('Nothing needs your attention right now.', key: Key('attention-empty')));
    return RefreshIndicator(
      onRefresh: _load,
      child: ListView(padding: const EdgeInsets.fromLTRB(20, 12, 20, 88), children: [
        if (_setup != null) SetupCard(key: ValueKey<String>('setup-${_setup!.id}'), api: widget.api, next: _setup!, onImport: widget.onImport, onCard: widget.onCard),
        if (_note.isNotEmpty)
          Card(
            key: const Key('morning-note'),
            child: Padding(padding: const EdgeInsets.all(12), child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              const Text('Worth a look', style: TextStyle(fontWeight: FontWeight.w600)),
              for (final t in _note) Padding(padding: const EdgeInsets.only(top: 6), child: Text(t)),
            ])),
          ),
        for (var i = 0; i < _rows.length; i++)
          Card(
            key: Key('attention-row-$i'),
            child: ListTile(
              leading: Icon(Icons.error_outline, color: _colour(_rows[i].kind)),
              title: Text(_rows[i].title, style: const TextStyle(fontWeight: FontWeight.w600)),
              subtitle: _rows[i].detail.isEmpty ? null : Text(_rows[i].detail),
              trailing: _tap(_rows[i]) == null ? null : const Icon(Icons.chevron_right),
              onTap: _tap(_rows[i]),
            ),
          ),
        if (_truncated) const Padding(padding: EdgeInsets.all(8), child: Text('Showing the first part of the list.', key: Key('attention-truncated'), style: TextStyle(fontSize: 12, color: Color(0xFF6B625B)))),
      ]),
    );
  }
}
