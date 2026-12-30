// Work a student is writing, kept on their own phone until it is handed in. Each belongs to one person,
// one piece of work and one attempt (`base`), so it is never put back after the work has been handed in.
export type Draft = { base: string; values: Record<string, string>; at: number };
const PREFIX = "time-draft:", KEEP_MS = 60 * 24 * 60 * 60 * 1000;
const keyOf = (userId: string, id: string) => `${PREFIX}${userId}:${id}`;

export function readDraft(store: Storage, userId: string, id: string, base: string): Draft | null {
  try {
    const d = JSON.parse(store.getItem(keyOf(userId, id)) ?? "null") as Draft | null;
    if (d && d.base === base && d.values && typeof d.values === "object") return d;
    store.removeItem(keyOf(userId, id));
  } catch { /* storage is switched off */ }
  return null;
}
// Says whether it was kept: storage can be full or switched off.
export function keepDraft(store: Storage, userId: string, id: string, draft: Draft): boolean {
  try { store.setItem(keyOf(userId, id), JSON.stringify(draft)); return true; } catch { return false; }
}
// When someone else signs in on this phone, what others were writing goes; so does what is very old.
export function forgetDrafts(store: Storage, userId: string, now = Date.now()) {
  try {
    for (const key of Object.keys(store).filter((k) => k.startsWith(PREFIX))) {
      let at = 0;
      try { at = (JSON.parse(store.getItem(key) ?? "null") as Draft | null)?.at ?? 0; } catch { /* not readable: goes */ }
      if (!key.startsWith(`${PREFIX}${userId}:`) || now - at > KEEP_MS) store.removeItem(key);
    }
  } catch { /* storage is switched off */ }
}
