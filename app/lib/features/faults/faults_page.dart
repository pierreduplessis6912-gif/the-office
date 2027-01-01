// The faults that were reported (docs/decisions/reliability.md, "A fault, reported by a person"): each with how far it is, its picture, and a way to hand it to whoever fixes it. Somebody on the team sees their own; whoever runs the business sees all of them and says how far they are.
import 'dart:async';
import 'dart:convert';

import 'package:flutter/material.dart';

import '../../core/office_theme.dart';
import '../../core/plain_words.dart';
import '../../data/fault_report.dart';
import '../../data/share_picture.dart';
import '../../data/speech_input.dart';
import 'fault_page.dart';

class FaultsList extends StatefulWidget {
  const FaultsList({super.key, required this.api, this.speech, this.sharer = sharePicture});
  final FaultsApi api;
  final SpeechInput? speech;
  final PictureSharer sharer;

  @override
  State<FaultsList> createState() => _FaultsListState();
}

class _FaultsListState extends State<FaultsList> {
  ({List<SentFault> all, bool mayChange})? _now;
  bool _failed = false;
  String? _said;
  static const TextStyle _quiet = TextStyle(fontSize: 14, color: OfficeColors.quiet, height: 1.35);

  @override
  void initState() {
    super.initState();
    unawaited(_read());
  }

  Future<void> _read() async {
    ({List<SentFault> all, bool mayChange})? got;
    try {
      final r = await widget.api.faults();
      got = parseFaults(r.status, r.body);
    } catch (_) {}
    if (mounted) setState(() { _now = got ?? _now; _failed = got == null; });
  }

  Future<void> _new() async {
    await Navigator.of(context).push(MaterialPageRoute<void>(builder: (_) => FaultPage(api: widget.api, facts: LastSteps.instance.facts(null), speech: widget.speech)));
    if (mounted) await _read();
  }

  Future<void> _state(SentFault f, String to) async {
    var ok = false;
    try {
      ok = (await widget.api.faultState(f.id, to)).status == 200;
    } catch (_) {}
    if (!mounted) return;
    setState(() => _said = ok ? null : 'That could not be kept. Try again.');
    await _read();
  }

  Future<void> _share(SentFault f) async {
    var ok = false;
    try {
      final r = await widget.api.faultPicture(f.id), b = r.body, p = b is Map && b['result'] is Map ? (b['result'] as Map)['picture'] : null;
      ok = p is String && await widget.sharer(base64Decode(p), f.told, 'the-office-fault-${f.id}.png');
    } catch (_) {}
    if (mounted) setState(() => _said = ok ? null : 'It could not be shared. Try again.');
  }

  Widget _one(SentFault f) => Container(
        key: Key('fault-${f.id}'),
        margin: const EdgeInsets.only(bottom: 10),
        padding: const EdgeInsets.fromLTRB(16, 14, 10, 6),
        decoration: BoxDecoration(color: OfficeColors.paper, borderRadius: BorderRadius.circular(18), border: Border.all(color: OfficeColors.line)),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text(f.words.isEmpty ? 'A picture of ${f.page}' : f.words, style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w500)),
          Padding(padding: const EdgeInsets.only(top: 3), child: Text(<String>[faultStateWords(f.state), if (f.page.isNotEmpty) f.page, if (f.on.isNotEmpty) dayWords(f.on), if (f.by.isNotEmpty) f.by].join(' · '), key: Key('fault-words-${f.id}'), style: f.state == 'fixed' ? _quiet.copyWith(color: OfficeColors.good) : _quiet)),
          Wrap(spacing: 4, children: [
            if (f.picture) TextButton(key: Key('fault-share-${f.id}'), onPressed: () => _share(f), child: const Text('Share it')),
            if (_now?.mayChange ?? false)
              if (f.state != 'fixed') TextButton(key: Key('fault-fixed-${f.id}'), onPressed: () => _state(f, 'fixed'), child: const Text('It is fixed')) else TextButton(key: Key('fault-again-${f.id}'), onPressed: () => _state(f, 'new'), child: const Text('It is back')),
          ]),
        ]),
      );

  @override
  Widget build(BuildContext context) {
    final n = _now;
    return RefreshIndicator(
      onRefresh: _read,
      child: ListView(physics: const AlwaysScrollableScrollPhysics(), padding: const EdgeInsets.fromLTRB(20, 10, 20, 24), children: [
        Text(n == null ? 'Reported faults' : n.all.isEmpty ? 'Nothing was reported' : '${n.all.where((f) => f.state != 'fixed').length} still to fix', key: const Key('faults-title'), style: officeFigure(size: 27)),
        const SizedBox(height: 6),
        const Text('Take a screenshot of the page where something is wrong, and tap Report it. On a phone that does not offer that, use the button.', style: _quiet),
        const SizedBox(height: 12),
        OutlinedButton(key: const Key('faults-new'), style: OutlinedButton.styleFrom(minimumSize: const Size.fromHeight(50)), onPressed: _new, child: const Text('Report a fault')),
        const SizedBox(height: 14),
        if (_said != null) Padding(padding: const EdgeInsets.only(bottom: 10), child: Text(_said!, key: const Key('faults-said'), style: const TextStyle(color: OfficeColors.care))),
        if (n == null) Text(_failed ? 'They could not be read. Pull down to try again.' : 'Reading…', style: _quiet) else for (final f in n.all) _one(f),
      ]),
    );
  }
}
