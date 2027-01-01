// THE LINKS SENT TO CUSTOMERS (docs/decisions/platform-and-operations.md, "Links you sent"): all of them (Settings), or those of one document with the versions it replaced (the Links button on it). For each: what it opens and for whom, when it was made, whether the person opened it, and
// whether it still works. A link can be stopped at once: stopping protects the business, so it is never held for approval, but it cannot be undone, so it is asked. The engine keeps all of it as recorded facts; this page only reads and asks.
import 'package:flutter/material.dart';

import '../core/office_theme.dart';
import '../core/plain_words.dart';
import '../core/ui/crumb.dart';
import 'engine_api.dart';

class SharedLink {
  final String shareId, status, createdAt;
  final String? createdBy, firstOpenedAt, lastOpenedAt, revokedAt, revokedBy, reason;
  final int opens;

  /// What it opens, for whom, and whether that was replaced by a newer version since.
  final int? documentId;
  final String? title, to;
  final bool replaced;
  const SharedLink({this.documentId, this.title, this.to, this.replaced = false, required this.shareId, required this.status, required this.createdAt, required this.createdBy, required this.opens, required this.firstOpenedAt, required this.lastOpenedAt, required this.revokedAt, required this.revokedBy, required this.reason});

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
    out.add(SharedLink(documentId: item['documentId'] is int ? item['documentId'] as int : null, title: text(item['title']), to: text(item['to']), replaced: item['replaced'] == true, shareId: id, status: st, createdAt: at, createdBy: text(item['createdBy']), opens: opens is int ? opens : 0, firstOpenedAt: text(item['firstOpenedAt']), lastOpenedAt: text(item['lastOpenedAt']), revokedAt: text(item['revokedAt']), revokedBy: text(item['revokedBy']), reason: text(item['reason'])));
  }
  return (links: out, message: null);
}

/// A time as the engine keeps it ("2026-11-30 11:04:12", the world's clock), as a person writes it on this phone's clock.
String shortTime(String t) => momentWords(t.contains('T') ? t : '${t.replaceFirst(' ', 'T')}Z');

String opensWords(SharedLink l) => l.opens == 0 ? 'Not opened yet' : l.opens == 1 ? 'Opened ${shortTime(l.firstOpenedAt ?? '')}' : 'Opened ${l.opens} times, last ${shortTime(l.lastOpenedAt ?? '')}';

String statusWords(String s) => switch (s) { 'active' => 'Working', 'revoked' => 'Stopped', 'expired' => 'Expired', _ => s };

/// A page of its own, for one document.
class SharedLinksPage extends StatelessWidget {
  const SharedLinksPage({super.key, required this.api, this.documentId, this.from = 'Back'});
  final EngineApi api;
  final int? documentId;

  /// Where the way back leads.
  final String from;

  @override
  Widget build(BuildContext context) => Scaffold(
        backgroundColor: OfficeColors.daylight,
        body: SafeArea(
          child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            Padding(padding: const EdgeInsets.fromLTRB(20, 12, 20, 0), child: Crumb(path: <String>[from, 'Links sent'], onBack: (_) => Navigator.of(context).maybePop())),
            Expanded(child: SharedLinks(api: api, documentId: documentId)),
          ]),
        ),
      );
}

/// The list itself: every link when no document is named.
class SharedLinks extends StatefulWidget {
  const SharedLinks({super.key, required this.api, this.documentId});
  final EngineApi api;
  final int? documentId;

  @override
  State<SharedLinks> createState() => _SharedLinksState();
}

class _SharedLinksState extends State<SharedLinks> {
  static const TextStyle _quiet = TextStyle(fontSize: 14, height: 1.35, color: OfficeColors.quiet);
  List<SharedLink>? _links;
  String? _message, _problem;
  bool _loading = true, _busy = false;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    ({List<SharedLink>? links, String? message}) p;
    try {
      final r = await widget.api.read(widget.documentId == null ? '/engine/shares' : '/engine/shares?document=${widget.documentId}');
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

  /// One link, or with none named every link of the document.
  Future<void> _stop(int? documentId, {SharedLink? link}) async {
    if (documentId == null) return;
    final sure = await showDialog<bool>(
      context: context,
      builder: (c) => AlertDialog(
        title: Text(link == null ? 'Stop all these links?' : 'Stop this link?', style: officeFigure(size: 22)),
        content: Text('${link?.to ?? 'The customer'} will not be able to open ${link?.title == null ? 'it' : link!.title!.replaceFirstMapped(RegExp('^.'), (m) => m[0]!.toLowerCase())} with ${link == null ? 'them' : 'it'} any more. This cannot be undone, but you can send a new link.'),
        actions: [
          TextButton(key: const Key('link-keep'), onPressed: () => Navigator.of(c).pop(false), child: const Text('Leave it', style: TextStyle(color: OfficeColors.quiet))),
          TextButton(key: const Key('link-sure'), onPressed: () => Navigator.of(c).pop(true), child: const Text('Stop it')),
        ],
      ),
    );
    if (sure != true || !mounted) return;
    setState(() {
      _busy = true;
      _problem = null;
    });
    String? problem;
    try {
      final r = await widget.api.revokeShares(documentId: documentId, shareId: link?.shareId), body = r.body;
      if (r.status != 200 || body is! Map || body['status'] != 'ok') problem = body is Map && body['message'] is String ? body['message'] as String : 'That could not be stopped. Try again.';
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

  Widget _row(SharedLink l) => Container(
        key: Key('link-${l.shareId}'),
        decoration: const BoxDecoration(border: Border(bottom: BorderSide(color: OfficeColors.line))),
        padding: const EdgeInsets.fromLTRB(0, 12, 0, 6),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          if (l.title != null)
            Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Expanded(child: Text(l.to ?? l.title!, style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w600, height: 1.3))),
              const SizedBox(width: 12),
              Text(l.to == null ? '' : l.title!, style: _quiet),
            ]),
          Text(opensWords(l), key: Key('link-opens-${l.shareId}'), style: TextStyle(fontSize: 14, height: 1.35, color: l.opens > 0 ? const Color(0xFF2F6B46) : OfficeColors.quiet)),
          Text('Made ${shortTime(l.createdAt)}${l.createdBy == null ? '' : ' by ${l.createdBy}'}', style: _quiet),
          if (l.replaced) const Text('This is an older version of the quote. It only says there is a newer one.', style: _quiet),
          if (l.status == 'revoked') Text('Stopped ${shortTime(l.revokedAt ?? '')}${l.revokedBy == null ? '' : ' by ${l.revokedBy}'}${l.reason == null ? '' : ', ${l.reason}'}', style: _quiet),
          // a stopped one has said so on the line above
          if (l.status == 'revoked') const SizedBox(height: 6) else Row(children: [
            Expanded(child: Text(statusWords(l.status), key: Key('link-status-${l.shareId}'), style: TextStyle(fontSize: 14, fontWeight: FontWeight.w600, color: l.active ? OfficeColors.ink : OfficeColors.quiet))),
            if (l.active) TextButton(key: Key('link-stop-${l.shareId}'), onPressed: _busy ? null : () => _stop(l.documentId ?? widget.documentId, link: l), child: const Text('Stop this link')) else const SizedBox(height: 30),
          ]),
        ]),
      );

  @override
  Widget build(BuildContext context) {
    final links = _links;
    if (_loading) return const Padding(padding: EdgeInsets.all(20), child: Text('Reading…', style: _quiet));
    if (links == null) {
      return Padding(
        padding: const EdgeInsets.all(20),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text(_message ?? '', key: const Key('links-refused')),
          TextButton(key: const Key('links-retry'), onPressed: _load, child: const Text('Try again')),
        ]),
      );
    }
    final working = links.where((l) => l.active).toList(), over = links.where((l) => !l.active).toList(), one = widget.documentId != null;
    return ListView(padding: const EdgeInsets.fromLTRB(20, 8, 20, 24), children: [
      if (links.isEmpty) Text(one ? 'No link has been sent for this yet.' : 'No links yet. When you send a quote or an invoice, its link is listed here.', key: const Key('links-empty'), style: const TextStyle(fontSize: 16, height: 1.4)),
      if (_problem != null) Padding(padding: const EdgeInsets.only(bottom: 8), child: Text(_problem!, key: const Key('links-problem'), style: const TextStyle(color: OfficeColors.care))),
      if (one && working.length > 1) Align(alignment: Alignment.centerLeft, child: OutlinedButton(key: const Key('links-stop-all'), onPressed: _busy ? null : () => _stop(widget.documentId), child: Text('Stop all ${working.length} working links'))),
      for (final l in working) _row(l),
      if (over.isNotEmpty) Padding(padding: const EdgeInsets.only(top: 22, bottom: 2), child: Text('No longer working', style: officeFigure(size: 18))),
      for (final l in over) _row(l),
    ]);
  }
}
