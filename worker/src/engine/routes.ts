// The engine's own HTTP routes (/engine/*), a thin skin over the operation boundary: the route parses the request and calls the SAME function a test or an outside assistant would, then maps the answer to a status.
// Authentication and the role gate have already run (auth.ts), the mode gate has already refused a legacy business (boundary.ts), and the member's permissions are the engine's, not the route's.
import { actShow, checkShowAct } from "./sign-off";
import { actOnReminder, remindFor } from "./reminder-acts";
import { businessToday } from "./capabilities";
import { periodOf } from "./story";
import type { Env } from "../types";
import { invokeRead, proposeCapabilityAs, viewerOf, type Member } from "./operations";
import type { Told } from "./explain";
import { interpretSentence, isModelName, validScope } from "./interpret";
import { ask } from "./ask";
import { converse, cleanHistory, type ConverseOutcome } from "./converse";
import { periodRange } from "./periods";
import { createDraft, readDraft, saveDraft } from "./drafts";
import { setPhoto, addScenario, dropScenario, setScenarioMargin, addMemory, voidMemory, addMessage, matchMessage } from "./facts";
import { checkMarginInput, checkScenarioInput } from "./quote-scenarios";
import { sayNotAlike } from "./sort-capability";
import { sayKnown } from "./findings-known";
import { checkPhotoAct } from "./quote-photos";
import { checkLaterPhoto } from "./delivery-photos";
import { checkJobPhoto, type JobPhotoAct } from "./job-photos";
import { checkLocal, checkSnagLocal, type LocalInput } from "./local-choice";
import { standing } from "./won";
import { addDeliveryPhoto, setJobPhoto, setLocal, setSnagLocal } from "./facts";
import { checkDraftInput } from "./quote-draft";
import { checkSaidInput, quoteSaid } from "./quote-said";
import { EngineError } from "./errors";
import { saveTerm } from "./glossary";
import { lessonFrom } from "./lessons";
import { pickingFrom } from "./which-one";
import { permissionsFor } from "./permissions";

/** The conversation's outcome as the app is given it (the same for /engine/converse and /engine/ask). */
function talkAnswer(r: ConverseOutcome, rehearsal: boolean, more: Record<string, unknown> = {}): Response {
  if (r.kind === "conversed") return Response.json({ status: "conversed", reply: r.text === null ? null : { text: r.text, via: r.via }, reads: r.reads, held: r.held, steps: r.steps, ...more, ...(r.asked ? { asked: true } : {}), ...(r.learnt ? { learnt: r.learnt } : {}), ...(r.kept ? { kept: r.kept } : {}), ...(rehearsal ? { debug: { via: r.via } } : {}) });
  if (r.kind === "not_understood") return Response.json({ error: "not_understood", message: r.message }, { status: 422 });
  return Response.json({ error: "model_unavailable", message: r.message, ...(rehearsal && r.why ? { debug: { modelError: r.why } } : {}) }, { status: 503 });
}

export function statusFor(code: string): number {
  if (code === "not_permitted") return 403;
  if (code === "not_found" || code === "unknown_capability") return 404;
  if (code === "invalid_payload" || code === "invalid_input" || code === "invalid_amount" || code === "amount_out_of_range") return 422;
  return 409;
}
const answer = (o: { status: string; result?: unknown; candidates?: unknown; code?: string; message?: string }): Response => {
  if (o.status === "ok") return Response.json({ status: "ok", result: o.result });
  if (o.status === "ambiguous") return Response.json({ status: "ambiguous", candidates: o.candidates });
  return Response.json({ error: o.code, message: o.message }, { status: statusFor(o.code ?? "") });
};

export async function handleEngineRoute(request: Request, env: Env, url: URL, member: Member): Promise<Response> {
  try {
    return await route(request, env, url, member);
  } catch (e) {
    // Found 2026-11-09: every member engine read on the real staging-two object answered the front door's generic 500, which says nothing about what failed (by design). On a REHEARSAL deployment (ENGINE_REHEARSAL=1: staging has it, production does not)
    // an unexpected exception inside an engine route says what it was (its name and message, never a stack, and never anything about another business), so a staging run can show why. Anywhere else it reaches the front door's generic answer, as before.
    if (env.ENGINE_REHEARSAL !== "1") throw e;
    const failure = e instanceof Error ? e : new Error(String(e));
    return Response.json({ error: "engine_route_failed", message: "An engine route failed on this rehearsal deployment.", detail: `${failure.name}: ${failure.message}`.slice(0, 300) }, { status: 500 });
  }
}

async function route(request: Request, env: Env, url: URL, member: Member): Promise<Response> {
  const path = url.pathname;
  if (request.method === "GET" && path === "/engine/receivables") {
    const party = url.searchParams.get("party") ?? "";
    return answer(await invokeRead(env, member, "receivables.query", /^\d+$/.test(party) ? { partyId: Number(party) } : party ? { partyName: party } : {}));
  }
  if (request.method === "GET" && path === "/engine/parties") {
    const name = url.searchParams.get("name"), role = url.searchParams.get("role"), id = url.searchParams.get("id");
    return answer(await invokeRead(env, member, "parties.find", { ...(id !== null ? { id: /^\d+$/.test(id) ? Number(id) : id } : {}), ...(name !== null ? { name } : {}), ...(role !== null ? { role } : {}), limit: 5000 }));   // the app's own lists are whole: its boxes look through what they were given
  }
  if (request.method === "GET" && path === "/engine/quotations") {
    const pid = url.searchParams.get("partyId"), st = url.searchParams.get("status");
    return answer(await invokeRead(env, member, "quotations.find", { limit: 1000, ...(pid !== null ? { partyId: /^\d+$/.test(pid) ? Number(pid) : pid } : {}), ...(st !== null ? { status: st } : {}) }));
  }
  if (request.method === "GET" && path === "/engine/attention") return answer(await invokeRead(env, member, "attention.find", { limit: 1000, ...(url.searchParams.get("asOf") ? { asOf: url.searchParams.get("asOf") } : {}) }));
  if (request.method === "GET" && path === "/engine/review") return answer(await invokeRead(env, member, "review.run", url.searchParams.get("asOf") ? { asOf: url.searchParams.get("asOf") } : {}));
  if (request.method === "GET" && path === "/engine/overview") {
    const sp = url.searchParams, p: Record<string, unknown> = {};
    if (sp.get("party")) p.partyId = Number(sp.get("party"));
    if (sp.get("name")) p.partyName = sp.get("name");
    if (sp.get("asOf")) p.asOf = sp.get("asOf");
    return answer(await invokeRead(env, member, "party.overview", p));
  }
  if (request.method === "GET" && path === "/engine/capacity") {
    const sp = url.searchParams, p: Record<string, unknown> = {};
    for (const k of ["from", "to", "asOf"]) if (sp.get(k)) p[k] = sp.get(k);
    if (sp.get("assignee")) p.assigneeId = Number(sp.get("assignee"));
    return answer(await invokeRead(env, member, "capacity.find", p));
  }
  if (request.method === "GET" && path === "/engine/assets") {
    const sp = url.searchParams, p: Record<string, unknown> = {};
    for (const k of ["status", "dueBy", "q", "asOf"]) if (sp.get(k)) p[k] = sp.get(k);
    if (sp.get("limit")) p.limit = Number(sp.get("limit"));
    return answer(await invokeRead(env, member, "assets.find", p));
  }
  if (request.method === "GET" && path === "/engine/cases") {
    const sp = url.searchParams, p: Record<string, unknown> = {};
    for (const k of ["status", "q", "asOf"]) if (sp.get(k)) p[k] = sp.get(k);
    for (const [k, name] of [["party", "partyId"], ["assignee", "assigneeId"], ["limit", "limit"]] as const) if (sp.get(k)) p[name] = Number(sp.get(k));
    return answer(await invokeRead(env, member, "cases.find", p));
  }
  if (request.method === "GET" && path === "/engine/history") {
    const sp = url.searchParams;
    return answer(await invokeRead(env, member, "record.history", { kind: sp.get("kind") ?? undefined, id: sp.get("id") === null ? undefined : Number(sp.get("id")) }));
  }
  if (request.method === "GET" && path === "/engine/leads") {
    const sp = url.searchParams, p: Record<string, unknown> = {};
    for (const k of ["status", "stage", "q"]) if (sp.get(k)) p[k] = sp.get(k);
    if (sp.get("limit")) p.limit = Number(sp.get("limit"));
    return answer(await invokeRead(env, member, "leads.find", p));
  }
  if (request.method === "GET" && path === "/engine/jobs") {
    const num = (k: string): number | string | undefined => { const v = url.searchParams.get(k); return v === null ? undefined : /^\d+$/.test(v) ? Number(v) : v; };
    const txt = (k: string): string | undefined => url.searchParams.get(k) ?? undefined;
    return answer(await invokeRead(env, member, "jobs.find", Object.fromEntries(Object.entries({ id: num("id"), partyId: num("partyId"), assigneeId: num("assigneeId"), status: txt("status"), from: txt("from"), to: txt("to"), asOf: txt("asOf"), text: txt("text") }).filter(([, v]) => v !== undefined))));
  }
  if (request.method === "GET" && path === "/engine/invoices") {
    const pid = url.searchParams.get("partyId"), st = url.searchParams.get("status");
    return answer(await invokeRead(env, member, "invoices.find", { limit: 1000, ...(pid !== null ? { partyId: /^\d+$/.test(pid) ? Number(pid) : pid } : {}), ...(st !== null ? { status: st } : {}) }));
  }
  // What the business remembers (memory.ts). Reading is a read capability; remembering and withdrawing are the member's own acts, direct and attributed, never held.
  // The inbox (inbox.ts): what arrived on any channel. Reading is a read capability; recording a message and saying where it belongs are the member's own acts, direct and attributed, never held.
  if (request.method === "GET" && path === "/engine/inbox") {
    const sp = url.searchParams, p: Record<string, unknown> = {};
    if (sp.get("id")) p.id = Number(sp.get("id"));
    if (sp.get("party")) p.partyId = Number(sp.get("party"));
    if (sp.get("job")) p.jobId = Number(sp.get("job"));
    for (const k of ["status", "channel", "q"]) if (sp.get(k)) p[k] = sp.get(k);
    if (sp.get("limit")) p.limit = Number(sp.get("limit"));
    return answer(await invokeRead(env, member, "inbox.find", p));
  }
  if (request.method === "POST" && (path === "/engine/inbox" || path === "/engine/inbox/match")) {
    const ctx = { actorEmail: member.email, contract: "inbox.http", contractVersion: 1 };
    let body: Record<string, unknown> = {};
    try { const b = await request.json(); if (b && typeof b === "object" && !Array.isArray(b)) body = b as Record<string, unknown>; } catch { /* an empty body is refused below */ }
    try {
      if (path === "/engine/inbox/match") return Response.json({ status: "ok", result: await matchMessage(env, { messageId: Number(body.messageId), partyId: Number(body.partyId), jobId: body.jobId === undefined || body.jobId === null ? null : Number(body.jobId) }, ctx) });
      return Response.json({ status: "ok", result: await addMessage(env, { channel: body.channel, direction: body.direction, fromName: body.fromName, fromAddress: body.fromAddress, subject: body.subject, body: body.body, receivedAt: body.receivedAt }, ctx) });
    } catch (e) {
      if (e instanceof EngineError) return Response.json({ error: e.code, message: e.message }, { status: statusFor(e.code) });
      throw e;
    }
  }
  if (request.method === "GET" && path === "/engine/memory") {
    const about = url.searchParams.get("about"); const q = url.searchParams.get("q");
    const [ak, ai] = (about ?? "").split(":");
    if (q) return answer(await invokeRead(env, member, "memory.recall", { question: q, ...(about ? { aboutKind: ak, aboutId: Number(ai) } : {}) }));
    return answer(await invokeRead(env, member, "memory.about", { aboutKind: ak, aboutId: Number(ai) }));
  }
  if (request.method === "POST" && (path === "/engine/memory" || path === "/engine/memory/void")) {
    const ctx = { actorEmail: member.email, contract: "memory.http", contractVersion: 1 };
    let body: Record<string, unknown> = {};
    try { const b = await request.json(); if (b && typeof b === "object" && !Array.isArray(b)) body = b as Record<string, unknown>; } catch { /* an empty body is refused below */ }
    try {
      if (path === "/engine/memory/void") return Response.json({ status: "ok", result: await voidMemory(env, { memoryId: Number(body.memoryId), reason: typeof body.reason === "string" ? body.reason : null }, ctx) });
      const subject = body.aboutKind !== undefined ? { kind: body.aboutKind as "party" | "document", id: Number(body.aboutId) } : null;
      return Response.json({ status: "ok", result: await addMemory(env, { text: String(body.text ?? ""), kind: body.kind as undefined, subject, channel: typeof body.channel === "string" ? body.channel : null, replaces: body.replaces === undefined ? null : Number(body.replaces) }, ctx) });
    } catch (e) {
      if (e instanceof EngineError) return Response.json({ error: e.code, message: e.message }, { status: statusFor(e.code) });
      throw e;
    }
  }
  // Reminders (reminders.ts, reminder-acts.ts): what a person said they need to do. Reading is a read capability; adding, ticking, dropping, reopening and moving are the member's own acts, direct and attributed, never held (no money, no figure).
  // The calendar (calendar.ts): look only. What falls on each day between two dates, for what this member may see.
  if (request.method === "GET" && path === "/engine/calendar") {
    const sp = url.searchParams, p: Record<string, unknown> = {};
    for (const k of ["from", "to", "asOf"]) if (sp.get(k)) p[k] = sp.get(k);
    return answer(await invokeRead(env, member, "calendar.find", p));
  }
  if (request.method === "GET" && path === "/engine/find") {   // any record, by its words, number or amount, or one kind after the other (finder.ts)
    const g = (k: string) => url.searchParams.get(k), whole = (v: string | null) => (v !== null && /^\d{1,9}$/.test(v) ? Number(v) : v);
    return answer(await invokeRead(env, member, "records.find", { ...(g("text") !== null ? { text: g("text") } : {}), ...(g("kind") !== null ? { kind: g("kind") } : {}), ...(g("party") !== null ? { party: whole(g("party")) } : {}), ...(g("role") !== null ? { role: g("role") } : {}), ...(g("open") !== null ? { open: g("open") === "1" } : {}), ...(g("offset") !== null ? { offset: whole(g("offset")) } : {}), ...(g("limit") !== null ? { limit: whole(g("limit")) } : {}) }));
  }
  if (request.method === "GET" && path === "/engine/papers") return answer(await invokeRead(env, member, "papers.find", {}));   // the papers photographed (papers.ts)
  if (request.method === "GET" && path === "/engine/reminders") {
    const sp = url.searchParams, p: Record<string, unknown> = {};
    if (sp.get("status")) p.status = sp.get("status");
    if (sp.get("asOf")) p.asOf = sp.get("asOf");   // the app's own date, so the list is by the person's day
    const about = sp.get("about");
    if (about) { const i = about.indexOf(":"), k = about.slice(0, i), rest = about.slice(i + 1); p.aboutKind = k; if (k === "page") p.aboutKey = rest; else p.aboutId = Number(rest); }
    return answer(await invokeRead(env, member, "reminders.find", p));
  }
  if (request.method === "POST" && ["/engine/reminders", "/engine/reminders/done", "/engine/reminders/drop", "/engine/reminders/reopen", "/engine/reminders/move"].includes(path)) {
    let body: Record<string, unknown> = {};
    try { const b = await request.json(); if (b && typeof b === "object" && !Array.isArray(b)) body = b as Record<string, unknown>; } catch { /* an empty body is refused below */ }
    try {
      if (path === "/engine/reminders") {
        const items = Array.isArray(body.items) ? body.items as never[] : [{ text: body.text, dueOn: body.dueOn, dueTime: body.dueTime, about: body.about } as never];
        return Response.json({ status: "ok", result: await remindFor(env, member, { items, said: typeof body.said === "string" ? body.said : null, channel: typeof body.channel === "string" ? body.channel : "app" }, "reminders.http") });
      }
      const action = path.endsWith("/done") ? "done" : path.endsWith("/drop") ? "dropped" : path.endsWith("/reopen") ? "reopened" : "moved";
      return Response.json({ status: "ok", result: await actOnReminder(env, member, { reminderId: body.reminderId, action, dueOn: body.dueOn, dueTime: body.dueTime, reason: body.reason }, "reminders.http") });
    } catch (e) {
      if (e instanceof EngineError) return Response.json({ error: e.code, message: e.message }, { status: statusFor(e.code) });
      throw e;
    }
  }
  // What an approved card may teach (lessons.ts): one of their own expressions, offered and kept only on a yes, through the glossary's own door below.
  if (request.method === "GET" && path === "/engine/lesson") {
    const id = Number(url.searchParams.get("action")); if (!Number.isInteger(id) || id < 1) return Response.json({ error: "invalid_payload", message: "action must be a number" }, { status: 422 });
    let seen: string | undefined; const lesson = await lessonFrom(env, member, id, businessToday(), (raw) => { seen = raw.slice(0, 300); });
    return Response.json({ status: "ok", lesson, ...(seen !== undefined ? { seen } : {}) });   // what the model proposed, for the member who may approve this card anyway: so a lesson that was missed can be understood
  }
  // The business's own words (glossary.ts): any member reads the list (the conversation uses it for everyone); writing a word is the member's own act, direct and attributed, like any memory. Removing one uses POST /engine/memory/void.
  if (request.method === "GET" && path === "/engine/glossary") return answer(await invokeRead(env, member, "memory.glossary", {}));
  if (request.method === "POST" && path === "/engine/glossary") {
    let body: Record<string, unknown> = {};
    try { const b = await request.json(); if (b && typeof b === "object" && !Array.isArray(b)) body = b as Record<string, unknown>; } catch { /* an empty body is refused below */ }
    try { return Response.json({ status: "ok", result: await saveTerm(env, { term: body.term, meaning: body.meaning }, { actorEmail: member.email, contract: "glossary.http", contractVersion: 1 }) }); }
    catch (e) {
      if (e instanceof EngineError) return Response.json({ error: e.code, message: e.message }, { status: statusFor(e.code) });
      throw e;
    }
  }
  if (request.method === "GET" && path === "/engine/shares") { const d = url.searchParams.get("document"); return answer(await invokeRead(env, member, "document.shares", d === null ? {} : { documentId: Number(d) })); }
  if (request.method === "GET" && path === "/engine/brand") return answer(await invokeRead(env, member, "business.brand", {}));
  if (request.method === "GET" && path === "/engine/business") return answer(await invokeRead(env, member, "business.get", {}));
  if (request.method === "GET" && path === "/engine/credits") {
    const pid = url.searchParams.get("partyId");
    return answer(await invokeRead(env, member, "credits.find", pid !== null ? { partyId: /^\d+$/.test(pid) ? Number(pid) : pid } : {}));
  }
  if (request.method === "GET" && path === "/engine/vat") {
    const from = url.searchParams.get("from"), to = url.searchParams.get("to");
    return answer(await invokeRead(env, member, "vat.summary", { ...(from !== null ? { from } : {}), ...(to !== null ? { to } : {}) }));
  }
  if (request.method === "GET" && path === "/engine/expenses") {
    const q = (k: string) => url.searchParams.get(k);
    const sid = q("supplierId");
    return answer(await invokeRead(env, member, "expenses.find", { ...(q("from") !== null ? { from: q("from") } : {}), ...(q("to") !== null ? { to: q("to") } : {}), ...(q("category") !== null ? { category: q("category") } : {}), ...(sid !== null ? { supplierId: /^\d+$/.test(sid) ? Number(sid) : sid } : {}), ...(q("status") !== null ? { status: q("status") } : {}) }));
  }
  if (request.method === "GET" && path === "/engine/purchase-orders") {
    const q = (k: string) => url.searchParams.get(k);
    const sid = q("supplierId");
    return answer(await invokeRead(env, member, "purchase_orders.find", { ...(sid !== null ? { supplierId: /^\d+$/.test(sid) ? Number(sid) : sid } : {}), ...(q("status") !== null ? { status: q("status") } : {}) }));
  }
  if (request.method === "GET" && path === "/engine/supplier-invoices") {
    const q = (k: string) => url.searchParams.get(k);
    const sid = q("supplierId");
    return answer(await invokeRead(env, member, "supplier_invoices.find", { ...(sid !== null ? { supplierId: /^\d+$/.test(sid) ? Number(sid) : sid } : {}), ...(q("status") !== null ? { status: q("status") } : {}) }));
  }
  if (request.method === "GET" && path === "/engine/items") {
    const q = (k: string) => url.searchParams.get(k);
    const flag = (k: string) => (q(k) === "true" ? true : q(k) === "false" ? false : q(k) === null ? undefined : q(k));
    return answer(await invokeRead(env, member, "items.find", { ...(q("name") !== null ? { name: q("name") } : {}), ...(q("sku") !== null ? { sku: q("sku") } : {}), ...(flag("active") !== undefined ? { active: flag("active") } : {}), ...(flag("belowReorder") !== undefined ? { belowReorder: flag("belowReorder") } : {}) }));
  }
  if (request.method === "GET" && path === "/engine/stock") {
    const q = (k: string) => url.searchParams.get(k);
    const num = (k: string) => { const v = q(k); return v === null ? undefined : /^\d+$/.test(v) ? Number(v) : v; };
    return answer(await invokeRead(env, member, "stock.on_hand", { ...(num("itemId") !== undefined ? { itemId: num("itemId") } : {}), ...(num("locationId") !== undefined ? { locationId: num("locationId") } : {}) }));
  }
  if (request.method === "GET" && path === "/engine/stock/reservations") {
    const q = (k: string) => url.searchParams.get(k);
    const iid = q("itemId");
    return answer(await invokeRead(env, member, "stock.reservations", { ...(iid !== null ? { itemId: /^\d+$/.test(iid) ? Number(iid) : iid } : {}), ...(q("status") !== null ? { status: q("status") } : {}) }));
  }
  if (request.method === "GET" && path === "/engine/stock/writedowns") {
    const q = (k: string) => url.searchParams.get(k);
    const iid = q("itemId");
    return answer(await invokeRead(env, member, "stock.writedowns", { ...(iid !== null ? { itemId: /^\d+$/.test(iid) ? Number(iid) : iid } : {}), ...(q("from") !== null ? { from: q("from") } : {}), ...(q("to") !== null ? { to: q("to") } : {}) }));
  }
  if (request.method === "GET" && path === "/engine/stock/valuation") {
    const q = (k: string) => url.searchParams.get(k);
    const iid = q("itemId");
    return answer(await invokeRead(env, member, "stock.valuation", { ...(q("asOf") !== null ? { asOf: q("asOf") } : {}), ...(iid !== null ? { itemId: /^\d+$/.test(iid) ? Number(iid) : iid } : {}) }));
  }
  // The books (G4, read-only): each path is one read capability, its query parameters passed through as given (the capability checks them).
  const LEDGER_READS: Record<string, { id: string; params: string[] }> = {
    "/engine/ledger/trial-balance": { id: "ledger.trial_balance", params: ["asOf"] }, "/engine/ledger/account": { id: "ledger.account", params: ["code", "from", "to"] },
    "/engine/ledger/profit-and-loss": { id: "ledger.profit_and_loss", params: ["from", "to"] }, "/engine/ledger/balance-sheet": { id: "ledger.balance_sheet", params: ["asOf"] },
    "/engine/ledger/suspense": { id: "ledger.suspense", params: [] }, "/engine/ledger/reconciliation": { id: "ledger.reconciliation", params: [] }, "/engine/ledger/bank-suggestions": { id: "ledger.bank_suggestions", params: ["bankAccountId"] }, "/engine/ledger/years": { id: "ledger.years", params: ["asOf"] },
    "/engine/ledger/bank-accounts": { id: "ledger.bank_accounts", params: [] },
    "/engine/ledger/bank-reconciliation": { id: "ledger.bank_reconciliation", params: ["asOf", "bankAccountId"] }, "/engine/ledger/cash-flow": { id: "ledger.cash_flow", params: ["from", "to"] }, "/engine/ledger/cash-flow-indirect": { id: "ledger.cash_flow_indirect", params: ["from", "to"] },
  };
  if (request.method === "GET" && LEDGER_READS[path]) {
    const spec = LEDGER_READS[path];
    const params: Record<string, unknown> = Object.fromEntries(spec.params.filter((k) => url.searchParams.get(k) !== null).map((k) => [k, url.searchParams.get(k)]));
    if (typeof params.bankAccountId === "string" && /^\d+$/.test(params.bankAccountId)) params.bankAccountId = Number(params.bankAccountId);
    const today = businessToday();
    // The app never works out a date: it may ask for "this_month" or "last_month" (profit and loss) or leave the balance sheet's date out (today), and the ENGINE says which dates those are.
    const period = url.searchParams.get("period");
    if ((spec.id === "ledger.profit_and_loss" || spec.id === "ledger.cash_flow" || spec.id === "ledger.cash_flow_indirect") && period !== null) { const range = await periodRange(env, period, today); if (!range) return Response.json({ error: "invalid_payload", message: "period must be this_month, last_month, this_financial_year or last_financial_year" }, { status: 422 }); Object.assign(params, range); }
    if ((spec.id === "ledger.balance_sheet" || spec.id === "ledger.years") && params.asOf === undefined) params.asOf = today;
    return answer(await invokeRead(env, member, spec.id, params));
  }
  if (request.method === "GET" && (path === "/engine/reports/aged-receivables" || path === "/engine/reports/aged-payables" || path === "/engine/reports/job-profit")) {
    const id = path === "/engine/reports/aged-receivables" ? "reports.aged_receivables" : path === "/engine/reports/aged-payables" ? "reports.aged_payables" : "reports.job_profit";
    return answer(await invokeRead(env, member, id, url.searchParams.get("asOf") ? { asOf: url.searchParams.get("asOf") } : {}));
  }
  if (request.method === "GET" && (path === "/engine/reports/margin" || path === "/engine/reports/margin-history" || path === "/engine/reports/margin-suggestions")) {
    // The margin on a sale: the invoice (documentId) or the job (jobId), as the number it is; the engine checks the rest.
    const sp = url.searchParams, p: Record<string, unknown> = {};
    for (const k of ["documentId", "jobId"]) if (sp.get(k) !== null) p[k] = /^\d+$/.test(sp.get(k) as string) ? Number(sp.get(k)) : sp.get(k);
    if (sp.get("asOf")) p.asOf = sp.get("asOf");
    return answer(await invokeRead(env, member, path.endsWith("-history") ? "reports.margin_history" : path.endsWith("-suggestions") ? "reports.margin_suggestions" : "reports.margin", p));
  }
  const imp = path.match(/^\/engine\/import\/(parties|items)\/preview$/);
  if (request.method === "POST" && imp) {
    const b = (await request.json().catch(() => null)) as { role?: unknown; csv?: unknown } | null;
    if (!b || typeof b !== "object") return Response.json({ error: "invalid_payload", message: "the request must be a JSON object" }, { status: 422 });
    return answer(await invokeRead(env, member, imp[1] === "parties" ? "parties.import_preview" : "items.import_preview", imp[1] === "parties" ? { role: b.role, csv: b.csv } : { csv: b.csv }));
  }
  if (request.method === "GET" && path === "/engine/try-it") return answer(await invokeRead(env, member, "help.try_it", {}));
  if (request.method === "GET" && path === "/engine/setup") return answer(await invokeRead(env, member, "setup.status", {}));
  if (request.method === "GET" && path === "/engine/reports/morning-note") return answer(await invokeRead(env, member, "reports.morning_note", url.searchParams.get("asOf") ? { asOf: url.searchParams.get("asOf") } : {}));
  if (request.method === "GET" && path === "/engine/reports/price-change") {
    const sp = url.searchParams, p: Record<string, unknown> = {};
    if (sp.get("itemId") !== null) p.itemId = /^\d+$/.test(sp.get("itemId") as string) ? Number(sp.get("itemId")) : sp.get("itemId");
    if (sp.get("since")) p.since = sp.get("since");
    return answer(await invokeRead(env, member, "reports.price_change", p));
  }
  if (request.method === "GET" && path === "/engine/insight/worth-knowing") return answer(await invokeRead(env, member, "insight.worth_knowing", {}));
  if (request.method === "POST" && path === "/engine/insight/known") {   // "Thanks, I know": the member's own answer, kept so that it is not said again; it changes no figure and needs no approval
    try { return Response.json({ status: "ok", result: await sayKnown(env, member.email, (await viewerOf(env, member)).perms.has("stock.value"), await request.json().catch(() => null)) }); }
    catch (e) { if (e instanceof EngineError) return Response.json({ error: e.code, message: e.message }, { status: statusFor(e.code) }); throw e; }
  }
  const ins = path.match(/^\/engine\/insight\/(ask|suppliers|what-if)$/);
  if (request.method === "GET" && ins) {   // the page asks the same questions as the orb: numbers as numbers, the rest as it was written; the read checks all of it
    const p: Record<string, unknown> = {}; let from: string | null = null; for (const [k, v] of url.searchParams) if (k === "period") from = v; else p[k] = /(?:Id|Minor|Percent)$/.test(k) && /^-?\d+(?:\.\d+)?$/.test(v) ? Number(v) : v;
    if (from !== null) { const r = periodOf(from, businessToday()); if (!r) return Response.json({ error: "invalid_payload", message: "period is not one that is known" }, { status: 422 }); Object.assign(p, r); }
    return answer(await invokeRead(env, member, ins[1] === "what-if" ? "insight.what_if" : `insight.${ins[1]}`, p));
  }
  if (request.method === "GET" && path === "/engine/reports/customer-sales") {
    const sp = url.searchParams, p: Record<string, unknown> = {};
    for (const k of ["from", "to", "asOf"]) if (sp.get(k)) p[k] = sp.get(k);
    if (sp.get("limit")) p.limit = Number(sp.get("limit"));
    return answer(await invokeRead(env, member, "reports.customer_sales", p));
  }
  if (request.method === "GET" && path === "/engine/reports/change") { const f = url.searchParams.get("from"), t = url.searchParams.get("to"); return answer(await invokeRead(env, member, "reports.change", f !== null || t !== null ? { ...(f !== null ? { from: f } : {}), ...(t !== null ? { to: t } : {}) } : {})); }
  if (request.method === "GET" && path === "/engine/reports/monthly") { const n = url.searchParams.get("months"); return answer(await invokeRead(env, member, "reports.monthly", n !== null && /^\d+$/.test(n) ? { months: Number(n) } : {})); }
  if (request.method === "GET" && path === "/engine/measures") return answer(await invokeRead(env, member, "measures.list", {}));
  if (request.method === "GET" && path === "/engine/stock/rollforward") {
    const q = (k: string) => url.searchParams.get(k);
    return answer(await invokeRead(env, member, "stock.rollforward", { ...(q("from") !== null ? { from: q("from") } : {}), ...(q("to") !== null ? { to: q("to") } : {}) }));
  }
  if (request.method === "GET" && path === "/engine/supplier-prices") {
    const num = (k: string) => { const x = url.searchParams.get(k); return x === null ? {} : { [k]: /^\d+$/.test(x) ? Number(x) : x }; };
    return answer(await invokeRead(env, member, "supplier_prices.find", { ...num("supplierId"), ...num("itemId"), ...(url.searchParams.get("asOf") !== null ? { asOf: url.searchParams.get("asOf") } : {}), ...(url.searchParams.get("history") === "true" ? { history: true } : {}) }));
  }
  if (request.method === "GET" && path === "/engine/sorts") {
    const n = (k: string) => { const x = url.searchParams.get(k); return x === null ? {} : { [k]: /^\d+$/.test(x) ? Number(x) : x }; };
    return answer(await invokeRead(env, member, "item_sorts.find", { ...n("supplierId"), ...n("otherId") }));
  }
  if (request.method === "POST" && path === "/engine/sorts/no") {   // "not the same": the member's own answer, kept so that it is not asked again; it changes no figure and needs no approval
    try { return Response.json({ status: "ok", result: await sayNotAlike(env, member.email, await request.json().catch(() => null)) }); }
    catch (e) { if (e instanceof EngineError) return Response.json({ error: e.code, message: e.message }, { status: statusFor(e.code) }); throw e; }
  }
  if (request.method === "GET" && path === "/engine/item-systems") {
    const iid = url.searchParams.get("itemId");
    return answer(await invokeRead(env, member, "item_systems.find", iid !== null ? { itemId: /^\d+$/.test(iid) ? Number(iid) : iid } : {}));
  }
  if (request.method === "POST" && path === "/engine/item-systems/build") {
    const b = await request.json().catch(() => null);
    if (!b || typeof b !== "object") return Response.json({ error: "invalid_payload", message: "the request must be a JSON object" }, { status: 422 });
    return answer(await invokeRead(env, member, "item_systems.build", b));
  }
  if (request.method === "POST" && path === "/engine/quotes/compare") {
    const b = await request.json().catch(() => null);
    if (!b || typeof b !== "object") return Response.json({ error: "invalid_payload", message: "the request must be a JSON object" }, { status: 422 });
    return answer(await invokeRead(env, member, "quotes.compare", b));
  }
  // Scenarios on a finished quote (quote-scenarios.ts): a working copy that changes nothing on the books, so adding and dropping are the member's own acts, recorded at once and attributed, never held.
  if (request.method === "POST" && (path === "/engine/quotes/scenarios" || path === "/engine/quotes/scenarios/drop" || path === "/engine/quotes/scenarios/margin")) {
    const b = await request.json().catch(() => null);
    if (!b || typeof b !== "object" || Array.isArray(b)) return Response.json({ error: "invalid_payload", message: "the request must be a JSON object" }, { status: 422 });
    const ctx = { actorEmail: member.email, contract: "quote.scenarios.http", contractVersion: 1 };
    try {
      if (path.endsWith("/margin")) {
        const m = checkMarginInput(b);
        if (!m.ok) return Response.json({ error: "invalid_input", message: m.reason }, { status: 422 });
        return Response.json({ status: "ok", result: await setScenarioMargin(env, m.value, ctx) });
      }
      if (path.endsWith("/drop")) {
        const id = (b as Record<string, unknown>).scenarioId;
        if (typeof id !== "number" || !Number.isSafeInteger(id) || id < 1) return Response.json({ error: "invalid_input", message: "scenarioId must be a record number" }, { status: 422 });
        return Response.json({ status: "ok", result: await dropScenario(env, id, ctx) });
      }
      const ok = checkScenarioInput(b);
      if (!ok.ok) return Response.json({ error: "invalid_input", message: ok.reason }, { status: 422 });
      return Response.json({ status: "ok", result: await addScenario(env, ok.value, ctx) });
    } catch (e) {
      if (e instanceof EngineError) return Response.json({ error: e.code, message: e.message }, { status: statusFor(e.code) });
      throw e;
    }
  }
  if (request.method === "POST" && (path === "/engine/quotes/draft" || path === "/engine/quotes/products" || path === "/engine/quotes/reopen" || path === "/engine/quotes/next" || path === "/engine/quotes/material" || path === "/engine/stock/order-plan")) {   // the page a quote is made on (quote-draft.ts): it only works things out, nothing is kept
    const b = await request.json().catch(() => null);
    if (!b || typeof b !== "object") return Response.json({ error: "invalid_payload", message: "the request must be a JSON object" }, { status: 422 });
    return answer(await invokeRead(env, member, path.endsWith("/order-plan") ? "stock.order_plan" : path.endsWith("/draft") ? "quotes.draft" : path.endsWith("/reopen") ? "quotes.reopen" : path.endsWith("/next") ? "quotes.next" : path.endsWith("/material") ? "quotes.material" : "quotes.products", b));
  }
  // A photo kept with a delivery after it was recorded (delivery-photos.ts): the member's own act, recorded at once and attributed; it changes no figure.
  if (request.method === "POST" && path === "/engine/deliveries/photo") {
    const v = checkLaterPhoto(await request.json().catch(() => null)); if (!v.ok) return Response.json({ error: "invalid_input", message: v.reason }, { status: 422 });
    if (!permissionsFor(member.caps).has("goods.receive")) return Response.json({ error: "not_permitted", message: "Adding a photo to a delivery needs permission you do not have." }, { status: 403 });
    try { return Response.json({ status: "ok", result: await addDeliveryPhoto(env, v.value, { actorEmail: member.email, contract: "delivery.photo.http", contractVersion: 1 }) }); } catch (e) {
      if (e instanceof EngineError) return Response.json({ error: e.code, message: e.message }, { status: statusFor(e.code) });
      throw e;
    }
  }
  // A photo of a job, and what is to be got locally for a quotation: the member's own acts, recorded at once and attributed; no figure changes (job-photos.ts, local-choice.ts).
  if (request.method === "POST" && (path === "/engine/jobs/photo" || path === "/engine/quotes/local")) {
    const photo = path === "/engine/jobs/photo", b = await request.json().catch(() => null), v = photo ? checkJobPhoto(b) : checkLocal(b); if (!v.ok) return Response.json({ error: "invalid_input", message: v.reason }, { status: 422 });
    const may = permissionsFor(member.caps); if (photo ? !may.has("job.read") : !may.has("purchase.manage") || !may.has("quotation.read")) return Response.json({ error: "not_permitted", message: photo ? "Keeping photos of a job needs permission you do not have." : "Choosing where material comes from needs permission you do not have." }, { status: 403 });
    const ctx = { actorEmail: member.email, contract: photo ? "job.photo.http" : "material.local.http", contractVersion: 1 };
    try { return Response.json({ status: "ok", result: photo ? await setJobPhoto(env, v.value as JobPhotoAct, ctx) : await setLocal(env, { ...(v.value as LocalInput), quotationId: (await standing(env, (v.value as LocalInput).quotationId)).id }, ctx) }); } catch (e) {
      if (e instanceof EngineError) return Response.json({ error: e.code, message: e.message }, { status: statusFor(e.code) });
      throw e;
    }
  }
  if (request.method === "POST" && path === "/engine/jobs/snag-local") {   // the same choice for what a snag needs
    const v = checkSnagLocal(await request.json().catch(() => null)); if (!v.ok) return Response.json({ error: "invalid_input", message: v.reason }, { status: 422 });
    const may = permissionsFor(member.caps); if (!may.has("job.manage")) return Response.json({ error: "not_permitted", message: "Choosing where material comes from needs permission you do not have." }, { status: 403 });
    try { return Response.json({ status: "ok", result: await setSnagLocal(env, v.value, { actorEmail: member.email, contract: "snag.local.http", contractVersion: 1 }) }); } catch (e) { if (e instanceof EngineError) return Response.json({ error: e.code, message: e.message }, { status: statusFor(e.code) }); throw e; }
  }
  // Photos to show with a quote (quote-photos.ts): what a person says about one is their own act, recorded at once and attributed; it changes no figure.
  if (request.method === "GET" && path === "/engine/jobs/signoff") return answer(await invokeRead(env, member, "job.signoff", { jobId: Number(url.searchParams.get("id")) }));
  // Whether finished work may be shown, and that it was (sign-off.ts): the member's own act, recorded at once and attributed; no figure changes.
  if (request.method === "POST" && path === "/engine/jobs/show") {
    const v = checkShowAct(await request.json().catch(() => null)); if (!v.ok) return Response.json({ error: "invalid_input", message: v.reason }, { status: 422 });
    if (!permissionsFor(member.caps).has("job.manage")) return Response.json({ error: "not_permitted", message: "Showing finished work needs permission you do not have." }, { status: 403 });
    try { return Response.json({ status: "ok", result: await actShow(env, v.value, member.email ?? "member") }); } catch (e) { if (e instanceof EngineError) return Response.json({ error: e.code, message: e.message }, { status: statusFor(e.code) }); throw e; }
  }
  if (request.method === "GET" && path === "/engine/jobs/week") return answer(await invokeRead(env, member, "jobs.week", url.searchParams.get("from") ? { from: url.searchParams.get("from") } : {}));
  if (request.method === "GET" && path === "/engine/weather") return answer(await invokeRead(env, member, "weather.find", {}));
  if (request.method === "GET" && path === "/engine/jobs/now") return answer(await invokeRead(env, member, "jobs.now", {}));
  if (request.method === "GET" && path === "/engine/quotes/path") return answer(await invokeRead(env, member, "quotes.path", {}));
  if (request.method === "GET" && path === "/engine/quotes/photos") return answer(await invokeRead(env, member, "quotes.photos", {}));
  if (request.method === "POST" && path === "/engine/quotes/photos") {
    const act = checkPhotoAct(await request.json().catch(() => null));
    if (!act.ok) return Response.json({ error: "invalid_input", message: act.reason }, { status: 422 });
    try { return Response.json({ status: "ok", result: await setPhoto(env, act.value, { actorEmail: member.email, contract: "quote.photos.http", contractVersion: 1 }) }); } catch (e) {
      if (e instanceof EngineError) return Response.json({ error: e.code, message: e.message }, { status: statusFor(e.code) });
      throw e;
    }
  }
  if (request.method === "POST" && path === "/engine/quotes/said") {   // a sentence on the quote page: what it changes there (quote-said.ts); nothing is kept
    const b = checkSaidInput(await request.json().catch(() => null), checkDraftInput);
    if (!b.ok) return Response.json({ error: "invalid_input", message: b.reason }, { status: 422 });
    const may = await invokeRead(env, member, "quotes.draft", { lines: b.value.lines }); if (may.status !== "ok") return answer(may);
    return Response.json({ status: "ok", result: await quoteSaid(env, member, b.value) ?? { changes: [], ask: null } });
  }
  if (request.method === "POST" && path === "/engine/quotes/cost") {
    const b = await request.json().catch(() => null);
    if (!b || typeof b !== "object") return Response.json({ error: "invalid_payload", message: "the request must be a JSON object" }, { status: 422 });
    return answer(await invokeRead(env, member, "quotes.cost", b));
  }
  if (request.method === "GET" && path === "/engine/supplier-prices/compare") {
    const iid = url.searchParams.get("itemId"), asOf = url.searchParams.get("asOf");
    return answer(await invokeRead(env, member, "supplier_prices.compare", { ...(iid !== null ? { itemId: /^\d+$/.test(iid) ? Number(iid) : iid } : {}), ...(asOf !== null ? { asOf } : {}) }));
  }
  if (request.method === "POST" && path === "/engine/supplier-prices/preview") {
    const b = await request.json().catch(() => null);
    if (!b || typeof b !== "object") return Response.json({ error: "invalid_payload", message: "the request must be a JSON object" }, { status: 422 });
    return answer(await invokeRead(env, member, "supplier_prices.preview", b));
  }
  if (request.method === "POST" && path === "/engine/price-lists/check") {   // a supplier's list beside the books, before anything is proposed (price-list.ts)
    const b = await request.json().catch(() => null);
    if (!b || typeof b !== "object") return Response.json({ error: "invalid_payload", message: "the request must be a JSON object" }, { status: 422 });
    return answer(await invokeRead(env, member, "price_list.check", b));
  }
  if (request.method === "GET" && path === "/engine/prices") {
    const q = (k: string) => url.searchParams.get(k);
    const iid = q("itemId");
    return answer(await invokeRead(env, member, "prices.find", { ...(iid !== null ? { itemId: /^\d+$/.test(iid) ? Number(iid) : iid } : {}), ...(q("asOf") !== null ? { asOf: q("asOf") } : {}) }));
  }
  if (request.method === "GET" && path === "/engine/stock/fulfilment") {
    const cid = url.searchParams.get("customerId");
    return answer(await invokeRead(env, member, "stock.fulfilment", cid !== null ? { customerId: /^\d+$/.test(cid) ? Number(cid) : cid } : {}));
  }
  if (request.method === "GET" && path === "/engine/margin") {
    const q = (k: string) => url.searchParams.get(k);
    const num = (k: string) => { const v = q(k); return v === null ? undefined : /^\d+$/.test(v) ? Number(v) : v; };
    return answer(await invokeRead(env, member, "sales.margin", { ...(q("from") !== null ? { from: q("from") } : {}), ...(q("to") !== null ? { to: q("to") } : {}), ...(num("customerId") !== undefined ? { customerId: num("customerId") } : {}), ...(num("invoiceId") !== undefined ? { invoiceId: num("invoiceId") } : {}) }));
  }
  if (request.method === "GET" && path === "/engine/goods-unbilled") {
    const sid = url.searchParams.get("supplierId");
    return answer(await invokeRead(env, member, "goods.unbilled", sid !== null ? { supplierId: /^\d+$/.test(sid) ? Number(sid) : sid } : {}));
  }
  if (request.method === "GET" && path === "/engine/stock/count-plan") {
    const q = (k: string) => url.searchParams.get(k), num = (k: string) => (q(k) !== null ? { [k]: /^\d+$/.test(q(k) as string) ? Number(q(k)) : q(k) } : {});
    return answer(await invokeRead(env, member, "stock.count_plan", { ...(q("on") !== null ? { on: q("on") } : {}), ...num("locationId"), ...num("limit") }));
  }
  if (request.method === "GET" && path === "/engine/stock/line") return answer(await invokeRead(env, member, "stock.line", /^\d+$/.test(url.searchParams.get("job") ?? "") ? { jobId: Number(url.searchParams.get("job")) } : {}));
  if (request.method === "GET" && path === "/engine/stock/reorder") return answer(await invokeRead(env, member, "stock.reorder_suggestions", {}));
  if (request.method === "GET" && path === "/engine/stock/ledger") {
    const q = (k: string) => url.searchParams.get(k);
    const iid = q("itemId");
    return answer(await invokeRead(env, member, "stock.ledger", { ...(iid !== null ? { itemId: /^\d+$/.test(iid) ? Number(iid) : iid } : {}), ...(q("from") !== null ? { from: q("from") } : {}), ...(q("to") !== null ? { to: q("to") } : {}) }));
  }
  // Draft invoices (drafts.ts): the one mutable working copy. Opening, reading and saving are not business facts and need no approval; ISSUING the draft is still a held `invoice.issue` proposal a person approves.
  if (path === "/engine/drafts" || /^\/engine\/drafts\/\d+$/.test(path)) {
    if (!permissionsFor(member.caps).has("drafts.edit")) return Response.json({ error: "not_permitted", message: "Working on draft invoices needs permission this member does not have, so nothing was done." }, { status: 403 });
    const ctx = { actorEmail: member.email, contract: "drafts.http", contractVersion: 1 };
    const refuse = (e: unknown): Response => { if (e instanceof EngineError) return Response.json({ error: e.code, message: e.message }, { status: statusFor(e.code) }); throw e; };
    const json = async (): Promise<Record<string, unknown> | null> => { const b = await request.json().catch(() => null); return b && typeof b === "object" && !Array.isArray(b) ? (b as Record<string, unknown>) : null; };
    const bad = (message: string): Response => Response.json({ error: "invalid_payload", message }, { status: 422 });
    const draftId = Number(path.split("/")[3]);
    try {
      if (request.method === "POST" && path === "/engine/drafts") {
        const b = await json();
        if (!b) return bad("the request must be a JSON object");
        if (b.kind !== "invoice" || b.direction !== "sell") return bad("only an invoice to a customer (kind invoice, direction sell) can be drafted here");
        if (b.partyId !== undefined && !(typeof b.partyId === "number" && Number.isSafeInteger(b.partyId) && b.partyId >= 1)) return bad("partyId must be a record number");
        return Response.json(await createDraft(env, { kind: "invoice", direction: "sell", partyId: (b.partyId as number | undefined) ?? null }, ctx));
      }
      if (request.method === "GET" && path !== "/engine/drafts") {
        const d = await readDraft(env, draftId);
        return Response.json({ id: d.id, kind: d.kind, direction: d.direction, partyId: d.partyId, payload: d.payload, version: d.version, issuedDocumentId: d.issuedDocumentId, validation: d.validation });
      }
      if (request.method === "PUT" && path !== "/engine/drafts") {
        const b = await json();
        if (!b) return bad("the request must be a JSON object");
        if (!(typeof b.expectedVersion === "number" && Number.isSafeInteger(b.expectedVersion) && b.expectedVersion >= 1)) return bad("expectedVersion must be the version of the draft that was opened");
        if (!b.payload || typeof b.payload !== "object" || Array.isArray(b.payload)) return bad("payload must be the draft's contents");
        if (b.partyId !== undefined && b.partyId !== null && !(typeof b.partyId === "number" && Number.isSafeInteger(b.partyId) && b.partyId >= 1)) return bad("partyId must be a record number");
        return Response.json(await saveDraft(env, draftId, { expectedVersion: b.expectedVersion, ...(b.partyId !== undefined ? { partyId: b.partyId as number | null } : {}), payload: b.payload as Record<string, unknown> }, ctx));
      }
    } catch (e) {
      return refuse(e);
    }
  }
  const rec = path.match(/^\/engine\/records\/([a-z]+)\/(\d+)$/);
  if (request.method === "GET" && rec) return answer(await invokeRead(env, member, "records.get", { kind: rec[1], id: Number(rec[2]) }));
  if (request.method === "POST" && path === "/engine/proposals") {
    const body = (await request.json().catch(() => null)) as { capability?: unknown; payload?: unknown; transcript?: unknown } | null;
    if (!body || typeof body !== "object") return Response.json({ error: "invalid_payload", message: "the request must be a JSON object" }, { status: 422 });
    const transcript = typeof body.transcript === "string" && body.transcript.trim() ? body.transcript : `(proposed from the app) ${String(body.capability)}`;
    const r = await proposeCapabilityAs(env, member, { capability: body.capability, payload: body.payload, transcript, source: "app" });
    return r.status === "held" ? Response.json({ status: "held", actionId: r.actionId, message: r.message }) : Response.json({ error: r.code, message: r.message }, { status: statusFor(r.code) });
  }
  if (request.method === "POST" && path === "/engine/interpret") {
    // A model as one more interpreter (engine/interpret.ts): the sentence goes to the model, and what it understood goes through the same door as every other client; nothing here approves anything.
    const body = (await request.json().catch(() => null)) as { text?: unknown; opens?: unknown; explain?: unknown; scope?: unknown; previous?: unknown; model?: unknown } | null;
    if (!body || typeof body !== "object") return Response.json({ error: "invalid_payload", message: "the request must be a JSON object" }, { status: 422 });
    const sc = body.scope === undefined ? null : validScope(body.scope);
    if (body.scope !== undefined && !sc) return Response.json({ error: "invalid_payload", message: "scope must be the page the person is on: {kind: invoice, quotation, customer, job, payment, document or item, id: its number} or {kind: report or room, key: its short name}" }, { status: 422 });
    const prev = (body.previous as { capability?: unknown } | undefined)?.capability;
    if (body.previous !== undefined && !(typeof prev === "string" && prev.length <= 60 && /^[a-z_]+(\.[a-z_]+)+$/.test(prev))) return Response.json({ error: "invalid_payload", message: "previous must name the capability that answered the last question." }, { status: 422 });
    const r = await interpretSentence(env, opening(member, body.opens), body.text, businessToday(), { ...(body.explain === true ? { explain: true } : {}), ...(typeof prev === "string" ? { previous: prev } : {}), ...((env as unknown as { ENGINE_REHEARSAL?: string }).ENGINE_REHEARSAL === "1" && isModelName(body.model) ? { model: body.model } : {}), ...(sc ? { scope: sc } : {}) });
    const a = interpretAnswer(r, (env as unknown as { ENGINE_REHEARSAL?: string }).ENGINE_REHEARSAL === "1");
    return Response.json(a.body, { status: a.status });
  }
  if (request.method === "POST" && path === "/engine/ask") {   // what a person says to the orb: ask.ts sends it to the quick reader or the conversation
    const body = (await request.json().catch(() => null)) as { text?: unknown; opens?: unknown; history?: unknown; scope?: unknown; previous?: unknown; model?: unknown; without?: unknown; picking?: unknown } | null;
    if (!body || typeof body !== "object") return Response.json({ error: "invalid_payload", message: "the request must be a JSON object" }, { status: 422 });
    const sc = body.scope === undefined ? null : validScope(body.scope), history = cleanHistory(body.history), prev = (body.previous as { capability?: unknown } | undefined)?.capability;
    if (body.scope !== undefined && !sc) return Response.json({ error: "invalid_payload", message: "scope must be {kind, id}: a page kind and its number, or {kind: report, key}." }, { status: 422 });
    if (!history) return Response.json({ error: "invalid_payload", message: "history must be at most 6 turns of {role: person|office, text}." }, { status: 422 });
    if (body.previous !== undefined && !(typeof prev === "string" && prev.length <= 60 && /^[a-z_]+(\.[a-z_]+)+$/.test(prev))) return Response.json({ error: "invalid_payload", message: "previous must name the capability that answered the last question." }, { status: 422 });
    const rehearsal = (env as unknown as { ENGINE_REHEARSAL?: string }).ENGINE_REHEARSAL === "1";
    const picking = body.picking === undefined ? null : pickingFrom(body.picking); if (body.picking !== undefined && !picking) return Response.json({ error: "invalid_payload", message: "picking must be the question as it was given, with an id or a new name." }, { status: 422 });
    const r = await ask(env, opening(member, body.opens), body.text, businessToday(), { history, ...(picking ? { picking } : {}), ...(sc ? { scope: sc } : {}), ...(typeof prev === "string" ? { previous: prev } : {}), ...(rehearsal && isModelName(body.model) ? { model: body.model } : {}), ...(rehearsal && body.without === true ? { without: true } : {}) });
    const sent = rehearsal && r.sent !== undefined ? { sentTokens: r.sent, ...(r.passed ? { passedOn: r.passed } : {}) } : {};
    if (r.layer === "conversation") return talkAnswer(r.talk, rehearsal, { layer: "conversation", ...sent });
    const a = interpretAnswer(r.quick, rehearsal);
    return Response.json({ ...(a.body as Record<string, unknown>), layer: "quick", ...sent }, { status: a.status });
  }
  if (request.method === "POST" && path === "/engine/converse") {
    // The conversational layer (engine/converse.ts): a model may call the declared reads one after another and put the answer into words; a change it asks for is HELD, nothing here approves anything.
    const body = (await request.json().catch(() => null)) as { text?: unknown; history?: unknown; scope?: unknown; model?: unknown } | null;
    if (!body || typeof body !== "object") return Response.json({ error: "invalid_payload", message: "the request must be a JSON object" }, { status: 422 });
    const sc = body.scope === undefined ? null : validScope(body.scope);
    if (body.scope !== undefined && !sc) return Response.json({ error: "invalid_payload", message: "scope must be {kind, id}: a page kind and its number, or {kind: report, key}." }, { status: 422 });
    const history = cleanHistory(body.history);
    if (!history) return Response.json({ error: "invalid_payload", message: "history must be at most 6 turns of {role: person|office, text}." }, { status: 422 });
    const rehearsal = (env as unknown as { ENGINE_REHEARSAL?: string }).ENGINE_REHEARSAL === "1";
    const r = await converse(env, member, body.text, businessToday(), { history, ...(sc ? { scope: sc } : {}), ...(rehearsal && isModelName(body.model) ? { model: body.model } : {}) });
    return talkAnswer(r, rehearsal);
  }
  return Response.json({ error: "not_found", message: "There is no such engine route." }, { status: 404 });
}

/** What the asking screen can open and work on by itself: only a quote, so far. An app that does not say so gets the approval card, as before. */
const opening = (member: Member, opens: unknown): Member => (Array.isArray(opens) && opens.includes("quote") ? { ...member, opens: ["quote"] } : member);

/** What the interpreter's outcome is answered with, shared by the typed route and the voice route (engine-capture.ts): the status and the body, nothing else. The model's own reply is shown ONLY in a rehearsal. */
export function interpretAnswer(r: Awaited<ReturnType<typeof interpretSentence>>, rehearsal: boolean): { status: number; body: Record<string, unknown> } {
  if (r.kind === "quote") return { status: 200, body: { status: "quote", quote: r.quote, understood: r.understood, ...(rehearsal && r.via ? { debug: { via: r.via } } : {}) } };
  if (r.kind === "held") return { status: 200, body: { status: "held", actionId: r.actionId, message: r.message, understood: r.understood, ...(rehearsal && r.via ? { debug: { via: r.via } } : {}) } };
  if (r.kind === "read") return r.outcome.status === "ok" ? { status: 200, body: { status: "ok", result: r.outcome.result, understood: r.understood, ...(r.which ? { which: r.which } : {}), ...((r as { told?: Told }).told ? { told: (r as { told?: Told }).told } : {}), ...(rehearsal && r.via ? { debug: { via: r.via } } : {}) } } : r.outcome.status === "ambiguous" ? { status: 200, body: { status: "ambiguous", candidates: r.outcome.candidates, understood: r.understood } } : { status: statusFor(r.outcome.code), body: { error: r.outcome.code, message: r.outcome.message } };
  if (r.kind === "refused") return { status: statusFor(r.code), body: { error: r.code, message: r.message, ...(rehearsal && (r.debug || r.via) ? { debug: { ...(r.debug ? { modelReply: r.debug } : {}), ...(r.via ? { via: r.via } : {}) } } : {}) } };
  if (r.kind === "not_understood") return { status: 422, body: { error: "not_understood", message: r.message, ...(rehearsal && (r.debug || r.via) ? { debug: { ...(r.debug ? { modelReply: r.debug } : {}), ...(r.via ? { via: r.via } : {}) } } : {}) } };
  return { status: 503, body: { error: "model_unavailable", message: r.message, ...(rehearsal && r.why ? { debug: { modelError: r.why } } : {}) } };
}
