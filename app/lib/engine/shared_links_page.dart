// THE LINKS SENT FOR ONE DOCUMENT. What the business has sent a customer or supplier (GET /engine/shares?document=<id>): when each was made and by whom, whether the person has opened it and when, and whether it still works. A link can be stopped at once, or all of
// them (POST /engine/shares/revoke): stopping protects the business, so it is never held for approval. The engine keeps all of it as recorded facts and shows it on the document's history too; this page only reads and asks.
import 'package:flutter/material.dart';

import 'engine_api.dart';

class SharedLink {
  final String shareId, status, createdAt;
  final String? createdBy, firstOpenedAt, lastOpenedAt, revokedAt, revokedBy, reason;
  final int opens;
  const SharedLink({required this.shareId, required this.status, required this.createdAt, required this.createdBy, required this.opens, required this.firstOpenedAt, required this.lastOpenedAt, required this.revokedAt, required this.revokedBy, required this.reason});

  bool get active => status == 'active';
}

/// The links the engine listed, newest first, or null when the answer cannot be read. [message] carries the engine's own words when it refused.
({List<SharedLink>? links, String? message}) parseSharedLinks(int status, Object? body) {
  if (body is! Map) return (links: null, message: null);
  if (status != 200 || body['status'] != 'ok' || body['result'] is! Map || (body['result'] as Map)['shares'] is! List) return (links: null, message: body['message'] is String ? body['message'] as String : null);
  String? text(Object? v) => v is String && v.isNotEmpty ? v : null;
  final out = <SharedLink>[];
  for (final item in (body['result'] as Map)['shares'] as List) {
    if (item is! Map) continue;
    final id = text(item['shareId']), st = text(item['status']), at = text(item['createdAt']);
    if (id == null || st == null || at == null) continue;
    final opens = item['opens'];
    out.add(SharedLink(shareId: id, status: st, createdAt: at, createdBy: text(item['createdBy']), opens: opens is int ? opens : 0, firstOpenedAt: text(item['firstOpenedAt']), lastOpenedAt: text(item['lastOpenedAt']), revokedAt: text(item['revokedAt']), revokedBy: text(item['revokedBy']), reason: text(item['reason'])));
  }
  return (links: out, message: null);
}

/// A time as the engine keeps it ("2026-11-30 11:04:12"), shown to the minute.
String shortTime(String t) => t.length >= 16 ? t.substring(0, 16).replaceFirst('T', ' ') : t;

String opensWords(SharedLink l) => l.opens == 0 ? 'Not opened yet' : l.opens == 1 ? 'Opened ${shortTime(l.firstOpenedAt ?? '')}' : 'Opened ${l.opens} times, last ${shortTime(l.lastOpenedAt ?? '')}';

String statusWords(String s) => switch (s) { 'active' => 'Working', 'revoked' => 'Stopped', 'expired' => 'Expired', _ => s };

class SharedLinksPage extends StatefulWidget {
  final EngineApi api;
  final int documentId;
  const SharedLinksPage({super.key, required this.api, required this.documentId});

  @override
  State<SharedLinksPage> createState() => _SharedLinksPageState();
}

class _SharedLinksPageState extends State<SharedLinksPage> {
  List<SharedLink>? _links;
  String? _message;
  bool _loading = true, _busy = false;
  String? _problem;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() => _loading = true);
    ({List<SharedLink>? links, String? message}) p;
    try {
      final r = await widget.api.read('/engine/shares?document=${widget.documentId}');
      p = parseSharedLinks(r.status, r.body);
    } catch (_) {
      p = (links: null, message: null);
    }
    if (!mounted) return;
    setState(() {
      _loading = false;
      _links = p.links;
      _message = p.links == null ? (p.message ?? 'The links could not be loaded. Try again.') : null;
    });
  }

  Future<void> _stop({String? shareId}) async {
    setState(() {
      _busy = true;
      _problem = null;
    });
    String? problem;
    try {
      final r = await widget.api.revokeShares(documentId: widget.documentId, shareId: shareId);
      final ok = r.status == 200 && r.body is Map && (r.body as Map)['status'] == 'ok';
      if (!ok) problem = r.body is Map && (r.body as Map)['message'] is String ? (r.body as Map)['message'] as String : 'That could not be stopped. Try again.';
    } catch (_) {
      problem = 'That could not be stopped. Try again.';
    }
    if (!mounted) return;
    setState(() {
      _busy = false;
      _problem = problem;
    });
    await _load();
  }

  Widget _row(SharedLink l) => Card(
        key: Key('link-${l.shareId}'),
        child: Padding(
          padding: const EdgeInsets.all(12),
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Row(children: [
              Chip(label: Text(statusWords(l.status), key: Key('link-status-${l.shareId}'))),
              const SizedBox(width: 8),
              Expanded(child: Text(opensWords(l), key: Key('link-opens-${l.shareId}'))),
            ]),
            const SizedBox(height: 4),
            Text('Made ${shortTime(l.createdAt)}${l.createdBy == null ? '' : ' by ${l.createdBy}'}', style: const TextStyle(fontSize: 12, color: Color(0xFF8A8A90))),
            if (l.status == 'revoked') Text('Stopped ${shortTime(l.revokedAt ?? '')}${l.revokedBy == null ? '' : ' by ${l.revokedBy}'}${l.reason == null ? '' : ' · ${l.reason}'}', style: const TextStyle(fontSize: 12, color: Color(0xFF8A8A90))),
            if (l.active) Align(alignment: Alignment.centerRight, child: TextButton(key: Key('link-stop-${l.shareId}'), onPressed: _busy ? null : () => _stop(shareId: l.shareId), child: const Text('Stop this link'))),
          ]),
        ),
      );

  @override
  Widget build(BuildContext context) {
    final links = _links;
    final active = links?.where((l) => l.active).length ?? 0;
    Widget body;
    if (_loading) {
      body = const Center(child: CircularProgressIndicator());
    } else if (links == null) {
      body = Center(child: Padding(padding: const EdgeInsets.all(16), child: Column(mainAxisSize: MainAxisSize.min, children: [
        Text(_message ?? '', key: const Key('links-refused'), textAlign: TextAlign.center),
        TextButton(key: const Key('links-retry'), onPressed: _load, child: const Text('Try again')),
      ])));
    } else if (links.isEmpty) {
      body = const Center(child: Text('No link has been sent for this document yet.', key: Key('links-empty')));
    } else {
      body = ListView(padding: const EdgeInsets.fromLTRB(12, 12, 12, 88), children: [
        if (active > 1) Padding(padding: const EdgeInsets.only(bottom: 8), child: OutlinedButton(key: const Key('links-stop-all'), onPressed: _busy ? null : () => _stop(), child: Text('Stop all $active working links'))),
        if (_problem != null) Padding(padding: const EdgeInsets.only(bottom: 8), child: Text(_problem!, key: const Key('links-problem'), style: const TextStyle(color: Color(0xFFB3261E)))),
        for (final l in links) _row(l),
      ]);
    }
    return Scaffold(appBar: AppBar(title: const Text('Links sent')), body: SafeArea(child: body));
  }
}
