// What may be corrected ON an approval card, and what was typed turned into the value the engine keeps (docs/decisions/approval-cards.md, section 7). Every editable field is listed here on purpose: a field that is not listed cannot be changed
// on the card. Never listed: who or what a record is about (a different customer is a different request) and anything The Office works out itself. This file only reads and converts; held-edit.ts records.
import { PAPER, PAPER_CHOICES, PAPER_DATES, PAPER_EMPTY, PAPER_LABELS, paperPaths, type PaperInput } from "./papers";

type Obj = Record<string, unknown>;
export type EditKind = "text" | "date" | "money" | "quantity" | "number" | "choice";
/** [options] are the answers a choice allows; an [optional] text may be left empty. */
export interface CardField { path: string; label: string; kind: EditKind; value: string; options?: Array<{ value: string; label: string }>; optional?: boolean; /** Only on an address: the exact spot beside it ("" when there is none), or null where a spot cannot be kept. It tells the app to offer streets and the map (docs/decisions/on-the-map.md). */ pin?: string | null }
const PLACES = ["address", "siteAddress"];
/** Where the exact spot of an address is kept: beside it. */
export const spotOf = (path: string): string => `${path.slice(0, path.lastIndexOf(".") + 1)}mapPin`;

const PRICED = ["lines.*.description", "lines.*.quantityMilli", "lines.*.unitPriceMinor"];
const CONTACT = ["contact.contactPerson", "contact.phone", "contact.email", "contact.address", "contact.paymentTermsDays"];
/** By held action: the fields a person may correct on its card. "*" is any row of a list. */
export const EDITABLE: Record<string, readonly string[]> = {
  "engine.party.create": ["name", ...CONTACT], "engine.party.edit": ["name", ...CONTACT],
  "engine.quotation.create": ["newCustomer.on", "newCustomer.name", "newCustomer.phone", "newCustomer.email", "issuedOn", "validUntil", "reference", ...PRICED, "pricesAre"], "engine.quotation.revise": ["issuedOn", "validUntil", "reference", ...PRICED],
  "engine.credit_note.issue": ["reason", "issuedOn", "lines.*.quantityMilli", "lines.*.unitPriceMinor"], "engine.debit_note.issue": ["reason", "issuedOn", "lines.*.quantityMilli", "lines.*.unitPriceMinor"],
  "engine.credit_note.void": ["reason", "voidedOn"],
  "engine.payment.record": ["amountMinor", "occurredOn"], "engine.supplier_payment.record": ["amountMinor", "paidOn"], "engine.payment.refund": ["amountMinor", "refundedOn"], "engine.refund.record": ["amountMinor", "refundedOn"],
  "engine.expense.record": ["incurredOn", "paidOn", "supplierInvoiceNumber", "receiptRef", "lines.*.description", "lines.*.amountMinor"], "engine.expense.void": ["reason", "voidedOn"],
  "engine.supplier_invoice.record": ["supplierInvoiceNumber", "invoicedOn", "dueOn", ...PRICED], "engine.supplier_invoice.void": ["reason", "voidedOn"],
  "engine.purchase_order.create": ["orderedOn", "expectedOn", "reference", ...PRICED], "engine.purchase_order.cancel": ["reason", "cancelledOn"],
  "engine.goods.receive": ["receivedOn", "deliveryNote", "note", "lines.*.quantityMilli"], "engine.stock.receive_delivery": ["receivedOn"],
  "engine.delivery.arrive": ["receivedOn", "to", "locationId", "deliveryNote", "note", "lines.*.arrivedMilli", "lines.*.badMilli", "lines.*.fate", "lines.*.note"],
  "engine.job.sourced": ["on", "lines.*.quantityMilli"], "engine.job.complete": ["material.*.quantityMilli"], "engine.job.snag_close": ["material.*.quantityMilli"], "engine.job.load": ["on", "lines.*.quantityMilli"], "engine.job.returned": ["on", "lines.*.quantityMilli"],
  "engine.stock.receive": ["receivedOn", "quantityMilli", "unitCostMinor", "landedMinor"], "engine.stock.issue": ["issuedOn", "quantityMilli"], "engine.stock.transfer": ["movedOn", "quantityMilli"],
  "engine.stock.adjust": ["adjustedOn", "quantityMilli", "note"], "engine.stock.reserve": ["reservedOn", "quantityMilli", "forRef", "note"], "engine.stock.release": ["reason", "releasedOn"], "engine.stock.return": ["returnedOn", "quantityMilli", "note"],
  "engine.stock.reverse": ["reason", "reversedOn"], "engine.stock.write_down": ["amountMinor", "evidence", "writtenDownOn"],
  "engine.item.create": ["sku", "name", "reorderLevelMilli", "reorderQtyMilli"], "engine.item.revise": ["name", "reorderLevelMilli", "reorderQtyMilli"], "engine.item.price": ["unitPriceMinor", "effectiveFrom", "note"], "engine.location.create": ["name"],
  "engine.job.create": ["description", "siteAddress", "scheduledOn", "endsOn"], "engine.job.place": ["siteAddress"], "engine.invoice.issue": ["stock"], "engine.sale.handover": ["on", "lines.*.quantityMilli"], "engine.job.schedule": ["scheduledOn", "endsOn"], "engine.job.cancel": ["reason"], "engine.job.snag_raise": ["note"], "engine.job.log_time": ["workedOn", "note"],
  "engine.lead.create": ["name", "description", "phone", "email", "estimateMinor"], "engine.lead.edit": ["name", "description", "phone", "email", "estimateMinor"], "engine.lead.lose": ["reason"],
  "engine.case.open": ["description", "siteAddress"], "engine.case.edit": ["description", "siteAddress"], "engine.case.resolve": ["resolution"],
  "engine.asset.register": ["name", "identifier", "since"], "engine.asset.edit": ["name", "identifier"], "engine.asset.service": ["on", "note"], "engine.asset.retire": ["reason"],
  "engine.timeoff.record": ["from", "to", "note"], "engine.timeoff.cancel": ["reason"],
  "engine.bank_account.add": ["name"], "engine.bank.transfer": ["amountMinor", "date", "note"], "engine.business.profile.set": ["legalName", "address", "vatNumber", "companyRegistrationNumber"],
};
/** A choice from a short list (deliveries.ts fills in the answers), and words that may be left empty: only on a delivery, whose card is also its form. */
const INVOICE = "engine.invoice.issue", DELIVERY = "engine.delivery.arrive", CHOICES = ["locationId", "fate", "to"], MAY_BE_EMPTY = ["deliveryNote", "note"];
/** On a quote said in one sentence (spoken-quote.ts): what the sentence left open is chosen here. */
const SPOKEN_CHOICES = ["newCustomer.on", "pricesAre"], SPOKEN_EMPTY = ["newCustomer.phone", "newCustomer.email"];
/** Left out when a stock value is hidden from the person looking: what they may not see they may not change either. */
const COSTS = ["unitCostMinor", "landedMinor", "amountMinor"];

const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
export const readPath = (o: unknown, path: string): unknown => path.split(".").reduce<unknown>((v, k) => (Array.isArray(v) ? v[Number(k)] : isObj(v) ? v[k] : undefined), o);
export function writePath(o: Obj, path: string, value: unknown): void {
  const keys = path.split("."), last = keys.pop()!;
  (keys.length ? (readPath(o, keys.join(".")) as Obj) : o)[last] = value;
}
const spread = (payload: Obj, pattern: string): string[] => {
  if (!pattern.includes("*")) return [pattern];
  const [list, field] = pattern.split(".*."), rows = readPath(payload, list);
  return Array.isArray(rows) ? rows.map((_r, i) => `${list}.${i}.${field}`) : [];
};
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const kindOf = (key: string, v: unknown): EditKind | null => {
  if (typeof v === "string") return DATE.test(v) ? "date" : "text";
  if (typeof v !== "number") return null;
  return key.endsWith("Minor") ? "money" : key.endsWith("Milli") ? "quantity" : "number";
};
const shown = (kind: EditKind, v: unknown): string => (kind === "money" ? (Number(v) / 100).toFixed(2) : kind === "quantity" ? String(Number(v) / 1000) : String(v));

/** The fields of this one waiting action that can be corrected on its card, with what they hold now. Only what is there: nothing empty is offered. */
export function editableFields(type: string, payload: Obj, hideCost: boolean, label: (key: string) => string): CardField[] {
  const out: CardField[] = [];
  if (type === PAPER) {   // a paper offers what its kind has (papers.ts), and what the photo did not show is offered empty
    for (const path of paperPaths(payload as unknown as PaperInput)) {
      const key = path.slice(path.lastIndexOf(".") + 1), v = key.startsWith("apart") ? 0 : key === "forJob" ? readPath(payload, path) ?? "" : readPath(payload, path), kind = PAPER_CHOICES.includes(key) ? "choice" : PAPER_DATES.includes(key) ? "date" : kindOf(key, v);
      if (kind !== null) out.push({ path, label: PAPER_LABELS[key] ?? label(key), kind, value: v === null ? "" : shown(kind, v), ...(PAPER_EMPTY.includes(key) ? { optional: true } : {}), ...(PLACES.includes(key) ? { pin: null } : {}) });
    }
    return out;
  }
  for (const path of (EDITABLE[type] ?? []).flatMap((p) => spread(payload, p))) {
    const key = path.slice(path.lastIndexOf(".") + 1), v = readPath(payload, path), choice = (type === INVOICE && key === "stock" && v !== undefined) || (type === DELIVERY && CHOICES.includes(key)) || (SPOKEN_CHOICES.includes(path) && v !== undefined), kind = choice ? "choice" : kindOf(key, v);
    if (kind === null || (hideCost && COSTS.includes(key))) continue;
    // a quantity typed in another unit (3 rolls), or one that is really a list of serial numbers, is held as several figures that must agree
    if ((key === "quantityMilli" || key === "unitCostMinor") && !path.includes(".") && (payload.entered !== undefined || payload.serials !== undefined)) continue;
    out.push({ path, label: label(key), kind, value: v === null ? "" : shown(kind, v), ...((type === DELIVERY && MAY_BE_EMPTY.includes(key)) || SPOKEN_EMPTY.includes(path) ? { optional: true } : {}), ...(PLACES.includes(key) ? { pin: String(readPath(payload, spotOf(path)) ?? "") } : {}) });
  }
  return out;
}

export type Typed = { ok: true; value: string | number } | { ok: false; reason: string };
/** A number as people type it here: "R1 500,50", "1,500.50", "12.5". One comma with three digits after it is thousands in money; in a quantity it could be either, so it is asked for again. */
function numberOf(raw: string, kind: "money" | "quantity"): number | null {
  let s = raw.replace(/[\s\u00a0]/g, "").replace(/^R/i, "");
  if (s.includes(",")) {
    if (s.includes(".")) { if (!/^\d{1,3}(,\d{3})+\.\d+$/.test(s)) return null; s = s.replace(/,/g, ""); }
    else if (/^\d+,\d{1,2}$/.test(s)) s = s.replace(",", ".");
    else if (kind === "money" && /^\d{1,3}(,\d{3})+$/.test(s)) s = s.replace(/,/g, "");
    else return null;
  }
  const places = kind === "money" ? 2 : 3, m = /^(\d{1,12})(?:\.(\d+))?$/.exec(s);
  if (!m || (m[2] ?? "").length > places) return null;
  const n = Number(m[1]) * 10 ** places + Number((m[2] ?? "").padEnd(places, "0") || 0);
  return Number.isSafeInteger(n) ? n : null;
}
export function typedValue(field: CardField, raw: unknown): Typed {
  if (typeof raw !== "string" || raw.length > 2000) return { ok: false, reason: `${field.label} must be text.` };
  const s = raw.trim();
  if (field.kind === "choice") return field.options?.some((o) => o.value === s) ? { ok: true, value: field.path.endsWith("Id") ? Number(s) : s } : { ok: false, reason: `${field.label}: choose one of the answers.` };
  if (!s) return field.optional ? { ok: true, value: "" } : { ok: false, reason: `${field.label} cannot be left empty.` };
  if (field.kind === "text") return { ok: true, value: s };
  if (field.kind === "date") return DATE.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`)) && new Date(`${s}T00:00:00Z`).toISOString().slice(0, 10) === s ? { ok: true, value: s } : { ok: false, reason: `${field.label} must be a calendar date.` };
  if (field.kind === "number") return /^\d{1,6}$/.test(s) ? { ok: true, value: Number(s) } : { ok: false, reason: `${field.label} must be a whole number.` };
  const n = numberOf(s, field.kind);
  return n === null ? { ok: false, reason: field.kind === "money" ? `${field.label} must be an amount, for example 1500.50.` : `${field.label} must be a quantity, for example 12 or 2.5.` } : { ok: true, value: n };
}
