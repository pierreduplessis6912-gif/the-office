// The review (GET /engine/review): a language model reads what the engine found needs attention and writes what to do first and why. It only SUGGESTS: nothing here records or approves anything, and the
// kind, title and record of each suggestion come from the engine; the app only displays them. A person acts by opening the record and using its normal action, which is held for approval as always.
import 'package:flutter/material.dart';

import 'engine_api.dart';
import 'pack_rooms.dart' show HistoryPage;

class ReviewSuggestion {
  final String title;
  final String say;
  final String why;
  final String refKind;
  final int refId;
  const ReviewSuggestion(this.title, this.say, this.why, [this.refKind = '', this.refId = 0]);

  /// Only records that already have a page to open (a service case or an asset) can be opened from here; the rest are read in the suggestion's own words. Opening records nothing.
  bool get openable => (refKind == 'case' || refKind == 'asset' || refKind == 'lead') && refId > 0;
}

class ReviewResult {
  final List<ReviewSuggestion> suggestions;
  final bool available;
  final String note;
  const ReviewResult(this.suggestions, this.available, this.note);
}

ReviewResult? parseReview(int status, Object? body) {
  if (status != 200 || body is! Map || body['status'] != 'ok' || body['result'] is! Map) return null;
  final r = body['result'] as Map;
  String s(Object? v) => v is String ? v : '';
  final out = <ReviewSuggestion>[];
  final raw = r['suggestions'];
  if (raw is List) {
    for (final e in raw) {
      if (e is! Map) continue;
      final say = s(e['say']);
      if (say.isEmpty) continue;
      final ref = e['ref'];
      out.add(ReviewSuggestion(s(e['title']), say, s(e['why']), ref is Map ? s(ref['kind']) : '', ref is Map && ref['id'] is int ? ref['id'] as int : 0));
    }
  }
  return ReviewResult(out, r['available'] != false, s(r['note']));
}

class ReviewRoom extends StatefulWidget {
  final EngineApi api;
  const ReviewRoom({super.key, required this.api});

  @override
  State<ReviewRoom> createState() => _ReviewRoomState();
}

class _ReviewRoomState extends State<ReviewRoom> {
  ReviewResult? _result;
  bool _loading = false;
  bool _failed = false;

  Future<void> _run() async {
    setState(() {
      _loading = true;
      _failed = false;
    });
    ReviewResult? parsed;
    try {
      final r = await widget.api.read('/engine/review');
      parsed = parseReview(r.status, r.body);
    } catch (_) {
      parsed = null;
    }
    if (!mounted) return;
    setState(() {
      _result = parsed;
      _failed = parsed == null;
      _loading = false;
    });
  }

  @override
  Widget build(BuildContext context) {
    final result = _result;
    return ListView(key: const Key('review-list'), padding: const EdgeInsets.fromLTRB(20, 12, 20, 88), children: [
      FilledButton.icon(key: const Key('review-run'), onPressed: _loading ? null : _run, icon: const Icon(Icons.auto_awesome_outlined), label: Text(result == null ? 'Review my business' : 'Review again')),
      const SizedBox(height: 8),
      const Text('Suggestions only. Nothing is recorded or approved by this.', key: Key('review-only-suggests')),
      if (_loading) const Padding(padding: EdgeInsets.all(24), child: Center(child: CircularProgressIndicator(key: Key('review-loading')))),
      if (_failed) const Padding(padding: EdgeInsets.all(16), child: Text('The review could not be loaded.', key: Key('review-failed'))),
      if (result != null && !_loading) ...[
        if (result.note.isNotEmpty) Padding(padding: const EdgeInsets.symmetric(vertical: 12), child: Text(result.note, key: const Key('review-note'))),
        for (final s in result.suggestions)
          Card(child: ListTile(key: const Key('review-suggestion'), title: Text(s.say), subtitle: Text(s.title.isEmpty ? s.why : '${s.why}\n${s.title}'), isThreeLine: s.title.isNotEmpty,
            trailing: s.openable ? TextButton(key: const Key('review-open'), onPressed: () => Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => HistoryPage(api: widget.api, kind: s.refKind, id: s.refId, name: s.title))), child: const Text('Open')) : null)),
      ],
    ]);
  }
}
