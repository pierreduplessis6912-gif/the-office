> **Status:** real. **Verified:** 2026-11-30 (principles and designs read from the documents; the engine column checked by searching `worker/src/engine/` for each concept). **Owns:** none.

# Vision ledger: what was designed and agreed, against what the engine has

Written 2026-11-30 because [CAPABILITY_MAP.md](CAPABILITY_MAP.md) tracks the engine's ERP rows only, so the wider vision was not being tracked at all. This lists every principle and designed idea found in the constitution, the design documents and the pinned ideas, with one status each. Companion to [WHERE_WE_ARE.md](WHERE_WE_ARE.md).

**Status key:** **ENGINE** = built in the engine. **PARTIAL** = some of it. **LEGACY** = exists only in the live `main` system, not in the engine. **DESIGNED** = written down, built nowhere. **PARKED** = deliberately waiting for a trigger.

Not every line was re-read in code. Where a status rests on a document and not a code check, it says "doc".

## A. The 28 constitution principles
| # | Principle | Status | Note |
|---|---|---|---|
| 1 | Deterministic before AI | ENGINE | Money, permissions, and execution are code; the model only reads the sentence |
| 2 | AI is a translator, not business logic | ENGINE | Interpreter proposes; the engine decides |
| 3 | Nothing is lost | ENGINE | Events are permanent; voids and corrections, never deletes |
| 4 | Search before browse | PARTIAL | Memory recall (2026-11-30) searches what was said; the other `.find` reads are per type |
| 5 | Multi-membership (found by every real relation) | PARTIAL | Records link to parties and documents; no general "everything about X" view |
| 6 | Threading needs a hard key | ENGINE | Documents carry real ids (order, receipt, bill, invoice) |
| 7 | Suppression is not completion | PARTIAL | Held, declined, voided are distinct; no "snooze/never again" |
| 8 | Decide and execute are separate | ENGINE | Propose, hold, approve, execute |
| 9 | Queues decouple producer and consumer | PARTIAL | Held proposals are the queue; no background processing |
| 10 | Loose vs owned relationships named | ENGINE | doc |
| 11 | Business objects convert along a funnel | PARTIAL | Quote to invoice yes; **lead to customer: no leads in the engine** |
| 12 | Standard shapes first | ENGINE | doc |
| 13 | Matching and "did you mean" are separate layers | PARTIAL | Memory recall is exact-match only by design; no similar-name check yet (open question 56) |
| 14 | Stemming is indexing | ENGINE | In memory recall (2026-11-30) |
| 15 | Synonyms are data | ENGINE | In memory recall (2026-11-30): a stored list, not a judgment |
| 16 | Immutable history, mutable pointers | ENGINE | The core design |
| 17 | One chain, one source of truth | ENGINE | Derived figures, one derivation each |
| 18 | An index is a precomputed answer | PARTIAL | Measures, attention list; no general precomputing |
| 19 | Silence is success | PARTIAL | "What needs attention" exists; nothing pushes, so nothing is ever silent on its own |
| 20 | One Office, many doors | PARTIAL | Print, link, MCP, voice and photo capture; **no WhatsApp share-in or share-out** |
| 21 | Generic lifecycle, specific capability | ENGINE | One propose, hold, approve path |
| 22 | Capabilities emerge from captured reality | PARTIAL | Capture exists, but only becomes held proposals; reality is not accumulated as knowledge |
| 23 | A worker owns a primitive | ENGINE | Engine modules per concept, with ownership tests |
| 24 | Share what's known, don't guess what's meant | PARTIAL | Interpreter asks when unsure; ambiguity handling not broad |
| 25 | The interface disappears; conversation is primary | PARTIAL | Engine app has rooms plus an assistant; conversation is the thinnest layer |
| 26 | Permission-aware answers | ENGINE | A hidden record answers exactly like a missing one |
| 27 | A network, not modules | **PARTIAL** | Capabilities are modules; "how's Sipho doing?" style cross-record questions are not supported |
| 28 | Truth, then relationship, then cognition | PARTIAL | **Truth layer is built. Relationship and cognition layers are not** |

## B. Designed ideas that never made the map
| Idea | Source | Status |
|---|---|---|
| **Memory:** notes, decisions, ideas, what a customer said, kept and recalled | project vision; `memory.ts` | **PARTIAL (2026-11-30).** Engine M1 built: remember, withdraw, recall by words, about a record ([decisions/memory.md](decisions/memory.md)). App, sentences, voice, photos and timeline not yet |
| **Search and recall:** "what did Mokoena say about the grout?", find a photo | Principles 4, 13 to 15 | **LEGACY** |
| **Pulse / Heartbeat:** observe reality, compare to expectation, explain the deviation | strategy-and-philosophy | **DESIGNED, PARKED** until volume exists. No code anywhere |
| **Chain automation:** a trigger layer that notices a state change and proposes the next action | strategy-and-philosophy (2026-07-25) | **DESIGNED.** Engine has no triggers; hourly cron exists only in legacy |
| **Proactive follow-ups** (late payment, quote follow-up) | FUTURE_CAPABILITIES P03, P04; `followup.ts` | **LEGACY.** Engine only lists |
| **GRN-informed pricing** ("last price paid for vinyl was R180/sqm") | strategy-and-philosophy | PARTIAL: engine holds price history and `prices.find`; nothing offers it while pricing |
| **Atlas** (one register per concept of what must always be true) | ATLAS.md | LEGACY; the engine's twelve invariants and integrity verifier do part of this |
| **Scale by scope, not by product** | strategy-and-philosophy | ENGINE in spirit (one code path, permissions differ) |
| **Identity:** canonical person across customer, supplier, staff | IDENTITY_ARCHITECTURE, RELATIONAL_IDENTITY | **LEGACY.** Engine has parties but no shared person across roles |
| **Characters** (wife, nanny, staff kept apart from money) | strategy-and-philosophy | LEGACY |
| **Job cards** as their own room | JOB_CARDS_ARCHITECTURE | PARTIAL: engine jobs and a Jobs room |
| **Calendar integration** | CALENDAR_INTEGRATION_ARCHITECTURE | LEGACY (hands an event to the phone calendar) |
| **Ask and research:** answer from outside the business's own data | ASK_AND_RESEARCH_ARCHITECTURE | DESIGNED |
| **Conversational BI:** a persistent analytical relationship, trends, what changed | CONVERSATIONAL_BI_ARCHITECTURE | PARTIAL: legacy analysis layer; engine has measures only |
| **Onboarding by conversation** | ONBOARDING_JOURNEY | LEGACY (part) |
| **Self-help:** the Office teaches from its own recorded decisions | SELF_HELP_ARCHITECTURE | DESIGNED |
| **WhatsApp channel** | WHATSAPP_CHANNEL_ARCHITECTURE; W01 to W12 | DESIGNED. Plan changed on 2026-07-11 to Android share sheet; neither is in the engine |
| **Projection layer:** the orb, a reply that tells the app how to present it, rooms on intent | PROJECTION_VISION, VISION, ENVELOPE | PARTIAL: legacy envelope; engine app has an assistant and rooms; no orb-driven projection |
| **Spoken follow-ups and workspace context** ("compare that to August") | CONTEXT.md | LEGACY |
| **Date ranges and filtered voice queries** | overview memory | LEGACY (reports); engine measures have periods |
| **Conversation front door** (talks naturally, hands real work to the engine) | CONVERSATIONAL_LAYER | LEGACY; engine has an interpreter, not a conversational layer |
| **Observed behaviour becomes policy only with owner approval** | ROADMAP stage 5 | DESIGNED |

## C. The future-capabilities register (`FUTURE_CAPABILITIES.md`)
| Group | Items | Status |
|---|---|---|
| M Marketing | M01 to M08 | DESIGNED, nothing in the engine |
| N Office Network | N01 to N12 | DESIGNED. The customer link is the only seed |
| W WhatsApp | W01 to W12 | DESIGNED. W08 (signed document links) is ENGINE |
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
| Lives inside the tools people already use | **Not met in the engine.** Web preview only |
| Voice notes, photos, messages, documents become structured knowledge | PARTIAL: voice and photo become held proposals; nothing is retained as knowledge |
| Knows customers, suppliers, products, jobs, invoices, payments | ENGINE |
| Appointments, reminders | PARTIAL: jobs and scheduling; no reminders |
| Relationships, business events, ideas, decisions | **Not built** |
| Memory, not storage: knowledge gains confidence, context grows | **Not built** |
| Every conclusion has provenance, every action attributable | ENGINE (strongest part) |
| When uncertain it asks; when confident it acts | PARTIAL: it always holds money actions; no earned autonomy |
| One consistent voice, workers behind the scenes | PARTIAL: one interpreter, one door |
| Learns by participating, no forms | **Not built** |
| Gets better silently, no retraining | Not met: the engine has no way of learning from use |

## E. What this shows
1. **The engine is the truth layer of Principle 28, and it is strong.** Provenance, permissions, held actions and recoverability are built and tested.
2. **Relationship and cognition are not built.** That covers memory, search, identity across roles, follow-ups and triggers, Pulse, and cross-record questions. Most of them exist in the legacy system, which is why the earlier work looked richer.
3. **The channel is missing.** Nothing yet lives where the owner is (WhatsApp, voice on the phone).
4. **The map tracked rows, so the vision slipped.** From now on a capability-map change that closes a row should also say which line of this ledger it moves.
5. **Several "LEGACY" items need a decision, not just a build:** carry the legacy design into the engine, redesign it on events, or drop it. That choice is Pierre's per item.
