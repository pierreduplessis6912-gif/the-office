-- 0015: SERVICE CASES (docs/decisions/service-cases.md, block 4 of docs/BLOCKS.md). ADDITIVE ONLY: one new table. A case is something a customer reported after (or apart from) a job: a lifting tile, a door that sticks.
-- The table is a FACT, inserted once with the case.opened event that made it, never updated or deleted. Who it is assigned to and whether it is resolved are later events and are DERIVED (worker/src/engine/cases.ts).

CREATE TABLE IF NOT EXISTS eng_case (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  party_id INTEGER NOT NULL REFERENCES eng_party(id),
  event_id INTEGER NOT NULL REFERENCES eng_event(id)
);
CREATE INDEX IF NOT EXISTS idx_eng_case_party ON eng_case(party_id);
