// A quote that was made, opened again to work on (docs/decisions/quote-page.md): the same page, holding what the person said when it was made. What it was sold at stays; changing it is one held revision.
import 'dart:convert';

import '../engine/engine_api.dart';
import 'quote_draft.dart';
import 'quote_photos.dart';

abstract class QuoteReopenApi {
  /// POST /engine/quotes/reopen: the quote as it stands now, whichever of its versions is asked for.
  Future<EngineResponse> quoteReopen(int quotationId);
}

class MadeQuote {
  const MadeQuote({required this.id, required this.number, required this.accepted, required this.issuedOn, this.validUntil = '', this.reference = '', this.deposit = 0, required this.linked, required this.opens, required this.earlierSent, this.two = false, this.photos = '', this.chosen, this.chosenAction});
  final int id;
  final int? number;
  final bool accepted;
  final String issuedOn, validUntil, reference;

  /// The deposit it asks for, in percent; 0 for none.
  final int deposit;

  /// A link to this version was made for the customer, and how often it was opened.
  final bool linked;
  final int opens;

  /// It has a second option; and its photos, as they were read, to tell whether they changed.
  final bool two;
  final String photos;

  /// Which option the customer said they would like, on the page behind their link, and the approval that waits for it.
  final int? chosen, chosenAction;

  /// The customer was sent a version this one replaced.
  final bool earlierSent;
}

/// The quote and what is on it, or null when the answer cannot be read whole: a line left out in silence would change what the customer was quoted.
({MadeQuote made, DraftQuote quote})? parseReopened(int status, Object? body) {
  if (status != 200 || body is! Map || body['result'] is! Map) return null;
  final r = body['result']! as Map, q = r['quotation'], lines = r['lines'], are = r['pricesAre'];
  if (q is! Map || lines is! List || lines.isEmpty || are is! String) return null;
  final id = q['id'], who = q['customerId'], name = q['customer'], sent = r['sent'];
  if (id is! int || who is! int || name is! String) return null;
  final read = lines.map(DraftLine.read).whereType<DraftLine>().toList();
  if (read.length != lines.length) return null;
  final second = r['other'], other = second is List ? second.map(DraftLine.read).whereType<DraftLine>().toList() : null, chosen = r['chosen'];
  if (second is List && (other!.length != second.length || other.isEmpty)) return null;
  final options = <DraftOption>[DraftOption(read, QuotePhoto.list(r['photos'])), if (other != null) DraftOption(other, QuotePhoto.list(r['otherPhotos']))];
  int? whole(Object? v) => v is int ? v : null;
  String text(Object? v) => v is String ? v : '';
  final issued = text(q['issuedOn']);
  return (
    made: MadeQuote(id: id, number: q['number'] is int ? q['number']! as int : null, accepted: q['status'] == 'accepted', issuedOn: issued, validUntil: text(q['validUntil']), reference: text(q['reference']), deposit: whole(q['depositPercent']) ?? 0, linked: sent is Map, opens: sent is Map && sent['opens'] is int ? sent['opens']! as int : 0, earlierSent: r['earlierSent'] == true, two: other != null, photos: photosOf(options.first), chosen: chosen is Map ? whole(chosen['option']) : null, chosenAction: chosen is Map ? whole(chosen['actionId']) : null),
    quote: DraftQuote(customer: DraftCustomer.known(who, name), options: options, issuedOn: issued, validUntil: text(q['validUntil']), reference: text(q['reference']), pricesAre: are, depositPercent: whole(q['depositPercent']) ?? 0),
  );
}

String photosOf(DraftOption o) => jsonEncode(<Object?>[for (final p in o.photos) p.toJson()]);

/// The change: the whole quote as the page shows it.
Map<String, Object?> revisionOf(MadeQuote made, DraftQuote quote, DraftView view, {DraftView? second}) => <String, Object?>{
      'quotationId': made.id,
      'pricesAre': view.pricesAre,
      ...quote.linesOf(view, quote.options.first),
      if (second != null) 'other': quote.otherOf(second) else if (made.two) 'other': null,
      if (photosOf(quote.options.first) != made.photos) 'photos': <Object?>[for (final p in quote.options.first.photos) p.toJson()],
      if (quote.issuedOn.isNotEmpty) 'issuedOn': quote.issuedOn,
      // only what changed is said, so that the card does not speak of what was never there
      if (quote.validUntil != made.validUntil) 'validUntil': quote.validUntil.isEmpty ? null : quote.validUntil,
      if ((quote.depositPercent ?? 0) != made.deposit) 'depositPercent': quote.depositPercent ?? 0,
      if (quote.reference.trim() != made.reference) 'reference': quote.reference.trim().isEmpty ? null : quote.reference.trim(),
    };
