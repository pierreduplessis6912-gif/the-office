// The new customer or supplier form. It is another way to say a sentence: it fills the payload the assistant would (party.create) and sends it to be HELD; nothing is recorded until the owner
// approves it in the Pending room. The engine checks it exactly as it checks a sentence and its own reason is shown when it refuses; the app decides no business rule (it only refuses an empty name
// or no role, so nothing useless is sent).
import 'package:flutter/material.dart';

import '../core/ui/approval_here.dart';
import '../core/ui/where.dart';
import '../data/where_choice.dart';
import 'engine_api.dart';
import 'money_input.dart';

class PartyForm extends StatefulWidget {
  final EngineApi api;
  final VoidCallback onClose;
  const PartyForm({super.key, required this.api, required this.onClose});

  @override
  State<PartyForm> createState() => _PartyFormState();
}

class _PartyFormState extends State<PartyForm> {
  final _name = TextEditingController();
  final _person = TextEditingController();
  final _phone = TextEditingController();
  final _email = TextEditingController();
  final WhereChoice _address = WhereChoice();
  final _terms = TextEditingController();
  final _hourly = TextEditingController();
  bool _organisation = false;
  bool _customer = true;
  bool _supplier = false;
  bool _worker = false;
  bool _sending = false;
  bool _sent = false;
  String? _problem;

  @override
  void dispose() {
    _name.dispose();
    _person.dispose();
    _phone.dispose();
    _email.dispose();
    _address.dispose();
    _terms.dispose();
    _hourly.dispose();
    super.dispose();
  }

  Future<void> _send() async {
    final name = _name.text.trim();
    if (name.isEmpty) return setState(() => _problem = 'Type the name first.');
    if (!_customer && !_supplier && !_worker) return setState(() => _problem = 'Choose customer, supplier, staff or a mix.');
    final hourlyText = _hourly.text.trim();
    final hourly = hourlyText.isEmpty ? null : randToMinor(hourlyText);
    if (_worker && hourlyText.isNotEmpty && hourly == null) return setState(() => _problem = 'Type the hourly rate in rand, for example 120.00.');
    final terms = _terms.text.trim();
    if (_customer && terms.isNotEmpty && !RegExp(r'^(0|[1-9][0-9]{0,2})$').hasMatch(terms)) return setState(() => _problem = 'The payment term is a whole number of days, like 30.');
    if (_customer && terms.isNotEmpty && int.parse(terms) > 365) return setState(() => _problem = 'The payment term can be at most 365 days.');
    if (_address.problem != null) return setState(() => _problem = _address.problem);
    final contact = <String, Object?>{
      if (_organisation && _person.text.trim().isNotEmpty) 'contactPerson': _person.text.trim(),
      if (_phone.text.trim().isNotEmpty) 'phone': _phone.text.trim(),
      if (_email.text.trim().isNotEmpty) 'email': _email.text.trim(),
      if (_address.address.isNotEmpty) 'address': _address.address,
      if (_address.pin != null) 'mapPin': _address.pin,
      if (_customer && terms.isNotEmpty) 'paymentTermsDays': terms,
      if (_worker && hourly != null) 'hourlyRateMinor': hourly.toString(),
    };
    final payload = <String, Object?>{
      'kind': _organisation ? 'organisation' : 'person',
      'name': name,
      'roles': <String>[if (_customer) 'customer', if (_supplier) 'supplier', if (_worker) 'worker'],
      if (contact.isNotEmpty) 'contact': contact,
    };
    setState(() {
      _sending = true;
      _problem = null;
    });
    final sent = await sendForm(context, widget.api, 'party.create', payload, 'Added from the New customer or supplier form');
    if (!mounted) return;
    setState(() {
      _sending = false;
      _sent = sent.waiting;
      _problem = sent.problem;
    });
    if (sent.settled) widget.onClose();
  }

  @override
  Widget build(BuildContext context) {
    if (_sent) {
      return SafeArea(
        child: ListView(key: const ValueKey<String>('sent'), padding: const EdgeInsets.fromLTRB(20, 12, 20, 88), children: [
          const Text('Sent', key: Key('party-form-sent'), style: TextStyle(fontSize: 18, fontWeight: FontWeight.w600)),
          const Padding(padding: EdgeInsets.symmetric(vertical: 8), child: Text('It is waiting under Approve. Nothing is added until you approve it.')),
          FilledButton(key: const Key('party-form-done'), onPressed: widget.onClose, child: const Text('Done')),
        ]),
      );
    }
    return SafeArea(
      child: ListView(padding: const EdgeInsets.fromLTRB(20, 12, 20, 88), children: [
        const Text('New customer, supplier or staff', style: TextStyle(fontSize: 18, fontWeight: FontWeight.w600)),
        const SizedBox(height: 8),
        TextField(key: const Key('party-form-name'), controller: _name, decoration: const InputDecoration(labelText: 'Name')),
        const SizedBox(height: 8),
        SegmentedButton<bool>(
          key: const Key('party-form-kind'),
          segments: const [ButtonSegment(value: false, label: Text('Person')), ButtonSegment(value: true, label: Text('Business'))],
          selected: <bool>{_organisation},
          onSelectionChanged: (s) => setState(() => _organisation = s.first),
        ),
        Wrap(children: [
          FilterChip(key: const Key('party-form-customer'), label: const Text('Customer'), selected: _customer, onSelected: (v) => setState(() => _customer = v)),
          const SizedBox(width: 8),
          FilterChip(key: const Key('party-form-supplier'), label: const Text('Supplier'), selected: _supplier, onSelected: (v) => setState(() => _supplier = v)),
          const SizedBox(width: 8),
          FilterChip(key: const Key('party-form-worker'), label: const Text('Staff'), selected: _worker, onSelected: (v) => setState(() => _worker = v)),
        ]),
        if (_organisation) TextField(key: const Key('party-form-person'), controller: _person, textCapitalization: TextCapitalization.words, decoration: const InputDecoration(labelText: 'Person to ask for (optional)')),
        TextField(key: const Key('party-form-phone'), controller: _phone, keyboardType: TextInputType.phone, decoration: const InputDecoration(labelText: 'Phone (optional)')),
        TextField(key: const Key('party-form-email'), controller: _email, keyboardType: TextInputType.emailAddress, decoration: const InputDecoration(labelText: 'Email (optional)')),
        WhereField(fieldKey: const Key('party-form-address'), choice: _address, api: widget.api, label: 'Address (optional)'),
        if (_customer) TextField(key: const Key('party-form-terms'), controller: _terms, keyboardType: TextInputType.number, decoration: const InputDecoration(labelText: 'Payment term in days (optional)')),
        if (_worker) TextField(key: const Key('party-form-hourly'), controller: _hourly, keyboardType: const TextInputType.numberWithOptions(decimal: true), decoration: const InputDecoration(labelText: 'What an hour costs you, in rand (optional)')),
        if (_problem != null) Padding(padding: const EdgeInsets.only(top: 8), child: Text(_problem!, key: const Key('party-form-problem'), style: const TextStyle(color: Color(0xFFB3261E)))),
        const SizedBox(height: 12),
        Row(children: [
          FilledButton(key: const Key('party-form-send'), onPressed: _sending ? null : _send, child: Text(_sending ? 'One moment…' : 'Continue')),
          const SizedBox(width: 8),
          TextButton(key: const Key('party-form-cancel'), onPressed: _sending ? null : widget.onClose, child: const Text('Cancel')),
        ]),
      ]),
    );
  }
}
