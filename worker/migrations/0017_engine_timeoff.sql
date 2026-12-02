-- 0017: TIME OFF (docs/decisions/field-capacity.md, block 4 of docs/BLOCKS.md). ADDITIVE ONLY: one new table. A time-off period is days an installer is not available (leave, sick, a funeral). The table is a FACT, inserted once with
-- the timeoff.recorded event that made it, never updated or deleted. Cancelling it is a later event; who is free on a day is DERIVED (worker/src/engine/capacity.ts).

CREATE TABLE IF NOT EXISTS eng_timeoff (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  party_id INTEGER NOT NULL REFERENCES eng_party(id),
  event_id INTEGER NOT NULL REFERENCES eng_event(id)
);
CREATE INDEX IF NOT EXISTS idx_eng_timeoff_party ON eng_timeoff(party_id);
