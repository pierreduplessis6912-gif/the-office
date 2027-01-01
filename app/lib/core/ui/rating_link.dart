// "They cannot rate you on Google yet" (docs/decisions/sign-off.md, section 2): where customers rate the business, found and saved in a minute. Google gives that address only to the business itself, so the person fetches it: their place on Google Maps opens, they share it, copy the link and paste it here. Without it the customer's page leaves the step out.
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../data/business_details.dart';
import '../../engine/engine_api.dart';
import '../office_theme.dart';
import 'approval_here.dart';

typedef PlaceOpener = Future<bool> Function(Uri url);
Future<bool> _outside(Uri url) => launchUrl(url, mode: LaunchMode.externalApplication);

/// The line with its button, on the Marketing page and on a finished job.
class RatingSetUp extends StatelessWidget {
  const RatingSetUp({super.key, required this.api, this.onDone});
  final EngineApi api;
  final VoidCallback? onDone;

  @override
  Widget build(BuildContext context) => Container(
        key: const Key('rating-set-up'),
        padding: const EdgeInsets.fromLTRB(14, 12, 14, 12),
        decoration: BoxDecoration(color: OfficeColors.careLight, borderRadius: BorderRadius.circular(16)),
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          const Text('Customers cannot rate you on Google yet', style: TextStyle(fontSize: 15, fontWeight: FontWeight.w600, color: OfficeColors.care)),
          const SizedBox(height: 8),
          FilledButton(
            key: const Key('rating-open'),
            style: FilledButton.styleFrom(minimumSize: const Size(0, 48)),
            onPressed: () async {
              final saved = await Navigator.of(context).push(MaterialPageRoute<bool>(builder: (_) => RatingLinkPage(api: api)));
              if (saved == true) onDone?.call();
            },
            child: const Text('Add your rating link'),
          ),
        ]),
      );
}

class RatingLinkPage extends StatefulWidget {
  const RatingLinkPage({super.key, required this.api, this.opener = _outside});
  final EngineApi api;
  final PlaceOpener opener;

  @override
  State<RatingLinkPage> createState() => _RatingLinkPageState();
}

class _RatingLinkPageState extends State<RatingLinkPage> {
  final TextEditingController _link = TextEditingController();
  BusinessDetails? _on;
  String? _problem;
  bool _busy = false;

  @override
  void initState() {
    super.initState();
    _read();
  }

  @override
  void dispose() {
    _link.dispose();
    super.dispose();
  }

  Future<void> _read() async {
    try {
      final r = await widget.api.read('/engine/business'), d = parseDetails(r.status, r.body).details;
      if (mounted) setState(() => _on = d);
    } catch (_) {}   // the search then opens on Google Maps without a name
  }

  Future<void> _find() async {
    final d = _on, name = d == null ? '' : <String>[d.trading.trim().isEmpty ? d.name.trim() : d.trading.trim(), d.address.trim()].where((w) => w.isNotEmpty).join(', ');
    var open = false;
    try {
      open = await widget.opener(Uri.parse(name.isEmpty ? 'https://www.google.com/maps' : 'https://www.google.com/maps/search/?api=1&query=${Uri.encodeQueryComponent(name)}'));
    } catch (_) {}
    if (!open && mounted) setState(() => _problem = 'Google Maps could not be opened. Open it yourself, and find your business there.');
  }

  Future<void> _paste() async {
    final t = (await Clipboard.getData(Clipboard.kTextPlain))?.text ?? '', found = RegExp(r'https://\S+').firstMatch(t)?.group(0);   // Maps copies the name with it
    if (!mounted) return;
    setState(() {
      if (found == null) {
        _problem = 'There is no link to paste yet. Copy it in Google Maps first.';
      } else {
        _link.text = found;
        _problem = null;
      }
    });
  }

  Future<void> _save() async {
    setState(() { _busy = true; _problem = null; });
    final sent = await sendForm(context, widget.api, 'business.profile.set', <String, Object?>{'reviewLink': _link.text.trim()}, 'Your Google rating link');
    if (!mounted) return;
    if (sent.approved) return Navigator.of(context).pop(true);
    setState(() { _busy = false; _problem = sent.problem; });
  }

  Widget _step(String n, String words) => Padding(
        padding: const EdgeInsets.only(bottom: 10),
        child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [SizedBox(width: 26, child: Text(n, style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w600))), Expanded(child: Text(words, style: const TextStyle(fontSize: 16, height: 1.4)))]),
      );

  @override
  Widget build(BuildContext context) => Scaffold(
        backgroundColor: OfficeColors.daylight,
        appBar: AppBar(title: const Text('Ratings on Google')),
        body: ListView(padding: const EdgeInsets.fromLTRB(20, 14, 20, 110), children: [
          Text('Let customers rate you', style: officeFigure(size: 29)),
          const SizedBox(height: 14),
          _step('1', 'Find your business on Google Maps.'),
          OutlinedButton(key: const Key('rating-find'), style: OutlinedButton.styleFrom(minimumSize: const Size.fromHeight(50)), onPressed: _find, child: const Text('Open Google Maps')),
          const SizedBox(height: 16),
          _step('2', 'Open your own business there, tap Share, then Copy. If you have a review link from your Google business profile, use that: it opens straight on the stars.'),
          _step('3', 'Come back and paste it.'),
          TextField(key: const Key('rating-link'), controller: _link, keyboardType: TextInputType.url, autocorrect: false, onChanged: (_) => setState(() {}), decoration: InputDecoration(labelText: 'Your link', hintText: 'https://maps.app.goo.gl/...', suffixIcon: IconButton(key: const Key('rating-paste'), tooltip: 'Paste', onPressed: _paste, icon: const Icon(Icons.content_paste)))),
          if (_problem != null) Padding(padding: const EdgeInsets.only(top: 10), child: Text(_problem!, key: const Key('rating-problem'), style: const TextStyle(fontSize: 15, color: OfficeColors.care))),
          const SizedBox(height: 16),
          FilledButton(key: const Key('rating-save'), style: FilledButton.styleFrom(minimumSize: const Size.fromHeight(52)), onPressed: _busy || _link.text.trim().isEmpty ? null : _save, child: Text(_busy ? 'One moment…' : 'Save it')),
          const SizedBox(height: 14),
          const Text('Every customer sees it on the page of their finished work, happy or not. Google asks that of everybody. Links you already sent show it too.', style: TextStyle(fontSize: 14, color: OfficeColors.quiet, height: 1.4)),
        ]),
      );
}
