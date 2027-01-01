// Your backup (docs/decisions/reliability.md, "It tells you when something stops"): when the business was last copied, how far back the copies go, and anything that is wrong now. What a notification about it opens.
import 'dart:async';

import 'package:flutter/material.dart';

import '../../core/office_theme.dart';
import '../../core/plain_words.dart';
import '../../engine/engine_api.dart';

class BackupPage extends StatefulWidget {
  const BackupPage({super.key, required this.api});
  final EngineApi api;

  @override
  State<BackupPage> createState() => _BackupPageState();
}

typedef _State = ({String? lastAt, int kept, String? oldestAt, List<({String title, String body})> wrong});

_State? _parse(int status, Object? body) {
  final r = status == 200 && body is Map ? body['result'] : null;
  if (r is! Map || r['wrong'] is! List) return null;
  String? t(Object? v) => v is String && v.isNotEmpty ? v : null;
  return (lastAt: t(r['lastAt']), kept: r['kept'] is int ? r['kept'] as int : 0, oldestAt: t(r['oldestAt']), wrong: [for (final w in r['wrong'] as List) if (w is Map && t(w['title']) != null) (title: t(w['title'])!, body: t(w['body']) ?? '')]);
}

class _BackupPageState extends State<BackupPage> {
  _State? _now;
  String? _problem;
  static const TextStyle _quiet = TextStyle(fontSize: 14.5, color: OfficeColors.quiet, height: 1.4);

  @override
  void initState() {
    super.initState();
    unawaited(_read());
  }

  Future<void> _read() async {
    _State? got;
    String? why;
    try {
      final r = await widget.api.read('/engine/business/backup'), b = r.body;
      got = _parse(r.status, b);
      if (got == null && r.status == 403 && b is Map && b['message'] is String) why = b['message'] as String;
    } catch (_) {}
    if (mounted) setState(() { _now = got ?? _now; _problem = got == null ? why ?? 'It could not be read. Pull down to try again.' : null; });
  }

  Widget _line(String name, String value) => Padding(
        padding: const EdgeInsets.symmetric(vertical: 9),
        child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [Expanded(child: Text(name, style: _quiet)), const SizedBox(width: 12), Flexible(child: Text(value, textAlign: TextAlign.right, style: const TextStyle(fontSize: 15.5, fontWeight: FontWeight.w600)))]),
      );

  @override
  Widget build(BuildContext context) {
    final n = _now, title = n == null ? 'Your backup' : n.wrong.isNotEmpty ? 'This needs attention' : n.lastAt == null ? 'The first copy is on its way' : 'Everything is copied';
    return RefreshIndicator(
      onRefresh: _read,
      child: ListView(physics: const AlwaysScrollableScrollPhysics(), padding: const EdgeInsets.fromLTRB(20, 10, 20, 16), children: [
        Text(title, key: const Key('backup-title'), style: officeFigure(size: 27)),
        const SizedBox(height: 8),
        if (n == null) Text(_problem ?? 'Reading…', key: const Key('backup-said'), style: _quiet) else ...[
          for (final w in n.wrong)
            Container(
              margin: const EdgeInsets.only(bottom: 10),
              padding: const EdgeInsets.all(14),
              decoration: BoxDecoration(color: OfficeColors.careLight, borderRadius: BorderRadius.circular(18)),
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [Text(w.title, style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w600)), const SizedBox(height: 3), Text(w.body, style: const TextStyle(fontSize: 14.5, height: 1.4))]),
            ),
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 5),
            decoration: BoxDecoration(color: OfficeColors.paper, borderRadius: BorderRadius.circular(18), border: Border.all(color: OfficeColors.line)),
            child: Column(children: [
              _line('Last copy', n.lastAt == null ? 'Not yet' : momentWords(n.lastAt!)),
              if (n.kept > 0) _line('Copies kept', '${n.kept}'),
              if (n.oldestAt != null) _line('The oldest', dayWords(n.oldestAt!)),
            ]),
          ),
          const SizedBox(height: 14),
          const Text('Your whole business is copied every day: customers, quotes, money, stock, photos, your team and the links your customers hold. The last 14 days are kept, apart from the business itself. If a day is missed, this phone tells you.', style: _quiet),
        ],
      ]),
    );
  }
}
