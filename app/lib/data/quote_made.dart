// A quote that was made, opened again to work on (docs/decisions/quote-page.md): the same page, holding what the person said when it was made. What it was sold at stays; changing it is one held revision.
import '../engine/engine_api.dart';
import 'quote_draft.dart';

abstract class QuoteReopenApi {
  /// POST /engine/quotes/reopen: the quote as it stands now, whichever of its versions is asked for.
  Future<EngineResponse> quoteReopen(int quotationId);
}

class MadeQuote {
  const MadeQuote({required this.id, required this.number, required this.accepted, required this.issuedOn, this.validUntil = '', this.reference = '', required this.linked, required this.opens, required this.earlierSent});
  final int id;
  final int? number;
  final bool accepted;
  final String issuedOn, validUntil, reference;

  /// A link to this version was made for the customer, and how often it was opened.
  final bool linked;
  final int opens;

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
  String text(Object? v) => v is String ? v : '';
  final issued = text(q['issuedOn']);
  return (
    made: MadeQuote(id: id, number: q['number'] is int ? q['number']! as int : null, accepted: q['status'] == 'accepted', issuedOn: issued, validUntil: text(q['validUntil']), reference: text(q['reference']), linked: sent is Map, opens: sent is Map && sent['opens'] is int ? sent['opens']! as int : 0, earlierSent: r['earlierSent'] == true),
    quote: DraftQuote(customer: DraftCustomer.known(who, name), options: <DraftOption>[DraftOption(read)], issuedOn: issued, validUntil: text(q['validUntil']), reference: text(q['reference']), pricesAre: are),
  );
}

/// The change: the whole quote as the page shows it.
Map<String, Object?> revisionOf(MadeQuote made, DraftQuote quote, DraftView view) => <String, Object?>{
      'quotationId': made.id,
      'pricesAre': view.pricesAre,
      ...quote.linesOf(view),
      if (quote.issuedOn.isNotEmpty) 'issuedOn': quote.issuedOn,
      // only what changed is said, so that the card does not speak of what was never there
      if (quote.validUntil != made.validUntil) 'validUntil': quote.validUntil.isEmpty ? null : quote.validUntil,
      if (quote.reference.trim() != made.reference) 'reference': quote.reference.trim().isEmpty ? null : quote.reference.trim(),
    };
