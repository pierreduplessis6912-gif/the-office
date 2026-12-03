-- 0018: WHERE A MESSAGE CAME FROM (docs/decisions/whatsapp-adapter.md, block 3 of docs/BLOCKS.md). ADDITIVE ONLY: one new column and one index on eng_message. A channel that delivers on its own (WhatsApp) sends the same message again
-- when it is not answered quickly; the channel's own message number is kept so a repeat is recognised and kept ONCE. Null for everything entered by a person. No existing row changes.
ALTER TABLE eng_message ADD COLUMN external_id TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS idx_eng_message_external ON eng_message(channel, external_id) WHERE external_id IS NOT NULL;
