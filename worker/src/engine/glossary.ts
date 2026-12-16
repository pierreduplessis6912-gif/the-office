// The glossary screen's own door (docs/decisions/orb-conversational-bi.md, "The business's glossary"): the owner writes, replaces or removes a word DIRECTLY, in their own words. It is the same fact the conversation makes
// (a memory, kind decision, channel glossary, text "term = meaning"), under the same limits, so a word typed here and a word taught by asking are indistinguishable and both are withdrawn rather than edited.
// Nothing is guessed or condensed here: the person typed it and pressed the button, which is the confirmation.
import type { Env } from "../types";
import { addMemory } from "./facts";
import { EngineError } from "./errors";
import { GLOSSARY_CHANNEL, glossary, glossaryText, looksSensitive, MAX_MEANING_CHARS, MAX_TERM_CHARS, MAX_TERMS } from "./memory";

const clean = (s: unknown, max: number, noEquals: boolean): string | null => typeof s === "string" && s.trim() && !/\n/.test(s) && !(noEquals && s.includes("=")) && !/[{}[\]]/.test(s) && s.trim().length <= max ? s.trim() : null;

export async function saveTerm(env: Env, input: { term: unknown; meaning: unknown }, ctx: Parameters<typeof addMemory>[2]): Promise<{ memoryId: number; term: string; meaning: string; replaced: boolean }> {
  const term = clean(input.term, MAX_TERM_CHARS, true);
  if (!term) throw new EngineError("invalid_input", `The word must be a short word or phrase (up to ${MAX_TERM_CHARS} characters) with no equals sign or brackets.`);
  const meaning = clean(input.meaning, MAX_MEANING_CHARS, false)?.replace(/[.\s]+$/, "");
  if (!meaning) throw new EngineError("invalid_input", `What it means must be a sentence of up to ${MAX_MEANING_CHARS} characters, on one line, with no brackets.`);
  if (looksSensitive(`${term} ${meaning}`)) throw new EngineError("invalid_input", "That looks private (an account, card or ID number, or a password), so it was not added. The glossary is shown to the assistant that answers your questions.");
  const words = await glossary(env);
  const old = words.find((w) => w.term.toLowerCase() === term.toLowerCase());
  if (!old && words.length >= MAX_TERMS) throw new EngineError("invalid_state", `The glossary is full (${MAX_TERMS} words). Remove one first.`);
  if (old && old.meaning === meaning) return { memoryId: old.id, term, meaning, replaced: false };
  const made = await addMemory(env, { text: glossaryText(term, meaning), kind: "decision", channel: GLOSSARY_CHANNEL, replaces: old ? old.id : null }, ctx);
  return { memoryId: made.memoryId, term, meaning, replaced: Boolean(old) };
}
