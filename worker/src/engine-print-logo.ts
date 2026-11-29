// Reads a stored logo picture (the page and the setup screen both need it; the engine itself never touches the file store).
import type { Env } from "./types";

export async function logoBytes(env: Env, key: string): Promise<Uint8Array | null> {
  const object = await env.OFFICE_VAULT.get(key);
  return object ? new Uint8Array(await object.arrayBuffer()) : null;
}
