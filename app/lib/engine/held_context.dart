// What an approver needs to SEE before approving a held action, read from the engine's own records: the names behind the record numbers in the payload and, for issuing an invoice, the draft the request points at (the held request holds
// only its number). Every read is best effort: a failure leaves the number shown instead of a name, or a plain "could not be loaded" line, and never blocks the decision. The screen computes nothing.
import '../slice_model.dart' show parseRecord;
import 'assistant_model.dart';
import 'engine_api.dart';

class HeldContext {
  final Map<int, String> names;
  final Map<String, Object?>? draft;
  const HeldContext(this.names, this.draft);
}

Future<HeldContext> loadHeldContext(EngineApi api, HeldAction held) async {
  if (held.card != null) return const HeldContext(<int, String>{}, null); // the engine's card already carries the names
  final names = <int, String>{};
  Map<String, Object?>? draft;
  final ids = <int>{};
  for (final key in const <String>['supplierId', 'partyId', 'assigneeId']) {
    final v = held.payload[key];
    if (v is int) ids.add(v);
  }
  final draftId = held.type == 'engine.invoice.issue' ? held.payload['draftId'] : null;
  if (draftId is int) {
    try {
      final response = await api.draft(draftId);
      final body = response.body;
      if (response.status == 200 && body is Map) {
        draft = <String, Object?>{for (final e in body.entries) e.key.toString(): e.value};
        final who = draft['partyId'];
        if (who is int) ids.add(who);
      }
    } catch (_) {
      draft = null;
    }
  }
  for (final id in ids) {
    try {
      final record = await api.record('party', id);
      final parsed = parseRecord(record.status, record.body);
      if (parsed != null) names[id] = parsed.title;
    } catch (_) {
      // the number is shown instead of a name
    }
  }
  return HeldContext(names, draft);
}
