-- 0014: LEADS (docs/decisions/leads.md, block 4 of docs/BLOCKS.md). ADDITIVE ONLY: one new table. A lead is someone who has asked about work and is not yet a customer. The table is a FACT, inserted once with the
-- lead.created event that made it, never updated or deleted. What changes (the stage, won, lost) is a later event and is DERIVED (worker/src/engine/leads.ts); nothing here is edited.

CREATE TABLE IF NOT EXISTS eng_lead (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  event_id INTEGER NOT NULL REFERENCES eng_event(id)
);
