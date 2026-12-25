// YOUR BUSINESS DETAILS: the name, the address, the exact spot on the map and the VAT number, in one place (docs/decisions/business-card.md, section 7). Until 2026-12-25 they could only be told to the orb. A change is held and approved on the spot like any other; the engine decides what may be kept.
import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../core/office_theme.dart';
import '../../core/ui/approval_here.dart';
import '../../data/business_details.dart';
import '../../data/whereabouts.dart';
import '../../engine/engine_api.dart';
import '../../engine/print_button.dart' show LinkOpener;

class BusinessDetailsPage extends StatefulWidget {
  const BusinessDetailsPage({super.key, required this.api, this.locate = whereNow, this.opener});
  final EngineApi api;
  final Locate locate;
  final LinkOpener? opener;

  @override
  State<BusinessDetailsPage> createState() => _BusinessDetailsPageState();
}

class _BusinessDetailsPageState extends State<BusinessDetailsPage> {
  final TextEditingController _name = TextEditingController(), _trading = TextEditingController(), _address = TextEditingController(), _reg = TextEditingController(), _vat = TextEditingController(), _link = TextEditingController();
  BusinessDetails? _on;
  bool _loading = true, _busy = false, _finding = false, _pasting = false, _registered = false;
  String? _pin, _spot, _problem, _refused;

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void dispose() {
    for (final c in <TextEditingController>[_name, _trading, _address, _reg, _vat, _link]) {
      c.dispose();
    }
    super.dispose();
  }

  Future<void> _load() async {
    ({BusinessDetails? details, String? message}) got = (details: null, message: null);
    try {
      final r = await widget.api.read('/engine/business');
      got = parseDetails(r.status, r.body);
    } catch (_) {}
    if (!mounted) return;
    setState(() {
      final d = got.details;
      _loading = false;
      _on = d;
      _refused = d == null ? got.message ?? 'I could not read your details just now.' : null;
      if (d == null) return;
      _name.text = d.name;
      _trading.text = d.trading;
      _address.text = d.address;
      _reg.text = d.registration;
      _vat.text = d.vat;
      _registered = d.vatRegistered;
      _pin = d.pin;
    });
  }

  BusinessDetails get _now => BusinessDetails(name: _name.text, trading: _trading.text, address: _address.text, registration: _reg.text, vat: _vat.text, vatRegistered: _registered, pin: _pin);

  Future<void> _save() async {
    final on = _on;
    if (on == null || _busy) return;
    final changes = _now.changesFrom(on);
    if (changes.isEmpty) return setState(() => _problem = 'Nothing has changed.');
    setState(() {
      _busy = true;
      _problem = null;
    });
    final sent = await sendForm(context, widget.api, 'business.profile.set', changes, 'Changed on the business details page');
    if (!mounted) return;
    setState(() {
      _busy = false;
      _problem = sent.problem;
      if (sent.approved) _spot = null;
    });
    if (sent.approved) await _load();
  }

  Future<void> _here() async {
    setState(() {
      _finding = true;
      _spot = null;
    });
    final w = await widget.locate();
    if (!mounted) return;
    setState(() {
      _finding = false;
      if (w.pin == null) {
        _spot = w.problem;
        return;
      }
      _pin = w.pin;
      _spot = w.metres > 30 ? 'The phone is only sure to within ${w.metres} metres. Step outside and try again, or look at it on the map first.' : 'Found, to within ${w.metres} metres. Look at it on the map, then save.';
    });
  }

  Future<void> _paste() async {
    final text = _link.text.trim();
    if (text.isEmpty) return;
    setState(() {
      _finding = true;
      _spot = null;
    });
    String? pin, said;
    try {
      final r = await widget.api.read('/engine/business/place?text=${Uri.encodeQueryComponent(text)}'), body = r.body, got = body is Map ? body['result'] : null;
      if (r.status == 200 && got is Map && got['pin'] is String) {
        pin = got['pin'] as String;
      } else if (body is Map && body['message'] is String) {
        said = body['message'] as String;
      }
    } catch (_) {}
    if (!mounted) return;
    setState(() {
      _finding = false;
      _spot = pin == null ? said ?? 'That could not be read. Try again.' : 'Got it. Look at it on the map, then save.';
      if (pin == null) return;
      _pin = pin;
      _pasting = false;
      _link.clear();
    });
  }

  Future<void> _look() async {
    var opened = false;
    try {
      opened = await (widget.opener ?? (u) => launchUrl(u, mode: LaunchMode.externalApplication, webOnlyWindowName: '_blank'))(mapOf(_pin!));
    } catch (_) {}
    if (!opened && mounted) setState(() => _spot = 'The map could not be opened on this device.');
  }

  static const TextStyle _head = TextStyle(fontSize: 16, fontWeight: FontWeight.w600, color: OfficeColors.ink), _quiet = TextStyle(fontSize: 14, color: OfficeColors.quiet, height: 1.4);

  Widget _box(String key, String label, TextEditingController c, {int lines = 1, String? help, TextInputType? type}) => Padding(
        padding: const EdgeInsets.only(bottom: 12),
        child: TextField(key: Key('details-$key'), controller: c, minLines: 1, maxLines: lines, keyboardType: type, textCapitalization: TextCapitalization.words, onChanged: (_) => setState(() {}), decoration: InputDecoration(labelText: label, helperText: help, helperMaxLines: 2, border: const OutlineInputBorder())),
      );

  List<Widget> _place() => <Widget>[
        const Padding(padding: EdgeInsets.only(top: 14, bottom: 6), child: Text('The exact spot on the map', style: _head)),
        Text(_pin == null ? 'Not set. Maps then looks for the address in words, and may stop close by.' : 'Set. Directions on your business card go exactly there.', key: const Key('details-pin'), style: _quiet),
        Wrap(spacing: 8, crossAxisAlignment: WrapCrossAlignment.center, children: [
          OutlinedButton.icon(key: const Key('details-here'), onPressed: _finding ? null : _here, icon: const Icon(Icons.my_location), label: Text(_finding ? 'One moment…' : 'I\'m there now')),
          TextButton(key: const Key('details-paste'), onPressed: _finding ? null : () => setState(() => _pasting = !_pasting), child: const Text('Paste it from Google Maps')),
          if (_pin != null) TextButton(key: const Key('details-look'), onPressed: _look, child: const Text('See it on the map')),
          if (_pin != null) TextButton(key: const Key('details-unpin'), onPressed: () => setState(() => _pin = null), child: const Text('Take it off')),
        ]),
        if (_pasting) ...[
          const Padding(padding: EdgeInsets.symmetric(vertical: 8), child: Text('In Google Maps, press and hold on your building until a pin drops. Copy the numbers it shows, or share it and copy the link.', style: _quiet)),
          TextField(key: const Key('details-link'), controller: _link, minLines: 1, maxLines: 3, onSubmitted: (_) => _paste(), decoration: InputDecoration(labelText: 'Link or numbers', border: const OutlineInputBorder(), suffixIcon: IconButton(key: const Key('details-link-use'), tooltip: 'Use this', onPressed: _finding ? null : _paste, icon: const Icon(Icons.check)))),
        ],
        if (_spot != null) Padding(padding: const EdgeInsets.only(top: 6), child: Text(_spot!, key: const Key('details-spot'), style: _quiet)),
      ];

  @override
  Widget build(BuildContext context) {
    if (_loading) return const Center(child: CircularProgressIndicator(key: Key('details-loading')));
    if (_on == null) return Center(child: Padding(padding: const EdgeInsets.all(24), child: Text(_refused!, key: const Key('details-refused'), textAlign: TextAlign.center)));
    return ListView(padding: const EdgeInsets.fromLTRB(20, 16, 20, 110), children: [
      _box('name', 'Business name', _name),
      _box('trading', 'Trading name, if it is different', _trading),
      _box('address', 'Business address', _address, lines: 3, help: 'It is on your invoices. Your card shows it only if you say so there.'),
      ..._place(),
      const Padding(padding: EdgeInsets.only(top: 26, bottom: 4), child: Text('Registration', style: _head)),
      SwitchListTile(key: const Key('details-vat-on'), contentPadding: EdgeInsets.zero, value: _registered, onChanged: (v) => setState(() => _registered = v), title: const Text('Registered for VAT')),
      if (_registered) _box('vat', 'VAT number', _vat, type: TextInputType.number),
      _box('reg', 'Company registration number, if you have one', _reg, help: 'Like 2019/123456/07'),
      if (_problem != null) Padding(padding: const EdgeInsets.only(bottom: 10), child: Text(_problem!, key: const Key('details-problem'), style: const TextStyle(color: OfficeColors.orb))),
      FilledButton(key: const Key('details-save'), onPressed: _busy ? null : _save, style: FilledButton.styleFrom(backgroundColor: OfficeColors.ink, minimumSize: const Size(0, 52)), child: Text(_busy ? 'One moment…' : 'Save my details')),
    ]);
  }
}
