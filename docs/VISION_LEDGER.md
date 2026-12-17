> **Status:** real. **Verified:** 2026-12-07 (refreshed from 2026-11-30: each changed row checked against `worker/src/engine/` and the decision file that owns it; rows not listed under "F. What changed" were not re-checked and keep their earlier status). **Owns:** none.

# Vision ledger: what was designed and agreed, against what the engine has

Written 2026-11-30 because [CAPABILITY_MAP.md](CAPABILITY_MAP.md) tracks the engine's ERP rows only, so the wider vision was not being tracked at all. This lists every principle and designed idea found in the constitution, the design documents and the pinned ideas, with one status each. Companion to [WHERE_WE_ARE.md](WHERE_WE_ARE.md).

**Status key:** **ENGINE** = built in the engine. **PARTIAL** = some of it. **LEGACY** = exists only in the live `main` system, not in the engine. **DESIGNED** = written down, built nowhere. **PARKED** = deliberately waiting for a trigger.

Not every line was re-read in code. Nothing built since 2026-11-30 is connected to a real channel or merged to `main`: "built" below means built on `engine-phase1` and CI-tested. Where a status rests on a document and not a code check, it says "doc".

## A. The 28 constitution principles
| # | Principle | Status | Note |
|---|---|---|---|
| 1 | Deterministic before AI | ENGINE | Money, permissions, and execution are code; the model only reads the sentence |
| 2 | AI is a translator, not business logic | ENGINE | Interpreter proposes; the engine decides |
| 3 | Nothing is lost | ENGINE | Events are permanent; voids and corrections, never deletes |
| 4 | Search before browse | PARTIAL | Memory recall (2026-11-30) searches what was said; the other `.find` reads are per type |
| 5 | Multi-membership (found by every real relation) | PARTIAL | Records link to parties and documents; `party.overview` gives everything about one customer; no such view for other things |
| 6 | Threading needs a hard key | ENGINE | Documents carry real ids (order, receipt, bill, invoice) |
| 7 | Suppression is not completion | PARTIAL | Held, declined, voided are distinct; no "snooze/never again" |
| 8 | Decide and execute are separate | ENGINE | Propose, hold, approve, execute |
| 9 | Queues decouple producer and consumer | PARTIAL | Held proposals are the queue; no background processing |
| 10 | Loose vs owned relationships named | ENGINE | doc |
| 11 | Business objects convert along a funnel | ENGINE | Quote to invoice; a lead advances by stage and a won lead names the customer it became (`leads.ts`) |
| 12 | Standard shapes first | ENGINE | doc |
| 13 | Matching and "did you mean" are separate layers | PARTIAL | Memory recall is exact-match only by design; no similar-name check yet (open question 56) |
| 14 | Stemming is indexing | ENGINE | In memory recall (2026-11-30) |
| 15 | Synonyms are data | ENGINE | In memory recall (2026-11-30): a stored list, not a judgment |
| 16 | Immutable history, mutable pointers | ENGINE | The core design |
| 17 | One chain, one source of truth | ENGINE | Derived figures, one derivation each |
| 18 | An index is a precomputed answer | PARTIAL | Measures, attention list; no general precomputing |
| 19 | Silence is success | PARTIAL | "What needs attention" exists, and a 06:00 phone notification summarises it (built in the app, reaches the phone only after a merge to `main`); no pushes from the server |
| 20 | One Office, many doors | PARTIAL | Print, link, MCP, voice and photo capture, and email, WhatsApp and SMS doors that keep a message in the inbox (all CI-tested; **none connected to a real address or number**; WhatsApp parked on Meta's verification); no share-out |
| 21 | Generic lifecycle, specific capability | ENGINE | One propose, hold, approve path |
| 22 | Capabilities emerge from captured reality | PARTIAL | Capture becomes held proposals, and what is said is now also kept (memory, inbox); kept reality does not yet feed new capabilities |
| 23 | A worker owns a primitive | ENGINE | Engine modules per concept, with ownership tests |
| 24 | Share what's known, don't guess what's meant | PARTIAL | Interpreter asks when unsure; ambiguity handling not broad |
| 25 | The interface disappears; conversation is primary | PARTIAL | Engine app has rooms plus an assistant; a free question is read to an engine read and answered with the structured result plus a few plain sentences (`explain.read`, tested on staging, app display not yet on the phone) |
| 26 | Permission-aware answers | ENGINE | A hidden record answers exactly like a missing one |
| 27 | A network, not modules | PARTIAL | "How is Dube doing?" is answered across owed, quotations, jobs, cases, lead and messages (`party.overview`, each figure naming its records); other cross-record questions are not |
| 28 | Truth, then relationship, then cognition | PARTIAL | **Truth layer is built. Relationship is started** (parties with roles, memory, inbox, overview). **Cognition is a first slice:** the review suggests and the explanation words an answer; neither decides or records |

## B. Designed ideas that never made the map
| Idea | Source | Status |
|---|---|---|
| **Memory:** notes, decisions, ideas, what a customer said, kept and recalled | project vision; `memory.ts` | **PARTIAL (2026-11-30).** Engine M1 built: remember, withdraw, recall by words, about a record ([decisions/memory.md](decisions/memory.md)). App, sentences, voice, photos and timeline not yet |
| **Search and recall:** "what did Mokoena say about the grout?", find a photo | Principles 4, 13 to 15 | PARTIAL: recall by words over memories, and the inbox is findable; no search across every record type, no "did you mean" |
| **Pulse / Heartbeat:** observe reality, compare to expectation, explain the deviation | strategy-and-philosophy | **DESIGNED, PARKED** until volume exists. No code anywhere |
| **Chain automation:** a trigger layer that notices a state change and proposes the next action | strategy-and-philosophy (2026-07-25) | **DESIGNED.** Engine has no triggers; hourly cron exists only in legacy |
| **Proactive follow-ups** (late payment, quote follow-up) | FUTURE_CAPABILITIES P03, P04; `followup.ts` | PARTIAL: the attention list and the review suggest what to chase; nothing sends or reminds on its own |
| **GRN-informed pricing** ("last price paid for vinyl was R180/sqm") | strategy-and-philosophy | PARTIAL: engine holds price history and `prices.find`; nothing offers it while pricing |
| **Atlas** (one register per concept of what must always be true) | ATLAS.md | LEGACY; the engine's twelve invariants and integrity verifier do part of this |
| **Scale by scope, not by product** | strategy-and-philosophy | ENGINE in spirit (one code path, permissions differ) |
| **Identity:** canonical person across customer, supplier, staff | IDENTITY_ARCHITECTURE, RELATIONAL_IDENTITY | PARTIAL: one party can hold several roles (customer and supplier); no staff or personal characters across them |
| **Characters** (wife, nanny, staff kept apart from money) | strategy-and-philosophy | LEGACY |
| **Job cards** as their own room | JOB_CARDS_ARCHITECTURE | PARTIAL: engine jobs and a Jobs room |
| **Calendar integration** | CALENDAR_INTEGRATION_ARCHITECTURE | LEGACY (hands an event to the phone calendar) |
| **Ask and research:** answer from outside the business's own data | ASK_AND_RESEARCH_ARCHITECTURE | DESIGNED |
| **Conversational BI:** a persistent analytical relationship, trends, what changed | CONVERSATIONAL_BI_ARCHITECTURE | PARTIAL: legacy analysis layer; engine has measures only |
| **Onboarding by conversation** | ONBOARDING_JOURNEY | LEGACY (part) |
| **Self-help:** the Office teaches from its own recorded decisions | SELF_HELP_ARCHITECTURE | DESIGNED |
| **WhatsApp channel** | WHATSAPP_CHANNEL_ARCHITECTURE; W01 to W12 | PARTIAL: the signed WhatsApp door is built and CI-tested (`docs/decisions/whatsapp-adapter.md`), not connected, parked on Meta's verification; the Android share sheet (changed plan, 2026-07-11) is not in the engine |
| **Projection layer:** the orb, a reply that tells the app how to present it, rooms on intent | PROJECTION_VISION, VISION, ENVELOPE | PARTIAL: legacy envelope; engine app has an assistant and rooms; no orb-driven projection |
| **Spoken follow-ups and workspace context** ("compare that to August") | CONTEXT.md | LEGACY |
| **Date ranges and filtered voice queries** | overview memory | LEGACY (reports); engine measures have periods |
| **Conversation front door** (talks naturally, hands real work to the engine) | CONVERSATIONAL_LAYER | PARTIAL: the engine's interpreter reads a sentence into a capability and `explain.read` words the answer; no multi-turn conversation |
| **Observed behaviour becomes policy only with owner approval** | ROADMAP stage 5 | DESIGNED |

## C. The future-capabilities register (`FUTURE_CAPABILITIES.md`)
| Group | Items | Status |
|---|---|---|
| M Marketing | M01 to M08 | DESIGNED, nothing in the engine |
| N Office Network | N01 to N12 | DESIGNED. The customer link is the only seed |
| W WhatsApp | W01 to W12 | PARTIAL: the incoming door is built (not connected); W08 (signed document links) is ENGINE; sending is not built |
| A AI ecosystem and MCP | A01 to A12 | PARTIAL: A02 MCP and A10 authorisation built for part of the engine |
| P Proactive | P01 to P12 | PARTIAL: P12 approval-controlled execution is ENGINE; the rest not |
| I Integrations | I01 to I07 | DESIGNED |
| S Scale and fleet | S01 to S13 | PARTIAL: S10 recovery tests and S12 isolation tests exist; fleet provisioning not |
| D Devices | D01 to D08 | DESIGNED |
| C Commercial | C01 to C10 | PARTIAL: billing and PayFast on legacy only |
| V Long-horizon | V01 to V06 | DESIGNED |

## D. The promises in the project description, one by one
| Promise | Status |
|---|---|
| Lives inside the tools people already use | **Not met live.** Email, WhatsApp and SMS doors are built and tested, none connected; the app is the only live door |
| Voice notes, photos, messages, documents become structured knowledge | PARTIAL: voice, photos, emails and texts are kept in the inbox, matched on what is certain and findable (kept photos and voice notes can be seen and played in the app); a bill or receipt photo becomes a held proposal; only what is said as a memory is recalled as knowledge |
| Knows customers, suppliers, products, jobs, invoices, payments | ENGINE |
| Appointments, reminders | PARTIAL: jobs and scheduling; **reminders built 2026-12-17** ([decisions/reminders.md](decisions/reminders.md): one record shown on its invoice, job or page and on the full list; one sentence makes several; due ones are in needs-attention); alerts at an exact time not built |
| Relationships, business events, ideas, decisions | PARTIAL: ideas and decisions are memory (built); business events are the event log; relationships only as party links and the customer overview |
| Memory, not storage: knowledge gains confidence, context grows | PARTIAL: memory is built and recalled; confidence growth is not |
| Every conclusion has provenance, every action attributable | ENGINE (strongest part) |
| When uncertain it asks; when confident it acts | PARTIAL: it always holds money actions; no earned autonomy |
| One consistent voice, workers behind the scenes | PARTIAL: one interpreter, one door, one review and one explanation voice |
| Learns by participating, no forms | **Not built** |
| Gets better silently, no retraining | Not met: the engine has no way of learning from use |

## E. What this shows
1. **The engine is the truth layer of Principle 28, and it is strong.** Provenance, permissions, held actions, recoverability and (since 2026-12-06) a backup that refuses to run past its size limit are built and tested.
2. **Relationship is started; cognition is a first slice.** Memory, recall by words, the customer overview, the inbox and leads are built. Still missing: search across every record type, triggers and reminders, Pulse, earned autonomy and learning from use.
3. **The channel is built but not connected.** Email, WhatsApp and SMS doors exist and are tested; a real number or address and the owner's setup are what is missing. Nothing built since 2026-11-30 reaches a phone until a merge to `main`.
4. **The map tracked rows, so the vision slipped.** A capability-map change that closes a row should also say which line of this ledger it moves.
5. **Several "LEGACY" items still need a decision, not just a build:** carry the legacy design into the engine, redesign it on events, or drop it (similar-name checks, spoken follow-ups with workspace context, calendar, onboarding by conversation). That choice is Pierre's per item.

## F. What changed since 2026-11-30
Memory (M1, already reflected 2026-11-30), leads and the pipeline, service cases, assets and field capacity, the customer overview and customer sales report, the inbox with voice, photo, email, WhatsApp and SMS doors, kept attachments and kept-file viewing in the app, the AI review and the explanation words, spoken corrections, and the backup size guard. See [BLOCKS.md](BLOCKS.md) for each block's state and the decision file for each.

**Since 2026-12-07 (added 2026-12-15, ledger rows above not re-read):** the orb's conversational BI (a persistent tap-and-talk orb scoped to the page, margin, trend and whole-business reads, the glossary), the morning note, and onboarding (the way in, the app on the engine, setup card and list imports, "What you can say", the orb's unprompted rules, a journey proof). Principle 25 (conversation is primary) and "Onboarding by conversation" move from LEGACY toward PARTIAL: a first run and a setup card exist, but the guided first conversation is NOT built (onboarding frozen by Pierre 2026-12-15 until the UX is designed). The ledger's "Verified" date stays 2026-12-07 for its rows.
