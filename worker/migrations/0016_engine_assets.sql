-- 0016: ASSETS (docs/decisions/assets.md, block 4 of docs/BLOCKS.md). ADDITIVE ONLY: one new table. An asset is something the business owns and keeps going: a van, a saw, a laser measure. The table is a FACT, inserted once
-- with the asset.registered event that made it, never updated or deleted. Services done and retirement are later events; when the next service is due is DERIVED (worker/src/engine/assets.ts).

CREATE TABLE IF NOT EXISTS eng_asset (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  event_id INTEGER NOT NULL REFERENCES eng_event(id)
);
