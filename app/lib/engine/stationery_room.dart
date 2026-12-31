// THE STATIONERY ROOM: how the business's documents look. The owner picks one of three templates, a colour, a font and the spacing, adds a logo and the contact details that print under the business name, looks at the real page, and saves. Nothing here draws a page or
// judges a picture: "Preview" opens the REAL PDF the engine makes (GET /engine/export/link with the unsaved choices, on the owner's own latest invoice), a logo is tidied and measured by the engine and this room only shows its verdict (sharp, acceptable or soft, and why),
// and "Save" sends the changes as one held proposal (business.brand.set) which the owner approves in the same step. Choices are curated (three templates, eight colours, two fonts, three spacings), so a page cannot be made ugly by accident.
import 'dart:convert';
import 'dart:typed_data';

import 'package:file_picker/file_picker.dart';
import 'package:flutter/material.dart';

import '../slice_model.dart' show parseProposal;
import 'assistant_model.dart' show parseInvoiceList;
import 'engine_api.dart';
import 'print_button.dart' show LinkOpener, openPrinted;

/// A picture chosen on the phone: its bytes and its name. Null from the chooser means the person backed out.
class LogoPick {
  final List<int> bytes;
  final String filename;
  final String contentType;
  const LogoPick(this.bytes, this.filename, this.contentType);
}

typedef LogoChooser = Future<LogoPick?> Function();

String _contentTypeOf(String name) {
  final n = name.toLowerCase();
  if (n.endsWith('.png')) return 'image/png';
  if (n.endsWith('.webp')) return 'image/webp';
  if (n.endsWith('.svg')) return 'image/svg+xml';
  if (n.endsWith('.gif')) return 'image/gif';
  return 'image/jpeg';
}

/// The phone's file chooser, asked for the picture as it is (no re-compression: a logo must stay as sent).
Future<LogoPick?> chooseLogoFromDevice() async {
  final result = await FilePicker.platform.pickFiles(type: FileType.custom, allowedExtensions: const ['png', 'jpg', 'jpeg', 'webp', 'svg'], withData: true);
  final file = result?.files.single;
  final bytes = file?.bytes;
  if (file == null || bytes == null) return null;
  return LogoPick(bytes, file.name, _contentTypeOf(file.name));
}

/// What the room knows about the brand on file, read from GET /engine/brand. Null when it cannot be read.
class StationeryState {
  final String template, accent, font, spacing, phone, email, website;
  final bool hasLogo, letterhead;
  final Map<String, String> wording;   // bank details, footer message and the terms, by the engine's own field names
  final String? logoQuality;
  final List<String> gaps;
  final List<String> templates, fonts, spacings;
  const StationeryState({required this.template, required this.accent, required this.font, required this.spacing, required this.phone, required this.email, required this.website, required this.hasLogo, required this.letterhead, required this.wording, required this.logoQuality, required this.gaps, required this.templates, required this.fonts, required this.spacings});
}

/// Reads the engine's answer. [message] carries the engine's own words when it refused.
({StationeryState? state, String? message}) parseStationery(int status, Object? body) {
  if (body is! Map) return (state: null, message: null);
  if (status != 200 || body['status'] != 'ok' || body['result'] is! Map) return (state: null, message: body['message'] is String ? body['message'] as String : null);
  final r = body['result'] as Map;
  final b = r['brand'] is Map ? r['brand'] as Map : const {};
  String text(Object? v, String d) => v is String && v.isNotEmpty ? v : d;
  List<String> list(Object? v) => v is List ? v.whereType<String>().toList() : <String>[];
  final logo = b['logo'] is Map ? b['logo'] as Map : null;
  final def = text(r['defaultAccent'], '#1F3A5F');
  return (
    state: StationeryState(
      template: text(b['template'], 'classic'), accent: text(b['accentColour'], def).toUpperCase(), font: text(b['font'], 'sans'), spacing: text(b['spacing'], 'standard'),
      phone: text(b['phone'], ''), email: text(b['email'], ''), website: text(b['website'], ''),
      hasLogo: logo != null, letterhead: b['letterhead'] == true, wording: {for (final k in wordingFields.keys) k: text(b[k], '')}, logoQuality: logo != null && logo['quality'] is String ? logo['quality'] as String : null,
      gaps: list(r['gaps']), templates: list(r['templates']).isEmpty ? const ['classic', 'modern', 'minimal'] : list(r['templates']), fonts: list(r['fonts']).isEmpty ? const ['sans', 'serif'] : list(r['fonts']), spacings: list(r['spacings']).isEmpty ? const ['compact', 'standard', 'roomy'] : list(r['spacings']),
    ),
    message: null,
  );
}

/// The wording fields the owner can set, with their labels. Bank details print on invoices only; each kind of document prints its own terms.
const Map<String, String> wordingFields = {
  'bankDetails': 'Bank details in your own words, until you add an account under Where customers pay',
  'invoiceTerms': 'Terms on invoices',
  'quotationTerms': 'Terms on quotations',
  'purchaseOrderTerms': 'Terms on purchase orders',
  'footerMessage': 'Footer message (every page)',
};

/// Text the way the engine keeps it: each line trimmed, blank lines dropped, so an untouched field is never counted as a change.
String tidyLines(String s) => s.split(RegExp(r'\r?\n')).map((l) => l.trim().replaceAll(RegExp(r'[ \t]+'), ' ')).where((l) => l.isNotEmpty).join('\n');

/// The words for a sharpness verdict.
String qualityWords(String? q) => switch (q) { 'sharp' => 'Sharp', 'ok' => 'Acceptable', 'soft' => 'Soft', _ => 'Not checked' };

const Map<String, String> templateBlurb = {'classic': 'Ruled and traditional', 'modern': 'A colour band and bold headings', 'minimal': 'Light and quiet'};
const List<String> accentChoices = ['#1F3A5F', '#0F6B4F', '#B3261E', '#C2410C', '#6D28D9', '#0E7490', '#374151', '#A16207'];
const Map<String, String> fontWords = {'sans': 'Clean (sans)', 'serif': 'Classic (serif)'};
String titleCaseWord(String s) => s.isEmpty ? s : s[0].toUpperCase() + s.substring(1);

Color _colour(String hex) {
  final v = int.tryParse(hex.replaceFirst('#', ''), radix: 16);
  return Color(0xFF000000 | (v ?? 0x1F3A5F));
}

class StationeryRoom extends StatefulWidget {
  final EngineApi api;
  final LogoChooser? chooseLogo;
  final LinkOpener? opener;
  const StationeryRoom({super.key, required this.api, this.chooseLogo, this.opener});

  @override
  State<StationeryRoom> createState() => _StationeryRoomState();
}

class _StationeryRoomState extends State<StationeryRoom> {
  StationeryState? _saved;
  String? _refused;
  bool _loading = true, _busy = false;
  String _template = 'classic', _accent = '#1F3A5F', _font = 'sans', _spacing = 'standard';
  final _phone = TextEditingController(), _email = TextEditingController(), _website = TextEditingController();
  final Map<String, TextEditingController> _wording = {for (final k in wordingFields.keys) k: TextEditingController()};
  bool _letterhead = false;
  Uint8List? _logoPicture;
  // a logo just sent: the engine's verdict, waiting for the owner's yes
  int? _heldLogoAction;
  Map<String, Object?>? _heldLogo;
  String? _problem, _done;

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void dispose() {
    _phone.dispose();
    _email.dispose();
    _website.dispose();
    for (final c in _wording.values) {
      c.dispose();
    }
    super.dispose();
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _refused = null;
    });
    StationeryState? state;
    String? message;
    Uint8List? picture;
    try {
      final r = await widget.api.read('/engine/brand');
      final p = parseStationery(r.status, r.body);
      state = p.state;
      message = p.message;
      if (state != null && state.hasLogo) {
        final bytes = await widget.api.brandLogo();
        picture = bytes == null ? null : Uint8List.fromList(bytes);
      }
    } catch (_) {
      state = null;
    }
    if (!mounted) return;
    setState(() {
      _loading = false;
      _saved = state;
      _refused = state == null ? (message ?? 'The stationery could not be loaded. Try again.') : null;
      _logoPicture = picture;
      if (state != null) {
        _template = state.template;
        _accent = state.accent;
        _font = state.font;
        _spacing = state.spacing;
        _phone.text = state.phone;
        _email.text = state.email;
        _website.text = state.website;
        _letterhead = state.letterhead;
        state.wording.forEach((k, v) => _wording[k]!.text = v);
      }
    });
  }

  /// What differs from what is on file, in the engine's own field names. An emptied contact field clears it (null).
  Map<String, Object?> _changes() {
    final s = _saved;
    if (s == null) return const {};
    final out = <String, Object?>{};
    if (_template != s.template) out['template'] = _template;
    if (_accent.toUpperCase() != s.accent.toUpperCase()) out['accentColour'] = _accent.toUpperCase();
    if (_font != s.font) out['font'] = _font;
    if (_spacing != s.spacing) out['spacing'] = _spacing;
    void contact(String key, String now, String was) {
      final t = now.trim();
      if (t != was) out[key] = t.isEmpty ? null : t;
    }
    contact('phone', _phone.text, s.phone);
    contact('email', _email.text, s.email);
    contact('website', _website.text, s.website);
    for (final k in wordingFields.keys) {
      final now = tidyLines(_wording[k]!.text), was = tidyLines(s.wording[k] ?? '');
      if (now != was) out[k] = now.isEmpty ? null : now;
    }
    if (_letterhead != s.letterhead) out['letterhead'] = _letterhead;
    return out;
  }

  Future<void> _preview() async {
    setState(() {
      _problem = null;
      _done = null;
    });
    // the owner's own latest invoice; with none yet, a report, so there is always a real page to look at
    String ask = 'report=monthly';
    try {
      final r = await widget.api.invoices();
      final rows = parseInvoiceList(r.status, r.body)?.rows ?? const [];
      if (rows.isNotEmpty) ask = 'record=${Uri.encodeQueryComponent('document/${rows.first.id}')}';
    } catch (_) {}
    final changes = _changes();
    final choices = <String, Object?>{for (final e in changes.entries) if (e.value != null) e.key: e.value};
    final preview = choices.isEmpty ? '' : '&preview=${Uri.encodeQueryComponent(jsonEncode(choices))}';
    if (!mounted) return;
    await openPrinted(context, widget.api, '$ask$preview', opener: widget.opener);
  }

  Future<void> _save() async {
    final changes = _changes();
    if (changes.isEmpty) return;
    setState(() {
      _busy = true;
      _problem = null;
      _done = null;
    });
    String? problem;
    try {
      final r = await widget.api.propose('business.brand.set', changes, 'Changed from the Stationery screen');
      final p = parseProposal(r.status, r.body);
      if (p.held && p.actionId != null) {
        final c = await widget.api.confirm(p.actionId!);
        final confirmed = c.body is Map && (c.body as Map)['status'] == 'confirmed';
        if (!confirmed) problem = (c.body is Map && (c.body as Map)['message'] is String) ? (c.body as Map)['message'] as String : 'That was sent but not approved. Look under Approve on Home.';
      } else {
        problem = p.message ?? 'That could not be saved. Try again.';
      }
    } catch (_) {
      problem = 'That could not be saved. Try again.';
    }
    if (!mounted) return;
    setState(() {
      _busy = false;
      _problem = problem;
      _done = problem == null ? 'Saved. Your documents now look like this.' : null;
    });
    if (problem == null) await _load();
  }

  Future<void> _pickLogo() async {
    final pick = await (widget.chooseLogo ?? chooseLogoFromDevice)();
    if (pick == null || !mounted) return;
    setState(() {
      _busy = true;
      _problem = null;
      _done = null;
      _heldLogo = null;
      _heldLogoAction = null;
    });
    String? problem;
    int? action;
    Map<String, Object?>? logo;
    try {
      final r = await widget.api.uploadLogo(pick.bytes, filename: pick.filename, contentType: pick.contentType);
      final p = parseProposal(r.status, r.body);
      if (p.held && p.actionId != null) {
        action = p.actionId;
        final b = r.body;
        logo = b is Map && b['logo'] is Map ? Map<String, Object?>.from(b['logo'] as Map) : <String, Object?>{};
      } else {
        problem = p.message ?? 'That picture could not be used. Try another.';
      }
    } catch (_) {
      problem = 'The picture could not be sent. Try again.';
    }
    if (!mounted) return;
    setState(() {
      _busy = false;
      _problem = problem;
      _heldLogoAction = action;
      _heldLogo = logo;
    });
  }

  Future<void> _decideLogo(bool use) async {
    final id = _heldLogoAction;
    if (id == null) return;
    setState(() => _busy = true);
    String? problem;
    try {
      final r = use ? await widget.api.confirm(id) : await widget.api.reject(id);
      final ok = r.body is Map && (use ? (r.body as Map)['status'] == 'confirmed' : r.status == 200);
      if (!ok) problem = (r.body is Map && (r.body as Map)['message'] is String) ? (r.body as Map)['message'] as String : 'That did not go through. Try again.';
    } catch (_) {
      problem = 'That did not go through. Try again.';
    }
    if (!mounted) return;
    setState(() {
      _busy = false;
      _problem = problem;
      if (problem == null) {
        _heldLogoAction = null;
        _heldLogo = null;
        _done = use ? 'Logo saved.' : null;
      }
    });
    if (problem == null && use) await _load();
  }

  Widget _logoCard() {
    final held = _heldLogo;
    final saved = _saved;
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(12),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          const Text('Logo', style: TextStyle(fontWeight: FontWeight.w600)),
          const SizedBox(height: 8),
          if (held != null) ...[
            Row(children: [
              Chip(key: const Key('logo-quality'), label: Text(qualityWords(held['quality'] as String?))),
              const SizedBox(width: 8),
              Text('${held['width']} × ${held['height']} px', style: const TextStyle(color: Color(0xFF6B625B))),
            ]),
            for (final n in (held['notes'] is List ? (held['notes'] as List).whereType<String>() : const <String>[])) Padding(padding: const EdgeInsets.only(top: 4), child: Text(n, key: const Key('logo-note'))),
            const SizedBox(height: 8),
            Row(children: [
              FilledButton(key: const Key('logo-use'), onPressed: _busy ? null : () => _decideLogo(true), child: const Text('Use this logo')),
              const SizedBox(width: 8),
              TextButton(key: const Key('logo-discard'), onPressed: _busy ? null : () => _decideLogo(false), child: const Text('Not this one')),
            ]),
          ] else ...[
            if (_logoPicture != null) Container(key: const Key('logo-picture'), constraints: const BoxConstraints(maxHeight: 80, maxWidth: 240), alignment: Alignment.centerLeft, child: Image.memory(_logoPicture!, fit: BoxFit.contain)),
            if (saved != null && saved.hasLogo) Padding(padding: const EdgeInsets.only(top: 4), child: Text('Prints: ${qualityWords(saved.logoQuality)}', key: const Key('logo-on-file'), style: const TextStyle(color: Color(0xFF6B625B)))),
            const SizedBox(height: 8),
            OutlinedButton.icon(key: const Key('logo-pick'), onPressed: _busy ? null : _pickLogo, icon: const Icon(Icons.image_outlined), label: Text(saved != null && saved.hasLogo ? 'Change logo' : 'Add your logo')),
            const Padding(padding: EdgeInsets.only(top: 4), child: Text('A PNG or JPEG, at least 600 pixels across, prints sharp. Blank margins are trimmed for you.', style: TextStyle(fontSize: 12, color: Color(0xFF6B625B)))),
          ],
        ]),
      ),
    );
  }

  Widget _choice(String label, List<String> values, String current, void Function(String) pick, String keyPrefix, {String Function(String)? words}) => Padding(
        padding: const EdgeInsets.only(top: 12),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text(label, style: const TextStyle(fontWeight: FontWeight.w600)),
          const SizedBox(height: 4),
          Wrap(spacing: 8, children: [for (final v in values) ChoiceChip(key: Key('$keyPrefix-$v'), label: Text(words == null ? titleCaseWord(v) : words(v)), selected: current == v, onSelected: _busy ? null : (_) => setState(() => pick(v)))]),
        ]),
      );

  @override
  Widget build(BuildContext context) {
    if (_loading) return const Center(child: CircularProgressIndicator());
    final s = _saved;
    if (s == null) {
      return Center(child: Padding(padding: const EdgeInsets.all(16), child: Column(mainAxisSize: MainAxisSize.min, children: [
        Text(_refused ?? 'The stationery could not be loaded.', key: const Key('stationery-refused'), textAlign: TextAlign.center),
        const SizedBox(height: 8),
        TextButton(key: const Key('stationery-retry'), onPressed: _load, child: const Text('Try again')),
      ])));
    }
    final changed = _changes().isNotEmpty;
    return ListView(padding: const EdgeInsets.fromLTRB(20, 12, 20, 88), children: [
      const Text('How your documents look', style: TextStyle(fontSize: 18, fontWeight: FontWeight.w600)),
      const SizedBox(height: 4),
      const Text('Invoices, quotations and reports all use this.', style: TextStyle(color: Color(0xFF6B625B))),
      const SizedBox(height: 8),
      _logoCard(),
      _choice('Style', s.templates, _template, (v) => _template = v, 'template', words: (v) => '${titleCaseWord(v)} · ${templateBlurb[v] ?? ''}'),
      Padding(
        padding: const EdgeInsets.only(top: 12),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          const Text('Colour', style: TextStyle(fontWeight: FontWeight.w600)),
          const SizedBox(height: 6),
          Wrap(spacing: 10, runSpacing: 10, children: [
            for (final c in accentChoices)
              GestureDetector(
                key: Key('accent-$c'),
                onTap: _busy ? null : () => setState(() => _accent = c),
                child: Container(width: 36, height: 36, decoration: BoxDecoration(color: _colour(c), shape: BoxShape.circle, border: Border.all(color: _accent.toUpperCase() == c ? const Color(0xFF111111) : Colors.transparent, width: 3))),
              ),
          ]),
        ]),
      ),
      _choice('Font', s.fonts, _font, (v) => _font = v, 'font', words: (v) => fontWords[v] ?? titleCaseWord(v)),
      _choice('Spacing', s.spacings, _spacing, (v) => _spacing = v, 'spacing'),
      const SizedBox(height: 12),
      const Text('Printed under your name', style: TextStyle(fontWeight: FontWeight.w600)),
      TextField(key: const Key('brand-phone'), controller: _phone, keyboardType: TextInputType.phone, onChanged: (_) => setState(() {}), decoration: const InputDecoration(labelText: 'Phone')),
      TextField(key: const Key('brand-email'), controller: _email, keyboardType: TextInputType.emailAddress, onChanged: (_) => setState(() {}), decoration: const InputDecoration(labelText: 'Email')),
      TextField(key: const Key('brand-website'), controller: _website, keyboardType: TextInputType.url, onChanged: (_) => setState(() {}), decoration: const InputDecoration(labelText: 'Website')),
      const SizedBox(height: 12),
      const Text('Wording', style: TextStyle(fontWeight: FontWeight.w600)),
      for (final e in wordingFields.entries)
        TextField(key: Key('brand-${e.key}'), controller: _wording[e.key], minLines: 1, maxLines: 5, keyboardType: TextInputType.multiline, onChanged: (_) => setState(() {}), decoration: InputDecoration(labelText: e.value)),
      SwitchListTile(key: const Key('brand-letterhead'), contentPadding: EdgeInsets.zero, title: const Text('I print on my own letterhead'), subtitle: const Text('Leaves the top and bottom of every page blank for your pre-printed paper.'), value: _letterhead, onChanged: _busy ? null : (v) => setState(() => _letterhead = v)),
      if (s.gaps.isNotEmpty) Padding(padding: const EdgeInsets.only(top: 12), child: Text('Still missing: ${s.gaps.join('; ')}.', key: const Key('stationery-gaps'), style: const TextStyle(color: Color(0xFF6B625B)))),
      if (_problem != null) Padding(padding: const EdgeInsets.only(top: 8), child: Text(_problem!, key: const Key('stationery-problem'), style: const TextStyle(color: Color(0xFF8A4B08)))),
      if (_done != null) Padding(padding: const EdgeInsets.only(top: 8), child: Text(_done!, key: const Key('stationery-done'))),
      const SizedBox(height: 12),
      OutlinedButton.icon(key: const Key('stationery-preview'), onPressed: _busy ? null : _preview, icon: const Icon(Icons.picture_as_pdf_outlined), label: const Text('Preview on my latest invoice')),
      const SizedBox(height: 8),
      FilledButton(key: const Key('stationery-save'), onPressed: _busy || !changed ? null : _save, child: Text(_busy ? 'Working…' : 'Save')),
    ]);
  }
}
