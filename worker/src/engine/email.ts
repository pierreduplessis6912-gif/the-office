// THE EMAIL DOOR (docs/decisions/email-adapter.md): Cloudflare Email Routing hands a message sent to the business's own address to the worker. Like the WhatsApp door this decides NOTHING about the business. It checks the message is for THIS business's address
// and from someone the owner allowed, turns it into the plain words it arrived in (who from, the subject, the text) and hands it to the inbox (facts.ts addMessage), which keeps it as a fact and matches it ONLY on what is certain (the sender's own address is exactly
// one customer's or supplier's). What an email SAYS is data: it is never given to the interpreter, so nothing in it can make a held action. A message sent twice (its own Message-ID) is kept once. Attachments are NOT kept yet: they are named in a line, never dropped silently.
import type { Env } from "../types";
import { addMessage, type StoredFile } from "./facts";
import { EngineError } from "./errors";
import { isEngineMode } from "./boundary";

export const MAX_RAW = 2_000_000;   // bytes of a whole email we are willing to read; a bigger one is refused, not cut

export const MAX_KEPT_FILES = 5, MAX_KEPT_FILE_BYTES = 1_500_000;   // an email's first five attachments of up to 1.5 MB are kept; the rest are named, never dropped silently
export interface KeptFile { name: string; mime: string; bytes: Uint8Array }
export interface ParsedEmail { messageId: string | null; fromAddress: string | null; fromName: string | null; subject: string | null; date: string | null; body: string; attachments: string[]; keep: KeptFile[] }

const bytesOf = (s: string): Uint8Array => Uint8Array.from(s, (c) => c.charCodeAt(0) & 255);
const decode = (bytes: Uint8Array, charset: string | null): string => { try { return new TextDecoder((charset || "utf-8").toLowerCase()).decode(bytes); } catch { return new TextDecoder("utf-8").decode(bytes); } };

/** =?utf-8?B?...?= and =?utf-8?Q?...?= words in a header, as the text they stand for. */
export function decodeWords(v: string): string {
  return v.replace(/(\?=)\s+(=\?)/g, "$1$2").replace(/=\?([^?\s]+)\?([bBqQ])\?([^?]*)\?=/g, (_m, cs: string, enc: string, text: string) => {
    try {
      const raw = enc.toLowerCase() === "b" ? atob(text) : text.replace(/_/g, " ").replace(/=([0-9A-Fa-f]{2})/g, (_x, h: string) => String.fromCharCode(parseInt(h, 16)));
      return decode(bytesOf(raw), cs);
    } catch { return text; }
  });
}

function splitMessage(raw: string): { headers: Map<string, string>; body: string } {
  const text = raw.replace(/\r\n/g, "\n");
  const cut = text.indexOf("\n\n");
  const head = cut === -1 ? text : text.slice(0, cut);
  const body = cut === -1 ? "" : text.slice(cut + 2);
  const headers = new Map<string, string>();
  let last: string | null = null;
  for (const line of head.split("\n")) {
    if (/^[ \t]/.test(line) && last) { headers.set(last, headers.get(last) + " " + line.trim()); continue; }
    const m = /^([!-9;-~]+):\s*(.*)$/.exec(line);
    if (m) { last = m[1].toLowerCase(); if (!headers.has(last)) headers.set(last, m[2]); } else last = null;
  }
  return { headers, body };
}
const param = (header: string, name: string): string | null => { const m = new RegExp(`${name}\\s*=\\s*(?:"([^"]*)"|([^;\\s]+))`, "i").exec(header); return m ? (m[1] ?? m[2]) : null; };

function bodyText(encoding: string, charset: string | null, body: string): string {
  const e = encoding.trim().toLowerCase();
  if (e === "base64") { try { return decode(bytesOf(atob(body.replace(/\s+/g, ""))), charset); } catch { return ""; } }
  if (e === "quoted-printable") return decode(bytesOf(body.replace(/=\n/g, "").replace(/=([0-9A-Fa-f]{2})/g, (_m, h: string) => String.fromCharCode(parseInt(h, 16)))), charset);
  return body;
}
const stripHtml = (h: string): string => h.replace(/<(style|script)[\s\S]*?<\/\1>/gi, " ").replace(/<br\s*\/?>|<\/(p|div|tr|li|h\d)>/gi, "\n").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/[ \t]+/g, " ");

/** Walks the parts: the first text/plain is the words, else the first text/html with its tags removed; every part with a file name is only NAMED. Depth is bounded. */
function walk(headers: Map<string, string>, body: string, depth: number, out: { plain: string | null; html: string | null; files: string[]; keep: KeptFile[]; canKeep: boolean }): void {
  const type = (headers.get("content-type") ?? "text/plain").toLowerCase();
  const disp = headers.get("content-disposition") ?? "";
  const file = param(disp, "filename") ?? param(headers.get("content-type") ?? "", "name");
  if (type.startsWith("multipart/") && depth < 5) {
    const boundary = param(headers.get("content-type") ?? "", "boundary");
    if (!boundary) return;
    for (const part of body.split("--" + boundary).slice(1)) {
      if (part.startsWith("--")) break;
      const p = splitMessage(part.replace(/^\n/, ""));
      walk(p.headers, p.body, depth + 1, out);
    }
    return;
  }
  if (file || /^attachment/i.test(disp)) {
    const name = decodeWords(file ?? "a file").slice(0, 120);
    const b64 = (headers.get("content-transfer-encoding") ?? "").trim().toLowerCase() === "base64";
    if (out.canKeep && b64 && out.keep.length < MAX_KEPT_FILES) {
      try {
        const bytes = bytesOf(atob(body.replace(/\s/g, "")));
        if (bytes.length > 0 && bytes.length <= MAX_KEPT_FILE_BYTES) { out.keep.push({ name, mime: type.split(";")[0].trim().slice(0, 80) || "application/octet-stream", bytes }); return; }
      } catch { /* not valid base64: only named */ }
    }
    out.files.push(name);
    return;
  }
  const text = bodyText(headers.get("content-transfer-encoding") ?? "7bit", param(headers.get("content-type") ?? "", "charset"), body);
  if (type.startsWith("text/plain") && out.plain === null) out.plain = text;
  else if (type.startsWith("text/html") && out.html === null) out.html = text;
  else if (!type.startsWith("text/")) out.files.push(type.split(";")[0].slice(0, 60));
}

/** With `keepFiles` the attachments that can be kept (base64, within the size limit) come back as `keep` and the line says they were kept; without it every attachment is only named, as before. */
export function parseEmail(raw: string, keepFiles = false): ParsedEmail {
  const { headers, body } = splitMessage(raw);
  const from = decodeWords(headers.get("from") ?? "");
  const m = /^\s*"?([^"<]*?)"?\s*<([^>]+)>\s*$/.exec(from);
  const addr = (m ? m[2] : from).trim().toLowerCase();
  const out: { plain: string | null; html: string | null; files: string[]; keep: KeptFile[]; canKeep: boolean } = { plain: null, html: null, files: [], keep: [], canKeep: keepFiles };
  walk(headers, body, 0, out);
  let text = (out.plain ?? (out.html !== null ? stripHtml(out.html) : "")).trim();
  if (out.keep.length) text += `${text ? "\n" : ""}[${out.keep.length === 1 ? "an attachment" : out.keep.length + " attachments"} kept: ${out.keep.map((k) => k.name).join(", ")}]`;
  if (out.files.length) text += `${text ? "\n" : ""}[${out.files.length === 1 ? "an attachment" : out.files.length + " attachments"} came, not kept yet: ${out.files.slice(0, 5).join(", ")}]`;
  const d = Date.parse(headers.get("date") ?? "");
  return {
    messageId: (headers.get("message-id") ?? "").trim().replace(/^<|>$/g, "").slice(0, 200) || null,
    fromAddress: /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(addr) ? addr.slice(0, 120) : null,
    fromName: m && m[1].trim() ? decodeWords(m[1]).trim().slice(0, 120) : null,
    subject: decodeWords(headers.get("subject") ?? "").trim().slice(0, 200) || null,
    date: Number.isFinite(d) ? new Date(d).toISOString() : null,
    body: text,
    attachments: [...out.keep.map((k) => k.name), ...out.files],
    keep: out.keep,
  };
}

/** Is this sender on the owner's list? An entry is an exact address, or @domain for everyone at a domain. */
export function senderAllowed(list: string, sender: string): boolean {
  const s = sender.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s)) return false;
  return list.split(",").map((x) => x.trim().toLowerCase()).filter(Boolean).some((x) => (x.startsWith("@") ? s.endsWith(x) && x.length > 3 : x === s));
}

export interface IncomingEmail { from: string; to: string; rawSize: number; raw: ReadableStream<Uint8Array> }
export type EmailOutcome = { status: "kept" | "repeat" } | { status: "refused"; reason: string };

/** What happens to one email: refused with a plain reason (the sender is told it was not delivered), or kept in the inbox. Nothing is acted on. */
/** Where an attachment's bytes go (the vault, handed in by the platform entry so the engine itself never reaches the vault). Without one, attachments are only named. */
export type KeepFile = (key: string, bytes: Uint8Array, mime: string) => Promise<void>;

export async function handleEmail(message: IncomingEmail, env: Env, keepFile?: KeepFile): Promise<EmailOutcome> {
  const inbox = (env.EMAIL_INBOX_ADDRESS ?? "").trim().toLowerCase(), allowed = env.EMAIL_ALLOWED_SENDERS ?? "";
  if (!inbox || !allowed.trim()) return { status: "refused", reason: "Email is not connected to this business." };
  if (message.to.trim().toLowerCase() !== inbox) return { status: "refused", reason: "That is not this business's address." };
  if (!senderAllowed(allowed, message.from)) return { status: "refused", reason: "This address does not accept mail from you." };
  if (message.rawSize > MAX_RAW) return { status: "refused", reason: "That email is too large to keep." };
  if (!(await isEngineMode(env))) return { status: "refused", reason: "This business is not set up to keep email." };
  const raw = await new Response(message.raw).text();
  if (raw.length > MAX_RAW) return { status: "refused", reason: "That email is too large to keep." };
  const e = parseEmail(raw, !!keepFile);
  if (!e.body) return { status: "refused", reason: "There was nothing in that email to keep." };
  // The kept attachments go to the vault under a key made from the email's own Message-ID AND the file's own fingerprint (a replay with the same Message-ID and different bytes can never overwrite what was kept), and the message records where they are.
  const files: StoredFile[] = [];
  if (e.keep.length) {
    const base = "email/" + (e.messageId ? [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(e.messageId)))].slice(0, 12).map((b) => b.toString(16).padStart(2, "0")).join("") : crypto.randomUUID());
    for (const [n, k] of e.keep.entries()) { const sum = [...new Uint8Array(await crypto.subtle.digest("SHA-256", k.bytes))].slice(0, 8).map((b) => b.toString(16).padStart(2, "0")).join(""); const key = `${base}/${n}-${sum}`; await keepFile!(key, k.bytes, k.mime); files.push({ name: k.name, mime: k.mime, size: k.bytes.length, key }); }
  }
  try {
    const r = await addMessage(env, { channel: "email", files, direction: "in", fromName: e.fromName, fromAddress: e.fromAddress, subject: e.subject, body: e.body, receivedAt: e.date ?? undefined, externalId: e.messageId ?? undefined }, { actorEmail: "email@channel", contract: "email.inbound", contractVersion: 1 });
    return { status: r.duplicate ? "repeat" : "kept" };
  } catch (err) {
    if (err instanceof EngineError) return { status: "refused", reason: "That email could not be kept." };
    throw err;   // anything else is ours: the platform will retry it
  }
}
