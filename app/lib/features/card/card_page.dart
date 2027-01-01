// THE BUSINESS CARD (docs/decisions/business-card.md): made in a minute from what the business already has, changed with the card itself in view, and sent on WhatsApp or scanned from this screen. A change is held and approved on the spot like any other; the engine decides what may be on it.
import 'dart:typed_data';
import 'dart:ui' as ui;

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../core/office_theme.dart';
import '../../core/orb_answer.dart' show OrbLetter, SendBy;
import '../../core/ui/approval_here.dart';
import '../../core/ui/qr_code.dart';
import '../../data/business_card.dart';
import '../../data/own_card.dart';
import '../../data/share_picture.dart';
import '../../engine/engine_api.dart';
import '../../engine/print_button.dart' show Copier, LinkOpener, sendLetter;
import '../../engine/stationery_room.dart' show StationeryRoom, accentChoices;
import 'card_face.dart';
import 'card_picture.dart';
import 'own_card.dart';

/// The card on a page of its own, wherever it is opened from.
class CardScreen extends StatelessWidget {
  const CardScreen({super.key, required this.api, this.details});
  final EngineApi api;
  final WidgetBuilder? details;

  @override
  Widget build(BuildContext context) => Scaffold(appBar: AppBar(title: const Text('Your business card')), body: SafeArea(child: CardPage(api: api, details: details)));
}

class CardPage extends StatefulWidget {
  const CardPage({super.key, required this.api, this.opener, this.copier, this.sharer, this.details});
  final EngineApi api;
  final LinkOpener? opener;
  final Copier? copier;
  final PictureSharer? sharer;

  /// The page where the business's address and its spot on the map are set.
  final WidgetBuilder? details;

  @override
  State<CardPage> createState() => _CardPageState();
}

class _CardPageState extends State<CardPage> {
  static const Map<String, String> _labels = <String, String>{'headline': 'The line under your name', 'phone': 'Phone', 'whatsapp': 'WhatsApp, if it is another number', 'email': 'Email', 'website': 'Website', 'area': 'Where you work', 'hours': 'When you are open', 'person': 'Your name', 'role': 'What you do, such as Owner'};
  static const Map<String, int> _most = <String, int>{'headline': 80, 'area': 80, 'hours': 80, 'person': 60, 'role': 60};

  final Map<String, TextEditingController> _text = <String, TextEditingController>{for (final k in CardForm.fields) k: TextEditingController()};
  final TextEditingController _services = TextEditingController();
  CardState? _on;
  Uint8List? _logo, _own;   // the logo, and the photo of their own printed card
  CardPhoto? _ownAt;
  String? _readOff;
  ui.Image? _drawn;   // the same logo, ready to be drawn on the picture
  String? _refused, _problem;
  bool _loading = true, _busy = false, _sending = false, _live = true, _address = false, _noEmail = false;
  String _design = 'clean', _accent = '#1F3A5F';

  @override
  void initState() {
    super.initState();
    _load();
  }

  /// The logo as it can be drawn; one that cannot be read is left off, and the first letters stand there.
  static Future<ui.Image?> _drawable(List<int>? bytes) async {
    if (bytes == null) return null;
    try {
      final codec = await ui.instantiateImageCodec(Uint8List.fromList(bytes));
      return (await codec.getNextFrame()).image;
    } catch (_) {
      return null;
    }
  }

  @override
  void dispose() {
    for (final c in _text.values) {
      c.dispose();
    }
    _services.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    ({CardState? state, String? message}) got = (state: null, message: null);
    List<int>? picture;
    try {
      final r = await widget.api.read('/engine/card');
      got = parseCard(r.status, r.body);
      if (got.state?.hasLogo ?? false) picture = await widget.api.brandLogo();
    } catch (_) {}
    final drawn = await _drawable(picture), api = widget.api;
    List<int>? own;
    try {
      if (got.state?.form.picture != null && api is OwnCardApi) own = await (api as OwnCardApi).cardPhoto();
    } catch (_) {}
    if (!mounted) return;
    final s = got.state;
    setState(() {
      _loading = false;
      _on = s;
      _refused = s == null ? got.message ?? 'I could not read your card just now.' : null;
      _logo = picture == null ? null : Uint8List.fromList(picture);
      _drawn = drawn;
      _own = own == null ? null : Uint8List.fromList(own);
      _readOff = null;
      if (s == null) return;
      for (final k in CardForm.fields) {
        _text[k]!.text = s.form.of(k);
      }
      _services.text = s.form.services.join('\n');
      _design = s.form.design;
      _ownAt = s.form.picture;
      _accent = s.form.accent;
      _address = s.form.showAddress;
      _noEmail = s.form.hideEmail;
      // a card that was never made starts switched on: saving it is what makes it one that can be sent
      _live = s.form.live || s.form.of('headline').isEmpty && s.form.services.isEmpty;
    });
  }

  CardForm get _form => CardForm(live: _live, design: _design, accent: _accent, text: <String, String>{for (final e in _text.entries) e.key: e.value.text}, services: servicesFrom(_services.text), showAddress: _address, hideEmail: _noEmail, picture: _ownAt);

  /// Their own card is the card now, and what it says is filled in where nothing stood.
  void _took(OwnCard card) {
    final got = fillFrom(card.read, _form);
    setState(() {
      _own = card.jpeg;
      _ownAt = card.picture;
      _design = 'own';
      for (final e in got.text.entries) {
        _text[e.key]!.text = e.value;
      }
      if (got.services.isNotEmpty) _services.text = got.services.join('\n');
      if (card.colour != null && _accent == '#1F3A5F') _accent = card.colour!;   // only when no colour was chosen yet
      _readOff = <String>[if (got.text.isEmpty && got.services.isEmpty) 'This is your card now.' else 'This is your card now, and I filled in what it says.', ...got.differs, 'Check the words below, then save.'].join(' ');
    });
  }

  Future<void> _save() async {
    final on = _on;
    if (on == null || _busy) return;
    final changes = _form.changesFrom(on.form);
    if (changes.isEmpty) {
      setState(() => _problem = 'Nothing has changed.');
      return;
    }
    setState(() {
      _busy = true;
      _problem = null;
    });
    final sent = await sendForm(context, widget.api, 'business.card.set', changes, 'Changed on the business card screen');
    if (!mounted) return;
    setState(() {
      _busy = false;
      _problem = sent.problem;
    });
    if (sent.approved) await _load();
  }

  void _start(CardStarter s) => setState(() {
        _text['headline']!.text = s.headline;
        _services.text = s.services.join('\n');
      });

  Future<void> _logoPage() => _visit((_) => Scaffold(appBar: AppBar(title: const Text('Logo and documents')), body: SafeArea(child: StationeryRoom(api: widget.api))));

  /// Opens a page that changes what the card is made from, and reads that again afterwards.
  Future<void> _visit(WidgetBuilder page) async {
    await Navigator.of(context).push(MaterialPageRoute<void>(builder: page));
    if (!mounted) return;
    // what was typed here stays: only the logo and the colour are read again
    try {
      final r = await widget.api.read('/engine/card'), now = parseCard(r.status, r.body).state, picture = (now?.hasLogo ?? false) ? await widget.api.brandLogo() : null;
      final drawn = await _drawable(picture);
      if (!mounted || now == null) return;
      setState(() {
        if (_accent == _on?.form.accent) _accent = now.form.accent;
        _on = now;
        _logo = picture == null ? null : Uint8List.fromList(picture);
        _drawn = drawn;
      });
    } catch (_) {}
  }

  /// The newest words at once, not after the ones before them.
  void _say(String words) => ScaffoldMessenger.maybeOf(context)
    ?..removeCurrentSnackBar()
    ..showSnackBar(SnackBar(content: Text(words)));

  CardPicturePainter _picture(CardState on, CardForm form, {bool tap = false}) => CardPicturePainter(name: on.name, form: form, url: on.url, address: on.address, logo: _drawn, tap: tap);

  String _words(String url) => 'Here is our business card. Tap it to call, message or save us:\n$url';

  bool _unsaved(CardState on) {
    if (!on.mayChange || _form.changesFrom(on.form).isEmpty) return false;
    _say('You have changed your card. Save it first, so they get the new one.');
    return true;
  }

  /// Its link: a chat draws the card itself under it (worker/src/preview-picture.ts), and tapping the card opens it. A photo in a chat cannot do that.
  Future<void> _send() async {
    final on = _on;
    if (on != null && !_unsaved(on)) await _sendLink(SendBy.whatsapp);
  }

  /// The card as a photo with a code to scan, for where a link shows no picture; where a picture cannot be shared, the link alone still goes.
  Future<void> _sendPicture() async {
    final on = _on, url = on?.url;
    if (on == null || url == null || _sending) return;
    if (_unsaved(on)) return;
    setState(() => _sending = true);
    var shared = false;
    try {
      final own = on.form.design == 'own' ? _own : null, file = on.name.replaceAll(RegExp(r'[^A-Za-z0-9]+'), '-').replaceAll(RegExp(r'^-+|-+$'), '').toLowerCase();
      shared = await (widget.sharer ?? sharePicture)(own ?? await _picture(on, on.form).png(), _words(url), '${file.isEmpty ? 'business' : file}-card.${own == null ? 'png' : 'jpg'}');
    } catch (_) {}
    if (!mounted) return;
    setState(() => _sending = false);
    if (!shared) await _sendLink(SendBy.whatsapp);
  }

  Future<void> _sendLink(SendBy by) async {
    final on = _on, url = on?.url;
    if (url == null) return;
    final words = by == SendBy.copy ? url : _words(url);
    _say(await sendLetter(widget.api, OrbLetter(to: '', message: words, subject: on?.name), words, by, opener: widget.opener, copier: widget.copier));
  }

  Future<void> _look(String url) async {
    var opened = false;
    try {
      opened = await (widget.opener ?? (u) => launchUrl(u, mode: LaunchMode.externalApplication, webOnlyWindowName: '_blank'))(Uri.parse(url));
    } catch (_) {}
    if (!opened) _say('The card could not be opened on this device.');
  }

  void _code(String url) => showDialog<void>(
        context: context,
        builder: (c) => AlertDialog(
          title: const Text('Let them scan this'),
          content: Column(mainAxisSize: MainAxisSize.min, children: [QrCode(url, key: const Key('card-code'), size: 220), const SizedBox(height: 12), const Text('They point their phone\'s camera at it and your card opens.', textAlign: TextAlign.center)]),
          actions: [TextButton(onPressed: () => Navigator.pop(c), child: const Text('Close'))],
        ),
      );

  static const TextStyle _head = TextStyle(fontSize: 16, fontWeight: FontWeight.w600, color: OfficeColors.ink), _quiet = TextStyle(fontSize: 14, color: OfficeColors.quiet, height: 1.4);
  Widget _part(String title, List<Widget> children) => Padding(padding: const EdgeInsets.only(top: 26), child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [Text(title, style: _head), const SizedBox(height: 10), ...children]));

  Widget _box(String k, {TextInputType? type}) => Padding(
        padding: const EdgeInsets.only(bottom: 12),
        child: TextField(
          key: Key('card-$k'),
          controller: _text[k],
          keyboardType: type,
          textCapitalization: type == null ? TextCapitalization.sentences : TextCapitalization.none,
          inputFormatters: <TextInputFormatter>[if (_most[k] != null) LengthLimitingTextInputFormatter(_most[k])],
          onChanged: (_) => setState(() {}),
          decoration: InputDecoration(labelText: _labels[k], border: const OutlineInputBorder()),
        ),
      );

  Widget _share(CardState on) {
    final url = on.url;
    if (url == null) return Text(on.form.live && on.blocked != null ? on.blocked! : on.mayChange ? 'Nobody can open your card yet. Save it below and it gets its own link.' : 'There is no card to send yet.', key: const Key('card-off'), style: _quiet);
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      FilledButton.icon(key: const Key('card-send'), onPressed: _send, style: FilledButton.styleFrom(backgroundColor: OfficeColors.act, minimumSize: const Size(0, 52)), icon: const Icon(Icons.send), label: const Text('Send my card')),
      const Padding(padding: EdgeInsets.only(top: 8), child: Text('WhatsApp opens. Choose who it is for, wait a moment for your card to appear, then send. When they tap the card, it opens.', textAlign: TextAlign.center, style: _quiet)),
      Wrap(alignment: WrapAlignment.center, spacing: 4, children: [
        TextButton(key: const Key('card-show-code'), onPressed: () => _code(url), child: const Text('Show a code to scan')),
        TextButton(key: const Key('card-send-picture'), onPressed: _sending ? null : _sendPicture, child: Text(_sending ? 'One moment…' : 'Send it as a photo')),
        TextButton(key: const Key('card-email'), onPressed: () { if (!_unsaved(on)) _sendLink(SendBy.email); }, child: const Text('Email it')),
        TextButton(key: const Key('card-copy'), onPressed: () => _sendLink(SendBy.copy), child: const Text('Copy the link')),
        TextButton(key: const Key('card-look'), onPressed: () => _look(url), child: const Text('See what they see')),
      ]),
    ]);
  }

  @override
  Widget build(BuildContext context) {
    if (_loading) return const Center(child: CircularProgressIndicator(key: Key('card-loading')));
    final on = _on;
    if (on == null) return Center(child: Padding(padding: const EdgeInsets.all(24), child: Column(mainAxisSize: MainAxisSize.min, children: [Text(_refused!, key: const Key('card-refused'), textAlign: TextAlign.center), TextButton(onPressed: () { setState(() => _loading = true); _load(); }, child: const Text('Try again'))])));
    final form = _form, empty = form.of('headline').isEmpty && form.services.isEmpty, shown = on.mayChange ? form : on.form, own = shown.design == 'own' ? _own : null;
    return ListView(padding: const EdgeInsets.fromLTRB(20, 12, 20, 110), children: [
      Center(child: ConstrainedBox(constraints: const BoxConstraints(maxWidth: 480), child: own != null ? ClipRRect(borderRadius: BorderRadius.circular(12), child: Image.memory(own, key: const Key('card-own'), semanticLabel: 'Your printed card', gaplessPlayback: true)) : CardPicture(painter: _picture(on, shown, tap: true)))),
      if (_readOff != null) Padding(padding: const EdgeInsets.only(top: 10), child: Text(_readOff!, key: const Key('card-read-off'), textAlign: TextAlign.center, style: _quiet)),
      const SizedBox(height: 14),
      _share(on),
      _part('When they tap the link', [Center(child: ConstrainedBox(constraints: const BoxConstraints(maxWidth: 380), child: CardFace(name: on.name, form: shown, logo: _logo, photo: own)))]),
      if (on.mayChange && widget.api is OwnCardApi) _part(_ownAt == null ? 'Already have a printed card?' : 'Your printed card', [OwnCardOffer(api: widget.api, has: _ownAt != null, onCard: _took)]),
      if (on.mayChange) ...[
        if (empty && on.starters.isNotEmpty)
          _part('What do you do?', [
            const Text('Pick the nearest one to start from, then make the words your own.', style: _quiet),
            const SizedBox(height: 8),
            Wrap(spacing: 8, children: [for (final s in on.starters) if (s.headline.isNotEmpty) ActionChip(key: Key('card-start-${s.label}'), label: Text(s.label), onPressed: () => _start(s))]),
          ]),
        _part('The look', [
          for (final d in on.designs.entries.where((d) => d.key != 'own' || _ownAt != null))
            RadioListTile<String>(key: Key('card-design-${d.key}'), contentPadding: EdgeInsets.zero, value: d.key, groupValue: _design, onChanged: (v) => setState(() => _design = v!), title: Text(d.key == 'own' ? 'My own card' : '${d.key[0].toUpperCase()}${d.key.substring(1)}'), subtitle: Text(d.value)),
          Wrap(spacing: 10, runSpacing: 10, children: [
            for (final c in <String>{_accent, ...accentChoices})
              Semantics(
                button: true,
                selected: c == _accent,
                label: 'Colour $c',
                child: InkWell(key: Key('card-colour-$c'), onTap: () => setState(() => _accent = c), customBorder: const CircleBorder(), child: Container(width: 44, height: 44, decoration: BoxDecoration(shape: BoxShape.circle, color: cardColour(c), border: Border.all(color: c == _accent ? OfficeColors.ink : Colors.transparent, width: 3)))),
              ),
          ]),
          const Padding(padding: EdgeInsets.only(top: 8), child: Text('Your quotes and invoices use the same colour.', style: _quiet)),
          Align(alignment: Alignment.centerLeft, child: TextButton.icon(key: const Key('card-logo'), onPressed: _logoPage, icon: const Icon(Icons.image_outlined), label: Text(on.hasLogo ? 'Change the logo' : 'Add your logo'))),
        ]),
        _part('What it says', [
          _box('headline'),
          Padding(padding: const EdgeInsets.only(bottom: 12), child: TextField(key: const Key('card-services'), controller: _services, minLines: 3, maxLines: 8, textCapitalization: TextCapitalization.sentences, onChanged: (_) => setState(() {}), decoration: const InputDecoration(labelText: 'What you do, one on each line', helperText: 'At most 8', alignLabelWithHint: true, border: OutlineInputBorder()))),
          _box('area'),
          _box('hours'),
          _box('person'),
          _box('role'),
        ]),
        _part('How they reach you', [
          _box('phone', type: TextInputType.phone),
          _box('whatsapp', type: TextInputType.phone),
          _box('email', type: TextInputType.emailAddress),
          _box('website', type: TextInputType.url),
          const Text('The phone, email and website are the same ones your invoices show.', style: _quiet),
          if (form.of('email').isNotEmpty) SwitchListTile(key: const Key('card-no-email'), contentPadding: EdgeInsets.zero, value: !_noEmail, onChanged: (v) => setState(() => _noEmail = !v), title: const Text('Show the email')),
          if (on.hasAddress) SwitchListTile(key: const Key('card-address'), contentPadding: EdgeInsets.zero, value: _address, onChanged: (v) => setState(() => _address = v), title: const Text('Show the business address'), subtitle: Text(on.pinned ? 'Directions go to the exact spot you set. Leave this off if you work from home' : 'Leave this off if you work from home')),
          if (widget.details != null) Align(alignment: Alignment.centerLeft, child: TextButton.icon(key: const Key('card-place'), onPressed: () => _visit(widget.details!), icon: const Icon(Icons.place_outlined), label: Text(on.hasAddress ? 'Change the address or the spot on the map' : 'Add your address and the spot on the map'))),
          SwitchListTile(key: const Key('card-live'), contentPadding: EdgeInsets.zero, value: _live, onChanged: (v) => setState(() => _live = v), title: const Text('Anybody with the link can open my card'), subtitle: const Text('Switched off, the link stops working until you switch it on again')),
        ]),
        if (_problem != null) Padding(padding: const EdgeInsets.only(top: 12), child: Text(_problem!, key: const Key('card-problem'), style: const TextStyle(color: OfficeColors.care))),
        const SizedBox(height: 16),
        FilledButton(key: const Key('card-save'), onPressed: _busy ? null : _save, style: FilledButton.styleFrom(backgroundColor: OfficeColors.ink, minimumSize: const Size(0, 52)), child: Text(_busy ? 'One moment…' : 'Save my card')),
      ],
    ]);
  }
}
