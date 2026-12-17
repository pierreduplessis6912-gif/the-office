-- 0019: REMINDERS (docs/decisions/reminders.md). ADDITIVE ONLY: one new table. A reminder is something a person says they need to do, kept as a FACT with the event that made it (who said it, in what words, which record or page it is about, an optional day). It is recorded straight away, never held: it holds no money and changes no figure.
-- Nothing here is ever edited or deleted: done, dropped, reopened and moved are LATER events and the state is DERIVED (worker/src/engine/reminders.ts). A reminder is about a customer or supplier (party), a document (invoice, quotation...), a job, a named page (a report such as profit and loss), or about nothing.

CREATE TABLE IF NOT EXISTS eng_reminder (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  about_kind TEXT CHECK (about_kind IS NULL OR about_kind IN ('party','document','job','page')),
  about_id INTEGER,
  about_key TEXT,
  event_id INTEGER NOT NULL REFERENCES eng_event(id),
  CHECK ((about_kind IS NULL AND about_id IS NULL AND about_key IS NULL) OR (about_kind = 'page' AND about_id IS NULL AND about_key IS NOT NULL) OR (about_kind IN ('party','document','job') AND about_id IS NOT NULL AND about_key IS NULL))
);
CREATE INDEX IF NOT EXISTS idx_eng_reminder_about ON eng_reminder(about_kind, about_id, about_key);
