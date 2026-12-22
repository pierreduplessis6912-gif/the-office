// One held action a person can decide where they are: its card, and approve or decline. The engine worded the card and checks the decision; this only carries it (docs/decisions/approval-cards.md, section 6).
import '../core/records_changed.dart';
import '../engine/assistant_model.dart';
import '../engine/engine_api.dart';
import '../engine/held_context.dart';

/// An engine that can read ONE waiting action (the real one over HTTP). Without it the whole list is read.
abstract class PendingOne {
  Future<EngineResponse> pendingOne(int actionId);
}

class Approvable {
  const Approvable(this.api, this.actionId);
  final EngineApi api;
  final int actionId;

  /// The card, or null when this person cannot see it here (someone else approves it) or it could not be read.
  Future<HeldCard?> card() async {
    try {
      final engine = api;
      final r = engine is PendingOne ? await (engine as PendingOne).pendingOne(actionId) : await engine.pending();
      final held = parseHeld(r.status, r.body, actionId);
      if (held == null) return null;
      final c = await loadHeldContext(engine, held);
      return HeldCard(heldHeading(held), heldLines(held, names: c.names, draft: c.draft));
    } catch (_) {
      return null;
    }
  }

  Future<AssistantOutcome> decide({required bool approve}) async {
    AssistantOutcome out;
    try {
      final r = approve ? await api.confirm(actionId) : await api.reject(actionId);
      out = parseDecision(r.status, r.body, confirmed: approve);
    } catch (_) {
      out = const AssistantOutcome(ok: false, message: 'The Office could not be reached. Nothing was changed.');
    }
    if (out.ok && approve) RecordsChanged.instance.tell();
    return out;
  }
}
