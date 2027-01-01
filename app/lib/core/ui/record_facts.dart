// What a record says about itself (docs/decisions/screens.md): what a person looks for first, and the bookkeeping behind "More details"; and what happened to it, in words. Nothing is left out, only put second.
import 'package:flutter/material.dart';

import '../../data/mail.dart';
import '../../data/place.dart';
import '../../slice_model.dart';
import '../office_theme.dart';
import '../plain_words.dart';
import 'where.dart';

/// A field as a person reads it: "Part paid", "No", "25 Dec 2026". The engine's own words stay as they are everywhere they are compared.
String shownField(SliceField f) => switch (f.display) {
      'true' => 'Yes',
      'false' => 'No',
      final s when RegExp(r'^[a-z]+(_[a-z]+)*$').hasMatch(s) => '${s[0].toUpperCase()}${s.substring(1).replaceAll('_', ' ')}',
      final s => plain(s),
    };

const Set<String> _always = <String>{'matchStatus', 'varianceAccepted', 'payable', 'taxInvoiceHeld', 'capital', 'inputTaxClaimable', 'inputTaxMinor', 'inputTaxReasons', 'claimDate', 'direction', 'receivedValueMinor'};
const Set<String> _whenNothing = <String>{'creditedMinor', 'unappliedMinor', 'unappliedCreditMinor', 'availableMinor', 'unallocatedMinor'};

/// The bookkeeping of a record: true for what goes behind "More details".
bool isDetail(SliceField f, {required bool person}) =>
    _always.contains(f.key) || (f.key == 'particularsComplete' && f.display == 'true') || (_whenNothing.contains(f.key) && RegExp(r'^R0(\.00)?$').hasMatch(f.display)) || (person && f.key == 'kind');

/// An address that opens a new mail to it, in the person's own mail app.
class MailAddress extends StatelessWidget {
  const MailAddress(this.to, {super.key, this.mailer = openMail});
  final String to;
  final Mailer mailer;

  @override
  Widget build(BuildContext context) => Semantics(
        button: true,
        label: 'Write a mail to $to',
        excludeSemantics: true,
        child: InkWell(
          key: const Key('mail-to'),
          onTap: () async {
            final messenger = ScaffoldMessenger.maybeOf(context);
            if (await mailer(to: to, subject: '', words: '') == Mailed.none) messenger?.showSnackBar(const SnackBar(content: Text('No mail app could be opened on this device.')));
          },
          child: Padding(padding: const EdgeInsets.symmetric(vertical: 3), child: Row(children: [Expanded(child: Text(to, style: const TextStyle(fontWeight: FontWeight.w500))), const Padding(padding: EdgeInsets.only(left: 8), child: Icon(Icons.mail_outline, size: 20))])),
        ),
      );
}

class RecordFacts extends StatelessWidget {
  const RecordFacts({super.key, required this.fields, this.person = false, this.more = const <Widget>[]});
  final List<SliceField> fields;
  final bool person;

  /// Shown last under "More details".
  final List<Widget> more;

  static const Set<String> _places = <String>{'address', 'siteAddress', 'mapPin'};
  String? get _pin => fields.where((f) => f.key == 'mapPin' && f.display.isNotEmpty).map((f) => f.display).firstOrNull;

  Widget _line(SliceField f) => Padding(
        padding: const EdgeInsets.symmetric(vertical: 4),
        child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
          SizedBox(width: 124, child: Text(f.label, style: const TextStyle(color: OfficeColors.quiet))),
          const SizedBox(width: 12),
          Expanded(child: _places.contains(f.key) ? MapAddress(Place(address: f.key == 'mapPin' ? '' : f.display, pin: _pin)) : f.key == 'email' && mailAddress(f.display) != null ? MailAddress(mailAddress(f.display)!) : Text(shownField(f), style: const TextStyle(fontWeight: FontWeight.w500))),
        ]),
      );

  @override
  Widget build(BuildContext context) {
    // the name is already the heading of a person's page
    final shown = fields.where((f) => f.display.isNotEmpty && !(person && f.key == 'name') && !(f.key == 'mapPin' && fields.any((a) => a.key == 'address' && a.display.isNotEmpty)));
    final first = shown.where((f) => !isDetail(f, person: person)), second = shown.where((f) => isDetail(f, person: person));
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      for (final f in first) _line(f),
      if (second.isNotEmpty || more.isNotEmpty)
        Theme(
          data: Theme.of(context).copyWith(dividerColor: Colors.transparent),
          child: ExpansionTile(
            key: const Key('record-more'),
            tilePadding: EdgeInsets.zero,
            childrenPadding: const EdgeInsets.only(bottom: 8),
            dense: true,
            expandedCrossAxisAlignment: CrossAxisAlignment.stretch,
            title: const Text('More details', style: TextStyle(fontSize: 14, color: OfficeColors.quiet)),
            children: [for (final f in second) _line(f), ...more],
          ),
        ),
    ]);
  }
}

const Map<String, String> _events = <String, String>{
  'document.issued': 'Made',
  'party.created': 'Added',
  'party.edited': 'Details changed',
  'payment.recorded': 'Payment recorded',
  'payment.allocated': 'Payment counted towards this',
  'payment.allocation_reversed': 'Payment taken off this again',
  'credit_note.issued': 'Credit note made',
  'expense.recorded': 'Expense recorded',
  'supplier_invoice.recorded': 'Bill recorded',
  'quotation.accepted': 'Accepted by the customer',
  'quotation.revised': 'Changed',
  'goods.received': 'Goods arrived',
};

/// "Credit note made"; what has no words of its own here is read as it is written.
String eventWords(String type) {
  final known = _events[type];
  if (known != null) return known;
  final s = type.replaceAll(RegExp('[._]'), ' ');
  return s.isEmpty ? s : '${s[0].toUpperCase()}${s.substring(1)}';
}

/// Who did it: one name when the same person asked and approved.
String byWords(String? actor, String? approvedBy) => approvedBy == null || approvedBy == actor ? (actor == null ? '' : 'by $actor') : '${actor == null ? '' : 'asked by $actor, '}approved by $approvedBy';

class HistoryLine extends StatelessWidget {
  const HistoryLine(this.entry, {super.key});
  final SliceHistoryEntry entry;

  @override
  Widget build(BuildContext context) {
    final by = byWords(entry.actor, entry.approvedBy);
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 5),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text(eventWords(entry.type)),
        Text('${momentWords(entry.at)}${by.isEmpty ? '' : ' $by'}', style: const TextStyle(fontSize: 13, color: OfficeColors.quiet)),
      ]),
    );
  }
}
