// A MEMBER'S OWN ACTS ON REMINDERS (docs/decisions/reminders.md): adding, ticking, dropping, reopening and moving. They are recorded at once (no money, no figure), attributed to the member, and never held. What the member may do follows what they may SEE: a reminder about a record they cannot see is answered exactly like one that does not exist.
import type { Env } from "../types";
import { addReminders, setReminderState, type ReminderAction, type ReminderInput } from "./facts";
import { EngineError } from "./errors";
import { viewerOf, type Member } from "./operations";
import { mayViewAbout, reminderById, type About } from "./reminders";

const NO_RECORD = "There is no such record to attach it to.";
const aboutOf = (a: ReminderInput["about"]): About | null => (a && typeof a === "object" ? { kind: a.kind as About["kind"], id: typeof a.id === "number" ? a.id : null, key: typeof a.key === "string" ? a.key : null } : null);

export async function remindFor(env: Env, member: Member, input: { items: ReminderInput[]; said?: string | null; channel?: string | null }, contract: string): Promise<{ reminders: Array<{ reminderId: number; eventId: number }> }> {
  const viewer = await viewerOf(env, member);
  for (const it of Array.isArray(input.items) ? input.items : []) {
    const about = aboutOf(it.about);
    if (about && !(await mayViewAbout(env, viewer, about, member.email))) throw new EngineError("not_found", NO_RECORD);   // a record the member cannot see is answered like one that is not there
  }
  return addReminders(env, input, { actorEmail: member.email, contract, contractVersion: 1 });
}

export async function actOnReminder(env: Env, member: Member, input: { reminderId: unknown; action: ReminderAction; dueOn?: unknown; dueTime?: unknown; reason?: unknown }, contract: string): Promise<{ eventId: number }> {
  const id = Number(input.reminderId);
  const r = Number.isSafeInteger(id) && id > 0 ? await reminderById(env, id) : null;
  const viewer = await viewerOf(env, member);
  if (r && !(await mayViewAbout(env, viewer, r.about, r.author))) throw new EngineError("not_found", "There is no such reminder.");
  return setReminderState(env, input, { actorEmail: member.email, contract, contractVersion: 1 });
}
