-- 0013: THE INBOX (docs/decisions/inbox.md, block 3 of docs/BLOCKS.md). ADDITIVE ONLY: two new tables. A message is something that ARRIVED (or was sent) on a channel: a WhatsApp, an email, a text, a call note, a voice note, a photo.
-- It is kept as a FACT with the message.received event that made it, in the words it arrived in; nothing is edited. WHERE it belongs (which customer or job) is a separate, later fact: eng_message_match, one row per decision, the newest row
-- for a message being its current match. The engine matches only on what is certain (the sender's own phone number or email is the customer's); anything less is left for a person, who decides (basis "person").

CREATE TABLE IF NOT EXISTS eng_message (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  channel TEXT NOT NULL CHECK (channel IN ('whatsapp','email','sms','call','voice','photo','app')),
  direction TEXT NOT NULL CHECK (direction IN ('in','out')),
  from_name TEXT,
  from_address TEXT,
  subject TEXT,
  body TEXT NOT NULL CHECK (length(trim(body)) > 0),
  received_at TEXT NOT NULL,
  event_id INTEGER NOT NULL REFERENCES eng_event(id)
);
CREATE INDEX IF NOT EXISTS idx_eng_message_received ON eng_message(received_at);

CREATE TABLE IF NOT EXISTS eng_message_match (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  message_id INTEGER NOT NULL REFERENCES eng_message(id),
  party_id INTEGER REFERENCES eng_party(id),
  job_id INTEGER REFERENCES eng_job(id),
  basis TEXT NOT NULL CHECK (basis IN ('contact','said','person')),
  event_id INTEGER NOT NULL REFERENCES eng_event(id)
);
CREATE INDEX IF NOT EXISTS idx_eng_message_match_message ON eng_message_match(message_id);
CREATE INDEX IF NOT EXISTS idx_eng_message_match_party ON eng_message_match(party_id);
