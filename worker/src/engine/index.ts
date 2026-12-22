// The engine's public surface (branch engine-phase1). The engine records the facts of a business (parties, documents, money, allocations, corrections), derives what is true from them, and verifies them.
// It does not know what any business sells, and it does not know a single document KIND by name: what a kind means is a rule of the capability that issues it (and the business's configuration).
import * as money from "./money";
import * as facts from "./facts";
import * as ledger from "./ledger";

export { money, facts, ledger };
export { EngineError } from "./errors";
export type { EngineErrorCode } from "./errors";
export { FACT_TABLES, MUTABLE_TABLES } from "./tables";
export { verifyIntegrity, EVENT_MODEL } from "./integrity";
export type { IntegrityProblem, IntegrityWarning } from "./integrity";
export { readConfig } from "./config";
export type { EngineConfig } from "./config";
export type { Ctx } from "./facts";
import * as boundary from "./boundary";
import * as importModule from "./import";
import * as permissions from "./permissions";
import * as drafts from "./drafts";
import * as records from "./records";
import * as operations from "./operations";
import * as capabilities from "./capabilities";
import * as parties from "./parties";
import * as quotations from "./quotations";
import * as credits from "./credits";
import * as business from "./business";
import * as brand from "./brand";
import * as shares from "./shares";
import * as memory from "./memory";
import * as reminders from "./reminders";
import * as reminderActs from "./reminder-acts";
import * as glossaryDoor from "./glossary";
import * as inbox from "./inbox";
import * as whatsapp from "./whatsapp";
import * as email from "./email";
import * as config from "./config";
import * as expenses from "./expenses";
import * as purchasing from "./purchasing";
import * as bills from "./bills";
import * as stock from "./stock";
import * as heldCards from "./held-card";
import * as journal from "./journal";
import * as ledgerReports from "./ledger-reports";
import * as bank from "./bank";
import * as periods from "./periods";
import * as bankAccountsModule from "./bank-accounts";
import * as jobsModule from "./jobs";
export { heldCards, glossaryDoor, boundary, permissions, drafts, records, operations, capabilities, parties, quotations, credits, business, brand, shares, memory, reminders, reminderActs, inbox, whatsapp, email, config, expenses, purchasing, bills, stock, journal, ledgerReports, bank, periods, bankAccountsModule as bankAccounts, jobsModule as jobs, importModule };
export { SPEECH } from "./speech";   // the declared conversation entries (and their examples, tryit.ts) are part of the engine, not only of the routes that happen to load them
