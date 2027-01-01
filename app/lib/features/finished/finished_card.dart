// The finished work on the job's page (docs/decisions/sign-off.md): send the customer its photos and the sign-off with their invoice, what they said, whether it may be shown, and the post. It holds nothing up: the invoice goes when the work is done.
import 'package:flutter/material.dart';

import '../../core/office_theme.dart';
import '../../core/plain_words.dart';
import '../../core/records_changed.dart';
import '../../core/ui/kept_file.dart';
import '../../data/approvable.dart' show HeldEdits;
import '../../data/sign_off.dart';
import '../../engine/engine_api.dart';
import '../../engine/print_button.dart' show openShareSheet;
import 'post_page.dart';
import 'post_picture.dart' show PostPlace, placeNames;

class FinishedCard extends StatefulWidget {
  const FinishedCard({super.key, required this.api, required this.jobId});
  final EngineApi api;
  final int jobId;

  @override
  State<FinishedCard> createState() => _FinishedCardState();
}

class _FinishedCardState extends State<FinishedCard> with ReloadOnChange<FinishedCard> {
  SignOff? _s;
  String? _problem;
  bool _busy = false;

  @override
  void initState() {
    super.initState();
    _read();
  }

  @override
  void reload() => _read();

  Future<void> _read() async {
    try {
      final r = await (widget.api as SignOffApi).jobSignOff(widget.jobId), s = parseSignOff(r.status, r.body);
      if (mounted && s != null) setState(() => _s = s);
    } catch (_) {}   // the rest of the job's page stands without it
  }

  Future<void> _allow(bool yes) async {
    if (yes) {
      final sure = await showDialog<bool>(context: context, builder: (d) => AlertDialog(title: Text('Did ${_s!.customer} say yes?'), content: const Text('Photos of somebody\'s home are theirs to say yes to. It is written down that you asked them.'), actions: [TextButton(onPressed: () => Navigator.of(d).pop(false), child: const Text('Not yet')), FilledButton(key: const Key('finished-asked'), onPressed: () => Navigator.of(d).pop(true), child: const Text('Yes, they did'))]));
      if (sure != true || !mounted) return;
    }
    setState(() { _busy = true; _problem = null; });
    String? why;
    try {
      final r = await (widget.api as SignOffApi).jobShow(<String, Object?>{'jobId': widget.jobId, 'allowed': yes});
      if (r.status != 200) why = r.body is Map && (r.body as Map)['message'] is String ? (r.body as Map)['message'] as String : 'That could not be kept. Try again.';
    } catch (_) {
      why = 'That could not be kept. Try again.';
    }
    if (!mounted) return;
    setState(() { _busy = false; _problem = why; });
    await _read();
  }

  static const TextStyle _quiet = TextStyle(fontSize: 15, color: OfficeColors.quiet, height: 1.35);
  Widget _line(IconData icon, Color color, String words, {Key? key}) => Padding(padding: const EdgeInsets.only(bottom: 8), child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [Icon(icon, size: 20, color: color), const SizedBox(width: 10), Expanded(child: Text(words, key: key, style: const TextStyle(fontSize: 15, height: 1.35)))]));

  @override
  Widget build(BuildContext context) {
    final s = _s;
    if (s == null || !s.done) return const SizedBox.shrink();
    final post = s.after.isNotEmpty && widget.api is HeldEdits, said = s.signedBy != null || s.problems.isNotEmpty;
    return Container(
      key: const Key('finished-card'),
      margin: const EdgeInsets.only(top: 18),
      padding: const EdgeInsets.fromLTRB(18, 16, 18, 16),
      decoration: BoxDecoration(color: OfficeColors.paper, borderRadius: BorderRadius.circular(22), border: Border.all(color: OfficeColors.line)),
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Text(s.signedBy != null ? '${s.customer} is happy with it' : 'The work is finished', style: officeFigure(size: 21)),
        const SizedBox(height: 10),
        if (s.signedBy != null) _line(Icons.check_circle_outline, OfficeColors.good, 'Signed off by ${s.signedBy}${s.signedOn == null ? '' : ', ${dayWords(s.signedOn!)}'}', key: const Key('finished-signed')),
        for (final p in s.problems) _line(Icons.error_outline, OfficeColors.care, 'They said: ${p.note}', key: const Key('finished-problem')),
        if (widget.api case final HeldEdits kept) for (final p in s.problems) if (p.photo case final int id) Padding(padding: const EdgeInsets.only(left: 30, bottom: 10), child: SizedBox(key: Key('finished-problem-photo-$id'), height: 160, child: ClipRRect(borderRadius: BorderRadius.circular(14), child: KeptFile(load: () => kept.evidencePhoto(id))))),
        if (!said) Text(s.sendWith == null ? 'Make its invoice first: the photos and the sign-off go with it.' : s.after.isEmpty ? 'Take a photo of the finished work first, if you can: they see it, and sign it off.' : 'Send them the photos. They sign it off on the same page, or say what is not right. The invoice goes with it, and does not wait for it.', key: const Key('finished-next'), style: _quiet),
        if (s.sendWith != null)
          Padding(
            padding: const EdgeInsets.only(top: 10),
            child: said
                ? Align(alignment: Alignment.centerLeft, child: TextButton(key: const Key('finished-send'), style: TextButton.styleFrom(padding: EdgeInsets.zero), onPressed: () => openShareSheet(context, widget.api, 'document/${s.sendWith}', documentId: s.sendWith), child: const Text('Send it again')))
                : FilledButton(key: const Key('finished-send'), style: FilledButton.styleFrom(minimumSize: const Size.fromHeight(50)), onPressed: () => openShareSheet(context, widget.api, 'document/${s.sendWith}', documentId: s.sendWith), child: const Text('Send it to them')),
          ),
        if (s.reviewLink == null) const Padding(padding: EdgeInsets.only(top: 8), child: Text('Paste your Google rating link once, under Settings, Your business details, and they can rate you on the same page.', key: Key('finished-no-google'), style: TextStyle(fontSize: 14, color: OfficeColors.quiet, height: 1.35))),
        if (post) ...[
          const Divider(height: 28, color: OfficeColors.line),
          Text(s.show == true ? 'You may show it to others' : s.show == false ? 'Not to be shown' : 'May others see it?', style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w600)),
          const SizedBox(height: 4),
          Text(s.show == true ? (s.showByCustomer ? 'They said yes on their page.' : 'You asked them, and they said yes.') : s.show == false ? (s.showByCustomer ? 'They said no on their page, so it stays private.' : 'You said no.') : 'They are asked on their page once they sign it off. Or ask them yourself.', style: _quiet),
          for (final g in s.shown) Padding(padding: const EdgeInsets.only(top: 4), child: Text('Shared to ${placeNames[PostPlace.values.where((p) => p.name == g.where).firstOrNull] ?? g.where}, ${dayWords(g.on)}', style: _quiet)),
          const SizedBox(height: 10),
          if (s.show == true)
            FilledButton(key: const Key('finished-post'), style: FilledButton.styleFrom(minimumSize: const Size.fromHeight(50)), onPressed: _busy ? null : () async { await Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => PostPage(api: widget.api, work: s))); await _read(); }, child: const Text('Make a post of it'))
          else if (s.show == null || !s.showByCustomer)
            Align(alignment: Alignment.centerLeft, child: TextButton(key: const Key('finished-allow'), style: TextButton.styleFrom(padding: EdgeInsets.zero), onPressed: _busy ? null : () => _allow(true), child: const Text('They said yes to me'))),
          if (s.show == true && !s.showByCustomer) Align(alignment: Alignment.centerLeft, child: TextButton(key: const Key('finished-stop'), style: TextButton.styleFrom(padding: EdgeInsets.zero), onPressed: _busy ? null : () => _allow(false), child: const Text('No longer show it'))),
        ],
        if (_problem != null) Padding(padding: const EdgeInsets.only(top: 8), child: Text(_problem!, key: const Key('finished-trouble'), style: const TextStyle(color: OfficeColors.care))),
      ]),
    );
  }
}
