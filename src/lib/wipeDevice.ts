import { db } from '../services/db';

/** Removes everything this app stored on the device: interviews, drafts, saved sign-in, the function list. */
export async function wipeDevice(): Promise<void> {
  db.close();
  await new Promise<void>(resolve => { const r = indexedDB.deleteDatabase('topmed-his'); r.onsuccess = r.onerror = r.onblocked = () => resolve(); });
  try { localStorage.clear(); sessionStorage.clear(); } catch { /* storage blocked */ }
  window.location.hash = '#/';
  window.location.reload();
}
