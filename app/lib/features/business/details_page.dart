// YOUR BUSINESS DETAILS: the name, the address, the exact spot on the map (core/ui/where.dart, like every address) and the VAT number, in one place (docs/decisions/business-card.md, section 7). Until 2026-12-25 they could only be told to the orb. A change is held and approved on the spot like any other; the engine decides what may be kept.
import 'package:flutter/material.dart';

import '../../core/office_theme.dart';
import '../../core/ui/approval_here.dart';
import '../../data/business_details.dart';
import '../../core/ui/where.dart';
import '../../data/where_choice.dart';
import '../../data/whereabouts.dart';
import '../../engine/engine_api.dart';

class BusinessDetailsPage extends StatefulWidget {
  const BusinessDetailsPage({super.key, required this.api, this.locate = whereNow});
  final EngineApi api;
  final Locate locate;

  @override
  State<BusinessDetailsPage> createState() => _BusinessDetailsPageState();
}

class _BusinessDetailsPageState extends State<BusinessDetailsPage> {
  final TextEditingController _name = TextEditingController(), _trading = TextEditingController(), _reg = TextEditingController(), _vat = TextEditingController(), _review = TextEditingController(), _care = TextEditingController(), _warranty = TextEditingController();
  late final WhereChoice _address = WhereChoice(locate: widget.locate)..addListener(_changed);
  BusinessDetails? _on;
  bool _loading = true, _busy = false, _registered = false;
  String? _problem, _refused;

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void dispose() {
    for (final c in <TextEditingController>[_name, _trading, _reg, _vat, _review, _care, _warranty]) {
      c.dispose();
    }
    _address.dispose();
    super.dispose();
  }

  void _changed() => setState(() {});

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
      _address.start(d.address, d.pin);
      _reg.text = d.registration;
      _vat.text = d.vat;
      _review.text = d.review;
      _care.text = d.care;
      _warranty.text = d.warranty;
      _registered = d.vatRegistered;
    });
  }

  BusinessDetails get _now => BusinessDetails(name: _name.text, trading: _trading.text, address: _address.address, registration: _reg.text, vat: _vat.text, vatRegistered: _registered, pin: _address.pin, review: _review.text, care: _care.text, warranty: _warranty.text);

  Future<void> _save() async {
    final on = _on;
    if (on == null || _busy) return;
    if (_address.problem != null) return setState(() => _problem = _address.problem);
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
    });
    if (sent.approved) await _load();
  }

  static const TextStyle _head = TextStyle(fontSize: 16, fontWeight: FontWeight.w600, color: OfficeColors.ink), _quiet = TextStyle(fontSize: 14, color: OfficeColors.quiet, height: 1.4);

  Widget _box(String key, String label, TextEditingController c, {String? help, TextInputType? type}) => Padding(
        padding: const EdgeInsets.only(bottom: 12),
        child: TextField(key: Key('details-$key'), controller: c, keyboardType: type, textCapitalization: TextCapitalization.words, onChanged: (_) => setState(() {}), decoration: InputDecoration(labelText: label, helperText: help, helperMaxLines: 2, border: const OutlineInputBorder())),
      );

  Widget _long(String key, String label, TextEditingController c, String hint) => Padding(
        padding: const EdgeInsets.only(bottom: 12),
        child: TextField(key: Key('details-$key'), controller: c, minLines: 2, maxLines: 8, maxLength: 2000, textCapitalization: TextCapitalization.sentences, onChanged: (_) => setState(() {}), decoration: InputDecoration(labelText: label, hintText: hint, hintMaxLines: 2, counterText: '', border: const OutlineInputBorder())),
      );

  @override
  Widget build(BuildContext context) {
    if (_loading) return const Center(child: CircularProgressIndicator(key: Key('details-loading')));
    if (_on == null) return Center(child: Padding(padding: const EdgeInsets.all(24), child: Text(_refused!, key: const Key('details-refused'), textAlign: TextAlign.center)));
    return ListView(padding: const EdgeInsets.fromLTRB(20, 16, 20, 110), children: [
      _box('name', 'Business name', _name),
      _box('trading', 'Trading name, if it is different', _trading),
      WhereField(fieldKey: const Key('details-address'), choice: _address, api: widget.api, label: 'Business address', help: 'It is on your invoices. Your card shows it only if you say so there.', outlined: true),
      Padding(padding: const EdgeInsets.only(top: 4), child: Text(_address.pin == null ? 'No exact spot yet, so maps may stop close by.' : 'Directions on your business card go exactly there.', key: const Key('details-pin'), style: _quiet)),
      const Padding(padding: EdgeInsets.only(top: 26, bottom: 4), child: Text('Ratings on Google', style: _head)),
      const Padding(padding: EdgeInsets.only(bottom: 10), child: Text('On your Google business profile choose to ask for reviews, and copy the link it gives you. Every customer sees it on the page of their finished work, happy or not: Google asks that of everybody.', style: _quiet)),
      TextField(key: const Key('details-review'), controller: _review, keyboardType: TextInputType.url, autocorrect: false, onChanged: (_) => setState(() {}), decoration: const InputDecoration(labelText: 'Your Google rating link', hintText: 'https://g.page/r/...')),
      const Padding(padding: EdgeInsets.only(top: 26, bottom: 4), child: Text('After the work', style: _head)),
      const Padding(padding: EdgeInsets.only(bottom: 10), child: Text('Your customer finds these on the page of their finished work. Leave one empty and it is not shown.', style: _quiet)),
      _long('care', 'Looking after it', _care, 'For example: wipe with a damp cloth, no steam mop'),
      _long('warranty', 'Your warranty', _warranty, 'For example: one year on our fitting'),
      const Padding(padding: EdgeInsets.only(top: 14, bottom: 4), child: Text('Registration', style: _head)),
      SwitchListTile(key: const Key('details-vat-on'), contentPadding: EdgeInsets.zero, value: _registered, onChanged: (v) => setState(() => _registered = v), title: const Text('Registered for VAT')),
      if (_registered) _box('vat', 'VAT number', _vat, type: TextInputType.number),
      _box('reg', 'Company registration number, if you have one', _reg, help: 'Like 2019/123456/07'),
      if (_problem != null) Padding(padding: const EdgeInsets.only(bottom: 10), child: Text(_problem!, key: const Key('details-problem'), style: const TextStyle(color: OfficeColors.care))),
      FilledButton(key: const Key('details-save'), onPressed: _busy ? null : _save, style: FilledButton.styleFrom(backgroundColor: OfficeColors.ink, minimumSize: const Size(0, 52)), child: Text(_busy ? 'One moment…' : 'Save my details')),
    ]);
  }
}
