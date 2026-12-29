// One held action a person can decide where they are: its card, and approve or decline. The engine worded the card and checks the decision; this only carries it (docs/decisions/approval-cards.md, section 6).
import '../core/records_changed.dart';
import '../engine/assistant_model.dart';
import '../engine/assistant_panel.dart' show EngineCaptureFile;
import '../engine/engine_api.dart';
import '../engine/held_context.dart';
import 'papers.dart';
import 'sent_once.dart';

/// An engine that can read ONE waiting action (the real one over HTTP). Without it the whole list is read.
abstract class PendingOne {
  Future<EngineResponse> pendingOne(int actionId);
}

/// An engine that can correct a waiting action on its card, and approve exactly the reading a person saw (docs/decisions/approval-cards.md, section 7).
abstract class HeldEdits {
  Future<EngineResponse> editHeld(int actionId, String seen, Map<String, String> changes);
  Future<EngineResponse> confirmSeen(int actionId, String seen);

  /// A photo kept with a delivery; null when there is none to show.
  Future<List<int>?> evidencePhoto(int photoId);
}

/// Said when something broke before the answer could be read. It never claims that nothing happened: nobody knows that yet.
const String unsure = 'I could not read the answer. Open this again to see how it stands.';

/// What became of a correction: the card as it now stands, or why nothing was changed.
class CardEdit {
  const CardEdit({this.card, this.problem});
  final HeldCard? card;
  final String? problem;
}

class Approvable {
  Approvable(this.api, this.actionId);
  final EngineApi api;
  final int actionId;

  /// The document an approval made, once it is approved.
  int? documentId;

  /// The card, or null when this person cannot see it here (someone else approves it) or it could not be read.
  Future<HeldCard?> card() async {
    try {
      final engine = api;
      final r = engine is PendingOne ? await (engine as PendingOne).pendingOne(actionId) : await engine.pending();
      final held = parseHeld(r.status, r.body, actionId);
      if (held == null) return null;
      final worded = held.card;
      if (worded != null) return worded;
      final c = await loadHeldContext(engine, held);
      return HeldCard(heldHeading(held), heldLines(held, names: c.names, draft: c.draft));
    } catch (_) {
      return null;
    }
  }

  /// Whether [card] can be corrected here at all.
  bool canEdit(HeldCard card) => api is HeldEdits && card.seen != null;

  /// Sends what was typed, by field. Nothing is approved; the action keeps waiting.
  Future<CardEdit> edit(HeldCard card, Map<String, String> changes) async {
    final engine = api;
    final seen = card.seen;
    if (engine is! HeldEdits || seen == null) return const CardEdit(problem: 'This cannot be changed here.');
    try {
      final r = await (engine as HeldEdits).editHeld(actionId, seen, changes);
      final now = r.status == 200 ? parseHeld(r.status, r.body, actionId)?.card : null;
      if (now != null) return CardEdit(card: now);
      final body = r.body;
      final said = body is Map ? body['message'] : null;
      return CardEdit(problem: said is String && said.isNotEmpty ? said : 'That could not be changed. Try again.');
    } catch (e) {
      return CardEdit(problem: noAnswerWords(e, other: unsure));
    }
  }

  /// Keeps a photo and puts it on the card.
  Future<CardEdit> addPhoto(HeldCard card, List<int> bytes, {required String filename, required String contentType, String? of}) async {
    try {
      final r = await api.captureImage(bytes, kind: 'photo', intent: 'evidence', idempotencyKey: 'evidence-$actionId-${DateTime.now().microsecondsSinceEpoch}', filename: filename, contentType: contentType);
      final body = r.body;
      final id = r.status == 200 && body is Map ? body['captureId'] : null;
      if (id is int) return edit(card, <String, String>{'photos.add': of == null ? '$id' : '$id|$of'});
      final said = body is Map ? body['message'] : null;
      return CardEdit(problem: said is String && said.isNotEmpty ? said : 'The photo could not be sent. Try again.');
    } catch (_) {
      return const CardEdit(problem: 'The photo could not be sent. Try again.');
    }
  }

  /// More pages for the paper on this card: read, and added to it.
  Future<CardEdit> addPages(HeldCard card, List<EngineCaptureFile> pages) async {
    final engine = api;
    if (engine is! PapersApi) return const CardEdit(problem: 'Pages cannot be added here.');
    try {
      final r = await (engine as PapersApi).sendPaper(pages, idempotencyKey: 'page-$actionId-${DateTime.now().microsecondsSinceEpoch}', addTo: actionId, seen: card.seen);
      final now = r.status == 200 ? parseHeld(r.status, r.body, actionId)?.card : null;
      if (now != null) return CardEdit(card: now);
      final body = r.body;
      final said = body is Map ? body['message'] : null;
      return CardEdit(problem: said is String && said.isNotEmpty ? said : 'The page could not be added. Try again.');
    } catch (_) {
      return const CardEdit(problem: 'The Office did not answer in time. Close the card and open it again to see whether the page was added.');
    }
  }

  /// [seen] is the reading the person has in front of them: when the action was changed since, the engine refuses.
  Future<AssistantOutcome> decide({required bool approve, String? seen}) async {
    AssistantOutcome out;
    try {
      final engine = api;
      final r = !approve
          ? await api.reject(actionId)
          : seen != null && engine is HeldEdits
              ? await (engine as HeldEdits).confirmSeen(actionId, seen)
              : await api.confirm(actionId);
      out = parseDecision(r.status, r.body, confirmed: approve);
      final body = r.body, came = body is Map ? body['outcome'] : null, id = came is Map ? came['documentId'] : null;
      if (out.ok && approve && id is int) documentId = id;
    } catch (e) {
      out = AssistantOutcome(ok: false, message: noAnswerWords(e, other: unsure));
    }
    if (out.ok && approve) RecordsChanged.instance.tell();
    return out;
  }
}
