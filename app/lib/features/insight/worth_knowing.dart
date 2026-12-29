// "Worth knowing", at the top of How is business (docs/decisions/findings.md): one thing at a time, in words, with what it comes to. Show me goes into it on this page; I know puts it away and the next one comes. Nothing at all when nothing stands out, or when it could not be read.
import 'package:flutter/material.dart';

import '../../core/office_theme.dart';
import '../../core/plain_words.dart';
import '../../data/findings.dart';
import '../../data/insight.dart';
import '../../engine/engine_api.dart';

class WorthKnowing extends StatefulWidget {
  const WorthKnowing({super.key, required this.api, required this.onShow});
  final EngineApi api;
  final void Function(InsightAsk ask) onShow;

  @override
  State<WorthKnowing> createState() => _WorthKnowingState();
}

class _WorthKnowingState extends State<WorthKnowing> {
  List<Finding> _all = const <Finding>[];
  int _at = 0;
  bool _busy = false, _failed = false;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    var all = const <Finding>[];
    try {
      final r = await widget.api.read('/engine/insight/worth-knowing');
      all = parseFindings(r.status, r.body);
    } on Object {
      all = const <Finding>[];
    }
    if (mounted) setState(() { _all = all; _at = 0; _busy = false; });
  }

  Future<void> _know(Finding f) async {
    final api = widget.api;
    if (api is! FindingsApi) return;
    setState(() { _busy = true; _failed = false; });
    var kept = false;
    try {
      kept = (await (api as FindingsApi).findingKnown(f.key)).status == 200;
    } on Object {
      kept = false;
    }
    if (!mounted) return;
    if (kept) return _load();
    setState(() { _busy = false; _failed = true; });
  }

  @override
  Widget build(BuildContext context) {
    if (_all.isEmpty) return const SizedBox.shrink();
    final f = _all[_at];
    return Container(
      key: const Key('worth-knowing'),
      margin: const EdgeInsets.only(bottom: 22),
      padding: const EdgeInsets.fromLTRB(16, 14, 16, 6),
      decoration: BoxDecoration(color: OfficeColors.paper, borderRadius: BorderRadius.circular(18), border: Border.all(color: OfficeColors.line)),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        const Text('Worth knowing', style: TextStyle(fontSize: 13, color: OfficeColors.quiet)),
        const SizedBox(height: 4),
        Text(plain(f.says), key: const Key('worth-says'), style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w700, height: 1.3)),
        if (f.more.isNotEmpty) Padding(padding: const EdgeInsets.only(top: 6), child: Text(plain(f.more), key: const Key('worth-more'), style: const TextStyle(fontSize: 15, height: 1.4, color: OfficeColors.ink))),
        if (_failed) const Padding(padding: EdgeInsets.only(top: 6), child: Text('That could not be kept just now. Try again.', key: Key('worth-failed'), style: TextStyle(color: OfficeColors.orb))),
        Wrap(spacing: 4, children: [
          TextButton(key: const Key('worth-show'), style: TextButton.styleFrom(padding: const EdgeInsets.only(right: 12)), onPressed: () => widget.onShow(f.ask), child: const Text('Show me')),
          TextButton(key: const Key('worth-know'), onPressed: _busy ? null : () => _know(f), child: const Text('Thanks, I know')),
          if (_all.length > 1) TextButton(key: const Key('worth-next'), onPressed: () => setState(() => _at = (_at + 1) % _all.length), child: Text(_at == 0 ? 'One more' : 'Back')),
        ]),
      ]),
    );
  }
}
