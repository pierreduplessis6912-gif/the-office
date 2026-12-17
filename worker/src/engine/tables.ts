// Which engine tables hold FACTS and which hold working state. A fact is recorded once and never edited, so the engine's only write path (facts.ts) inserts into these and nothing in this folder
// updates, deletes or replaces one (tools/engine-ledger.test.js scans the source for it). The migration cannot enforce that itself (its runner takes no multi-statement hooks), so the declaration
// lives here, is tested, and is what the integrity verifier checks against.
export const FACT_TABLES = [
  "eng_event", "eng_party", "eng_party_role", "eng_document", "eng_document_line", "eng_document_number",
  "eng_money_movement", "eng_allocation", "eng_reversal", "eng_interpretation",
  "eng_item", "eng_location", "eng_stock_move",   // 0005_engine_stock.sql (stock: items, locations and the movement ledger)
  "eng_reminder",   // 0019_engine_reminders.sql (what a person said they need to do; done, dropped, reopened and moved are later events)
  "eng_memory", "eng_memory_term",   // 0012_engine_memory.sql (what the business remembered, and its search words)
  "eng_message", "eng_message_match",   // 0013_engine_inbox.sql (what arrived on any channel, and where it belongs)
  "eng_timeoff",   // 0017_engine_timeoff.sql (days an installer is not available; cancelling is a later event)
  "eng_asset",   // 0016_engine_assets.sql (something the business owns and keeps going; services and retirement are later events)
  "eng_case",   // 0015_engine_cases.sql (a customer's report that needs attention; assigned and resolved are later events)
  "eng_lead",   // 0014_engine_leads.sql (someone who asked about work and is not yet a customer; stage, won and lost are later events)
  "eng_job_link",   // 0011_engine_job_links.sql (a quotation, invoice or expense tied to a job)
  "eng_job",   // 0010_engine_jobs.sql (jobs: who the work is for; everything that changes is a later event)
  "eng_bank_statement", "eng_bank_line", "eng_bank_match", "eng_bank_account",   // 0007_engine_bank.sql (bank statements as the bank says them; they never change the books by themselves)
  "eng_account", "eng_account_role", "eng_journal_entry", "eng_journal_line",   // 0006_engine_ledger.sql (the general ledger: accounts, role mapping, entries and their lines)
] as const;

// Working state: configuration, drafts (a draft is not a business fact: issuing it creates one) and observations (a worklist).
export const MUTABLE_TABLES = ["eng_config", "eng_draft", "eng_observation"] as const;
