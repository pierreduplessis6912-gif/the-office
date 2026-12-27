// What comes next on a quote, and how far it is (docs/decisions/quote-page.md): one step at a time, said by the red button, so nobody has to know the way.
import '../../data/after_yes.dart' show AfterYesApi;
import '../../data/quote_draft.dart';
import '../../data/quote_made.dart' show revisionOf;
import 'maker_words.dart';
import 'making.dart';

/// The one thing to do next; the red button says it.
enum NextStep { first, amount, which, price, customer, vat, check, changes, send, chosen, accepted, done }

extension MakingNext on Making {
  String get who => whoShort(quote.customer?.name);

  ({NextStep step, String words}) get next {
    if (pending != null) return (step: NextStep.amount, words: 'Say how much');
    if (quote.lines.isEmpty) return (step: NextStep.first, words: 'Add the first line');
    final v = view, open = unsettled;
    if (open != null) return (step: NextStep.which, words: 'Say which ${shortName(open.description ?? 'one').toLowerCase()}');
    if (bareElsewhere != null) return (step: NextStep.price, words: 'Give it a price');
    if (quote.customer == null) return (step: NextStep.customer, words: 'Choose the customer');
    if (v != null && v.pricesAre.isEmpty) return (step: NextStep.vat, words: 'Say if VAT is added');
    final m = made;
    if (m == null) return (step: NextStep.check, words: 'Check and approve');
    if (changed) return (step: NextStep.changes, words: 'Check the changes');
    if (m.accepted) return (step: NextStep.done, words: api is AfterYesApi ? 'What comes next' : 'Back to your quotes');
    if (m.chosen != null) return (step: NextStep.chosen, words: two ? 'Approve option ${m.chosen}' : 'Approve their yes');
    if (!m.linked && !handedOn) return (step: NextStep.send, words: m.earlierSent ? 'Send the new one' : 'Send to $who');
    return (step: NextStep.accepted, words: 'Mark it accepted');
  }

  /// The first line nobody priced yet.
  DraftRow? get bare => view?.rows.where((r) => r.unitPriceMinor == null).firstOrNull;

  /// The other option, when a line on it has no price.
  int? get bareElsewhere {
    for (var i = 0; i < views.length; i++) {
      if ((views[i]?.unpriced ?? 0) > 0) return i;
    }
    return null;
  }

  /// How far it is: 0 being made, 1 approved, 2 with the customer; and the three words for it.
  ({int at, List<String> words}) get stage {
    final m = made, moved = changed;
    final at = m == null ? 0 : moved ? 1 : m.linked || handedOn || m.accepted ? 2 : 1;
    return (at: at, words: <String>['Making it', moved ? 'Changed' : 'Approved', m == null || moved ? 'Sent' : m.accepted ? 'Accepted' : m.chosen != null ? 'They said yes' : m.opens > 0 ? 'Opened' : handedOn || !m.linked ? 'Sent' : 'Link made']);
  }

  /// What is sent for approval.
  ({String capability, Map<String, Object?> payload}) get proposal => made == null ? (capability: 'quotation.create', payload: quote.proposal(views.first!, second: _second)) : (capability: 'quotation.revise', payload: revisionOf(made!, quote, views.first!, second: _second));

  DraftView? get _second => two ? views[1] : null;
}
