> **Status:** unaudited. **Verified:** not yet. **Owns:** none.

# The conversation, declared as data (2026-12-02, block 2 of docs/BLOCKS.md)

**Status:** BUILT and PROVEN in CI with a scripted model. A real-model run over the migrated entries has not been made yet; it needs Pierre's word. Extends `interpreter-stack.md`.

## The problem it fixes
Every sentence the assistant understood was a hand-written block in `interpret.ts`: check the words, resolve the names, work the dates out, build the payload. Each new capability meant another block and another set of hand-written hostile cases. That is the "sentence by sentence" slowness Pierre named on 2026-12-01.

## What changed
- `worker/src/engine/speech.ts` declares an entry as **data**: what the model is shown, each word it may supply with a **kind** (`text`, `enum`, `customer`, `month`, `range`), and for a write how the engine's own payload is built from the words.
- One generic runner (`runSpeech` in `interpret.ts`) does the rest through the same door as any client: `invokeRead` for a read, `proposeCapabilityAs` for a write (validated by the contract, permission-checked, HELD for a person to approve).
- **Who may use an entry is never written in the table.** It is whatever the capability's own contract (or read) says. A capability a role cannot use is not offered to the model for that role.
- 27 of the 36 entries are declared, with these kinds of word: `text`, `enum` (optionally also required in the sentence), `customer`, `supplier`, `item`, `place`, `quantity`, `cents`, `flag`, `day`, `week`, `month` and `range`. A write may also say the sentence must contain a word (`mustSay`, so a question never closes a year) and may answer "ask this instead" (which order?) rather than a payload. The text the model is shown for each is unchanged and every existing interpreter check still passes (reads, parties, jobs, all stock writes, expenses, supplier payments, goods receipts, year close).
- Still hand-written, nine entries that carry their own rules: recording a customer payment (reads the customer's currency first), quotations and invoice drafts and issuing (the VAT rule and the cent split), supplier bills read from a photograph, memory (its own regex), bank reconciliation, and attention (guards against narrowing). Each moves over by adding a kind or a hook, not by adding a handler.

## The generic safety suite (`tools/engine-speech-safety.test.js`)
Built from the catalogue as the model is shown it, so a new entry is attacked the day it is added, with no sentence written. For every entry: a field it does not list (also on top of a fair-looking call), an invented id or tax rate, each word given a number, a negative, an object or nothing, a write with none of its words, amounts that are negative, nothing, absurd or fractional, and a tax word that is not allowed. Nothing may be written beyond the capture and an observation, nothing may be held, and nothing may crash. For each role, any capability that role is not offered must be not understood even when the model chooses it. A positive control proves the harness can see a held action. Two breakages are proved caught (`engine-breakage.js --only "speech:"`).

## What this does not claim
The suite proves the engine stays safe whatever a model says. It does not prove a real model chooses well; that is the real-model run, held until Pierre says.
