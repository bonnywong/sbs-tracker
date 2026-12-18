/* Local-first storage: the whole state lives in IndexedDB on this device. */
import { get, set } from 'idb-keyval';
import { defaults, migrate, type State } from './core/logic';

const KEY = 'sbs-state';
export async function load(): Promise<State> {
  let raw: unknown = null;
  try { raw = await get(KEY); } catch { /* private mode etc. */ }
  try { navigator.storage?.persist?.(); } catch { /* optional */ }
  return migrate(raw || defaults());
}
let writing = false, queued: State | null = null;
/** Coalesces writes; resolves true when the latest state is on disk. */
export async function persist(S: State, done: (ok: boolean) => void) {
  if (writing) { queued = S; return; }
  writing = true;
  try { await set(KEY, JSON.parse(JSON.stringify(S))); done(true); } catch { done(false); }
  writing = false;
  if (queued) { const q = queued; queued = null; persist(q, done); }
}
/** Keeps the previous state before an import or reset, so a mistake can be undone. */
export async function keepBackup(S: State) { try { await set('sbs-backup', { at: Date.now(), state: JSON.parse(JSON.stringify(S)) }); } catch { /* ignore */ } }
export async function readBackup(): Promise<{ at: number; state: unknown } | null> { try { return (await get('sbs-backup')) || null; } catch { return null; } }
