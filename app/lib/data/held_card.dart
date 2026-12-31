// The approval card as the ENGINE worded it (GET /actions/pending, the `card` of each action; docs/decisions/approval-cards.md): a title and lines, drawn as they arrive. The app adds no words and works nothing out.
class HeldLine {
  final String label;
  final String value;

  /// The parts of this line the engine lets a person correct on the card; empty when there are none.
  final List<CardField> edit;
  const HeldLine(this.label, this.value, {this.edit = const <CardField>[]});
}

/// One part of a line that can be corrected: [value] is what it holds now, as a person would type it. The engine reads what is typed; the app only sends it.
class CardField {
  final String path;
  final String label;
  final String kind;
  final String value;

  /// The answers of a choice (kind 'choice'): what is sent, and the words for it.
  final List<MapEntry<String, String>> options;
  const CardField({required this.path, required this.label, required this.kind, required this.value, this.options = const <MapEntry<String, String>>[], this.place = false, this.pin});

  /// An address: typed with streets and the map. [pin] is the exact spot beside it, empty when there is none, null where one cannot be kept.
  final bool place;
  final String? pin;

  /// Where that spot is kept, beside the address.
  String get spotPath => '${path.substring(0, path.lastIndexOf('.') + 1)}mapPin';
}

/// The engine's title over a payment that a customer says they made (worker/src/engine/held-card.ts). The proof on it is theirs.
const String moneyIn = 'Is this money in your bank?';

class HeldCard {
  final String title;
  final List<HeldLine> lines;

  /// Which reading of the action this is; given back with a correction or an approval, so nobody approves something other than what they saw.
  final String? seen;

  /// The photos kept with it, on a card that can carry them; null on every other card.
  final List<int>? photos;

  /// The photographed paper this card was read from, drawn above the lines; null on every other card.
  final int? paper;

  /// Every page of that paper, in order.
  final List<int> pages;
  /// Another road that may fit better, only offered: the words for it, and what to put on the quote page (data/quote_said.dart).
  final ({String words, Object quote})? instead;

  /// What this person said about them before, and asked to have kept, with what has happened since. Only ever on their own card.
  final List<String> said;
  const HeldCard(this.title, this.lines, {this.instead, this.said = const <String>[], this.seen, this.photos, this.paper, this.pages = const <int>[], this.photoLabels = const <int, String>{}, this.photoKinds = const <({String value, String label})>[]});

  /// What each photo shows, and what a new one can be said to show; empty on a card that does not ask.
  final Map<int, String> photoLabels;
  final List<({String value, String label})> photoKinds;
}

/// Null when there is no card or any part of it cannot be read: half a card would hide something from the person approving.
HeldCard? parseHeldCard(Object? v) {
  if (v is! Map) return null;
  final title = v['title'];
  final raw = v['lines'];
  if (title is! String || title.isEmpty || raw is! List) return null;
  final lines = <HeldLine>[];
  for (final l in raw) {
    if (l is! Map || l['label'] is! String || l['value'] is! String) return null;
    lines.add(HeldLine(l['label'] as String, l['value'] as String, edit: _fields(l['edit'])));
  }
  final seen = v['seen'];
  final other = v['instead'];
  return HeldCard(title, lines, instead: other is Map && other['words'] is String && other['quote'] is Map ? (words: other['words'] as String, quote: other['quote'] as Object) : null, said: v['said'] is List ? (v['said'] as List).whereType<String>().toList() : const <String>[], seen: seen is String && seen.isNotEmpty ? seen : null, photos: v['photos'] is List ? (v['photos'] as List).whereType<int>().toList() : null, photoLabels: <int, String>{if (v['photoLabels'] is Map) for (final e in (v['photoLabels'] as Map).entries) if (int.tryParse('${e.key}') != null && e.value is String) int.parse('${e.key}'): e.value as String}, photoKinds: <({String value, String label})>[if (v['photoKinds'] is List) for (final k in v['photoKinds'] as List) if (k is Map && k['value'] is String && k['label'] is String) (value: k['value'] as String, label: k['label'] as String)], paper: v['paper'] is int ? v['paper'] as int : null, pages: v['pages'] is List ? (v['pages'] as List).whereType<int>().toList() : const <int>[]);
}

List<CardField> _fields(Object? v) => <CardField>[
      if (v is List)
        for (final f in v)
          if (f is Map && f['path'] is String && f['label'] is String && f['kind'] is String && f['value'] is String)
            CardField(path: f['path'] as String, label: f['label'] as String, kind: f['kind'] as String, value: f['value'] as String, place: f.containsKey('pin'), pin: f['pin'] is String ? f['pin'] as String : null, options: <MapEntry<String, String>>[
              if (f['options'] is List)
                for (final o in f['options'] as List)
                  if (o is Map && o['value'] is String && o['label'] is String) MapEntry<String, String>(o['value'] as String, o['label'] as String),
            ]),
    ];

/// The app's own title for a held action, used only when the engine sent no card.
String heldTitle(String type) {
  switch (type) {
    case 'engine.party.create':
      return 'Add a customer or supplier';
    case 'engine.party.edit':
      return 'Change a customer or supplier';
    case 'engine.expense.record':
      return 'Record an expense';
    case 'engine.expense.void':
      return 'Void an expense';
    case 'engine.supplier_invoice.record':
      return 'Record a supplier bill';
    case 'engine.payment.record':
      return 'Record a payment';
    case 'engine.supplier_payment.record':
      return 'Pay a supplier';
    case 'engine.payment.refund':
      return 'Refund an overpayment';
    case 'engine.refund.record':
      return 'Refund credit';
    case 'engine.job.create':
      return 'Make a job';
    case 'engine.job.schedule':
      return 'Schedule a job';
    case 'engine.job.assign':
      return 'Put someone on a job';
    case 'engine.job.cancel':
      return 'Cancel a job';
    case 'engine.job.link':
      return 'Tie money to a job';
    case 'engine.job.complete':
      return 'Mark a job done';
    case 'engine.job.snag_raise':
      return 'Note a snag';
    case 'engine.job.snag_change':
      return 'Change a snag';
    case 'engine.job.snag_close':
      return 'Close a snag';
    case 'engine.quotation.create':
      return 'Make a quotation';
    case 'engine.invoice.issue':
      return 'Issue an invoice';
    default:
      final bare = type.startsWith('engine.') ? type.substring(7) : type;
      return bare.replaceAll('_', ' ').replaceAll('.', ' ');
  }
}
