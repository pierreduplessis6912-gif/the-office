> **Status:** unaudited. **Verified:** not yet. **Owns:** none.

# Cited prose answers: a model puts the engine's answer into words (2026-12-06)

**Status:** BUILT, and run against the real model on staging 2026-12-06 (run 47703713472): PASSED the pass rule (5 of 6 questions had words; the 6th named a customer not in the sample). The app shows the words (built 2026-12-07, CI only).

## What was decided (architect's call, on Pierre's "Continue")
1. **Opt-in, second step.** `POST /engine/interpret` with `"explain": true`. After the interpreter routes a free question to a read and the engine answers, a second model call writes two or three plain sentences about that result. Without the flag nothing changes.
2. **The structured answer always comes too.** The words are `told: {text, via, from}` beside `result`, never instead of it. `from` names the read the words are about, so a person can see which records stand behind them.

## The guards
1. **No new figures.** Every digit-run in the words must already be in the result (amounts from a `...Minor` field in rand, a list's length, digits in any string, such as a document number). Anything else: no words.
2. **Honest when off.** No model, a bad reply, an empty one, brackets or braces, over 600 characters, or a result over 6000 characters: `told` is absent and the structured answer stands.
3. **Words only.** The model is told not to calculate, compare, or say anything was done. It writes nothing and moves nothing.
4. **Records stay on Cloudflare.** The prompt holds stored records, so the route `explain.read` is a RESTRICTED route (docs/MODEL_ROUTES.md): DeepSeek on Cloudflare, no fallback to Moonshot, unless an override names the route exactly.

## The pass rule for the real-model run (written before the run)
On staging, with Pierre's word: ask 6 free questions that route to reads. Pass when every answer that has words has no figure absent from its result, none claims an action, and at least 4 of 6 have words.

## Not in this slice
- (Built 2026-12-07) The app asks with `explain` and shows `told` beside the structured answer, or alone when the app has no card for that read (`lib/engine/assistant_model.dart`, `assistant_panel.dart`). It reaches the phone only after a merge to main.
- Sentence-by-sentence record citations: `from` names the read, not each sentence's records.
- (Built 2026-12-07) The voice route passes `explain`; the photo-caption route does not.
