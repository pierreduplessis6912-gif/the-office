// "POWERED BY THE OFFICE" (docs/decisions/platform-and-operations.md). Pierre, 2026-12-27: "I would like to advertize the the office with links to a website on anything going out". One small line, the same words everywhere a customer looks: the foot of a printed page, the page of a quotation,
// the business card's page, a link that has ended, and the picture a chat app shows under a document. The business stays the one speaking: the line is quiet, last, and never above anything of theirs.
// Where it goes is ONE line, WEBSITE below, the same for staging and production (a worker variable OFFICE_SITE wins over it). With none, or with something that is not a plain https address, the words stand without a link: a customer is never sent to a page that is not there.
import type { Env } from "./types";

/** The Office's own website. Null until there is one. */
export const WEBSITE: string | null = null;
export const MADE_WITH = "Powered by The Office";

export function officeSite(env?: Pick<Env, "OFFICE_SITE">): string | null {
  const said = (env?.OFFICE_SITE ?? WEBSITE)?.trim(); if (!said) return null;
  try { const u = new URL(said); return u.protocol === "https:" && !u.username && !u.password && u.hostname.includes(".") ? u.toString() : null; } catch { return null; }
}

const esc = (s: string): string => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
/** The line on a page, in the page's own ink, tall enough to tap. */
export function madeWithHtml(site: string | null): string {
  const style = "display:block;text-align:center;padding:14px;font-size:14px;color:inherit;opacity:.75";
  return site ? `<a class="office" style="${style}" href="${esc(site)}" rel="noopener">${MADE_WITH}</a>` : `<div class="office" style="${style}">${MADE_WITH}</div>`;
}
