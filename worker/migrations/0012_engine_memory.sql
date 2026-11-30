-- 0012: MEMORY (docs/decisions/memory.md, M1). ADDITIVE ONLY: two new tables. A memory is something the business said or noticed (a note, a decision, an idea, a measurement, a promise), kept as a FACT with the memory.noted event that made it.
-- Nothing here is ever edited or deleted: a mistake is a later memory.voided event and the state is DERIVED (worker/src/engine/memory.ts). The term table is the search index: one row per word of the note, written in the same transaction as the note.

CREATE TABLE IF NOT EXISTS eng_memory (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  kind TEXT NOT NULL CHECK (kind IN ('note','decision','idea','measurement','promise')),
  subject_kind TEXT CHECK (subject_kind IS NULL OR subject_kind IN ('party','document')),
  subject_id INTEGER,
  sensitive INTEGER NOT NULL DEFAULT 0 CHECK (sensitive IN (0,1)),
  event_id INTEGER NOT NULL REFERENCES eng_event(id),
  CHECK ((subject_kind IS NULL) = (subject_id IS NULL))
);
CREATE INDEX IF NOT EXISTS idx_eng_memory_subject ON eng_memory(subject_kind, subject_id);

CREATE TABLE IF NOT EXISTS eng_memory_term (
  memory_id INTEGER NOT NULL REFERENCES eng_memory(id),
  term TEXT NOT NULL,
  PRIMARY KEY (memory_id, term)
);
CREATE INDEX IF NOT EXISTS idx_eng_memory_term ON eng_memory_term(term);
