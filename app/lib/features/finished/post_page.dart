// Show this work? (docs/decisions/sign-off.md, section 3; drawn 2026-12-31). One post for Facebook, Instagram and WhatsApp Status, made of the job's own photos and words the person reads and may change. Nothing goes out by itself: the button opens the phone's share screen, one place at a time, and only once the customer said that it may be shown.
import 'dart:typed_data';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../../core/office_theme.dart';
import '../../core/plain_words.dart';
import '../../core/ui/crumb.dart';
import '../../core/ui/kept_file.dart';
import '../../core/ui/segments.dart';
import '../../data/approvable.dart' show HeldEdits;
import '../../data/business_card.dart' show parseCard;
import '../../data/marketing.dart' show postLink;
import '../../data/share_picture.dart';
import '../../data/sign_off.dart';
import '../../engine/engine_api.dart';
import 'post_picture.dart';
import 'post_preview.dart';

class PostPage extends StatefulWidget {
  const PostPage({super.key, required this.api, required this.work, this.share = sharePost, this.draw = drawPost});
  final EngineApi api;
  final SignOff work;
  final PostSharer share;
  final PostDrawer draw;

  @override
  State<PostPage> createState() => _PostPageState();
}

class _PostPageState extends State<PostPage> {
  late int? _before = widget.work.before.firstOrNull;
  late int _after = widget.work.after.last;
  late final TextEditingController _words = TextEditingController(text: widget.work.words.firstOrNull ?? ''), _short = TextEditingController(text: widget.work.shorts.firstOrNull ?? '');
  int _which = 0, _at = 0, _drawn = 0;
  bool _choosing = false, _busy = false;
  List<Uint8List> _pictures = const <Uint8List>[];

  /// The address that goes with the post in each place, so that who asks is known to come from it; the business card when there is none. And where the business works.
  final Map<PostPlace, String> _links = <PostPlace, String>{};
  late final Future<void> _addresses;
  String? _card, _area;
  String? get _link => _links[_place] ?? _card;
  String? _said, _problem;
  final Set<PostPlace> _done = <PostPlace>{};
  final Map<int, Uint8List> _kept = <int, Uint8List>{};
  PostPlace get _place => PostPlace.values[_at];

  @override
  void initState() {
    super.initState();
    _make();
    _readCard();
    _addresses = _readLinks();
  }

  @override
  void dispose() {
    _words.dispose();
    _short.dispose();
    super.dispose();
  }

  Future<Uint8List?> _bytes(int id) async {
    if (_kept[id] case final Uint8List had) return had;
    final b = await (widget.api as HeldEdits).evidencePhoto(id);
    return b == null || b.isEmpty ? null : _kept[id] = Uint8List.fromList(b);
  }

  Future<void> _readCard() async {
    try {
      final r = await widget.api.read('/engine/card'), card = parseCard(r.status, r.body).state;
      if (mounted && card != null) setState(() { _card = card.form.live ? card.url : null; _area = card.form.text['area']; if (_area?.trim().isEmpty ?? true) _area = null; });
    } catch (_) {}   // the post is as good without it
  }

  Future<void> _readLinks() async {
    for (final p in PostPlace.values) {
      if (p == PostPlace.instagram) continue;   // a link in its words cannot be tapped
      final to = await postLink(widget.api, widget.work.jobId, p.name);
      if (mounted && to != null) setState(() => _links[p] = to);
    }
  }

  /// What goes with the picture: the words, and where Facebook and WhatsApp make a link of it, the page of this post.
  String _all(PostPlace p) => <String>[_words.text.trim(), if (p != PostPlace.instagram && (_links[p] ?? _card) != null) 'Ask us for a quote: ${_links[p] ?? _card}'].where((w) => w.isNotEmpty).join('\n\n');

  Future<void> _make() async {
    final mine = ++_drawn, place = _place;
    setState(() { _pictures = const <Uint8List>[]; _problem = null; });
    try {
      final b = _before == null ? null : await _bytes(_before!), a = await _bytes(_after);
      if (a == null || (_before != null && b == null)) throw StateError('no photo');
      final p = await widget.draw(before: b, after: a, place: place, business: widget.work.business, line: _short.text.trim());
      if (mounted && mine == _drawn) setState(() => _pictures = p);
    } catch (_) {
      if (mounted && mine == _drawn) setState(() => _problem = 'The photos could not be read. Check your signal and try again.');
    }
  }

  void _otherWords() {
    final w = widget.work.words;
    _which = (_which + 1) % w.length;
    _words.text = w[_which];
    if (_which < widget.work.shorts.length) _short.text = widget.work.shorts[_which];
    _place == PostPlace.whatsapp ? _make() : setState(() {});
  }

  Future<void> _go() async {
    final p = _pictures, place = _place;
    if (p.isEmpty || _busy) return;
    setState(() { _busy = true; _said = null; });
    await _addresses.timeout(const Duration(seconds: 6), onTimeout: () {});   // a quick tap still takes its own address along
    final words = _all(place);
    await Clipboard.setData(ClipboardData(text: words));   // some of these apps leave the words out of what is shared
    final went = await widget.share(p, words, 'finished-work');
    var noted = false;
    if (went == Shared.sent) {
      try {
        noted = (await (widget.api as SignOffApi).jobShow(<String, Object?>{'jobId': widget.work.jobId, 'where': place.name, 'photoIds': <int>[if (_before != null) _before!, _after]})).status == 200;
      } catch (_) {}
    }
    if (!mounted) return;
    final next = went == Shared.sent ? PostPlace.values.where((x) => x != place && !_done.contains(x)).firstOrNull : null;
    setState(() {
      _busy = false;
      if (went == Shared.sent) _done.add(place);
      _said = switch (went) {
        Shared.sent => '${placeNames[place]} was opened with it. The words are copied too, in case it left them out.${noted ? '' : ' That it was shown could not be noted here.'}',
        Shared.closed => 'Nothing was shared.',
        Shared.none => 'This device has no share screen. Open The Office on your phone.',
      };
      if (next != null) _at = next.index;
    });
    if (next != null) await _make();
  }

  Widget _pick(String title, List<int> from, int? at, ValueChanged<int> onPick) => from.isEmpty
      ? const SizedBox.shrink()
      : Padding(
          padding: const EdgeInsets.only(top: 12),
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(title, style: const TextStyle(fontSize: 14, color: OfficeColors.quiet)),
            const SizedBox(height: 6),
            Wrap(spacing: 8, runSpacing: 8, children: [
              for (final id in from)
                Semantics(
                  button: true,
                  selected: id == at,
                  label: '$title, photo ${from.indexOf(id) + 1}',
                  child: InkWell(
                    key: Key('post-photo-$id'),
                    onTap: () => onPick(id),
                    child: Container(
                      width: 78,
                      height: 78,
                      decoration: BoxDecoration(borderRadius: BorderRadius.circular(14), border: Border.all(width: 3, color: id == at ? OfficeColors.ink : Colors.transparent)),
                      child: ClipRRect(borderRadius: BorderRadius.circular(11), child: KeptFile(key: ValueKey<int>(id), load: () => _bytes(id))),
                    ),
                  ),
                ),
            ]),
          ]),
        );

  @override
  Widget build(BuildContext context) {
    final w = widget.work, all = _done.length == PostPlace.values.length;
    return Scaffold(
      backgroundColor: OfficeColors.daylight,
      body: SafeArea(
        child: ListView(padding: const EdgeInsets.fromLTRB(20, 12, 20, 24), children: [
          Crumb(path: const <String>['The job', 'Show this work'], onBack: (_) => Navigator.of(context).maybePop()),
          const SizedBox(height: 12),
          Text(all ? 'It is out there' : _done.isEmpty ? 'Show this work?' : 'Now ${placeNames[_place]}', key: const Key('post-title'), style: officeFigure(size: 29)),
          const SizedBox(height: 4),
          Text(w.showByCustomer ? '${w.customer} said yes on their page${w.showOn == null ? '' : ', ${dayWords(w.showOn!)}'}.' : 'You said that ${w.customer} agreed.', style: const TextStyle(fontSize: 16, color: OfficeColors.quiet)),
          const SizedBox(height: 14),
          Segments(keys: 'post-place', names: <String>[for (final p in PostPlace.values) '${placeNames[p]}${_done.contains(p) ? ' ✓' : ''}'], at: _at, onPick: (i) { setState(() { _at = i; _said = null; }); _make(); }),
          const SizedBox(height: 14),
          if (_problem != null)
            Container(
              padding: const EdgeInsets.all(18),
              decoration: BoxDecoration(color: OfficeColors.paper, borderRadius: BorderRadius.circular(22), border: Border.all(color: OfficeColors.line)),
              child: Column(mainAxisSize: MainAxisSize.min, children: [Text(_problem!, key: const Key('post-problem'), textAlign: TextAlign.center), TextButton(onPressed: _make, child: const Text('Try again'))]),
            )
          else
            PostPreview(key: ValueKey<PostPlace>(_place), place: _place, pictures: _pictures, words: _words.text.trim(), business: w.business, area: _area, link: _link),
          const SizedBox(height: 14),
          if (_place == PostPlace.whatsapp)
            Padding(
              padding: const EdgeInsets.only(bottom: 10),
              child: TextField(key: const Key('post-short'), controller: _short, maxLength: 60, textCapitalization: TextCapitalization.sentences, onSubmitted: (_) => _make(), onTapOutside: (_) { FocusScope.of(context).unfocus(); _make(); }, decoration: const InputDecoration(labelText: 'On the picture', counterText: '')),
            ),
          TextField(key: const Key('post-words'), controller: _words, minLines: 2, maxLines: 5, maxLength: 500, textCapitalization: TextCapitalization.sentences, onChanged: (_) => setState(() {}), onTapOutside: (_) => FocusScope.of(context).unfocus(), decoration: const InputDecoration(labelText: 'The words', counterText: '')),
          const SizedBox(height: 10),
          Wrap(spacing: 8, runSpacing: 8, children: [
            if (w.words.length > 1) ActionChip(key: const Key('post-other-words'), label: const Text('Other words'), onPressed: _otherWords),
            if (w.before.length + w.after.length > 1) ActionChip(key: const Key('post-other-photos'), label: Text(_choosing ? 'These photos' : 'Other photos'), onPressed: () => setState(() => _choosing = !_choosing)),
            if (_before != null) ActionChip(key: const Key('post-only-after'), label: const Text('Only the finished work'), onPressed: () { _before = null; _make(); }),
          ]),
          if (_choosing) ...[_pick('Before', w.before, _before, (id) { _before = id; _make(); }), _pick('After', w.after, _after, (id) { _after = id; _make(); })],
          const SizedBox(height: 16),
          if (_said != null) Padding(padding: const EdgeInsets.only(bottom: 10), child: Text(_said!, key: const Key('post-said'), style: const TextStyle(fontSize: 15, height: 1.35))),
          FilledButton(key: const Key('post-go'), style: FilledButton.styleFrom(minimumSize: const Size.fromHeight(54)), onPressed: _pictures.isEmpty || _busy ? null : _go, child: Text(_busy ? 'One moment…' : _done.contains(_place) ? 'Share to ${placeNames[_place]} again' : 'Approve and share to ${placeNames[_place]}')),
          Padding(padding: const EdgeInsets.only(top: 10), child: Text(_place == PostPlace.whatsapp ? 'Your phone\'s share screen opens. Choose WhatsApp there, then My status.' : 'Your phone\'s share screen opens. Choose ${placeNames[_place]} there, and your business page or feed. The words are copied, so you can paste them in.', style: const TextStyle(fontSize: 14, color: OfficeColors.quiet, height: 1.35))),
        ]),
      ),
    );
  }
}
