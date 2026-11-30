import { create } from 'zustand';
import { api, ApiError, API_URL } from './api';
import { db } from './db';
import { countSyncItems } from './projectModel';
import { withdrawApproval, withdrawFinish } from './review';
import { toast } from 'sonner';
import { functionsOf, getScoring } from './catalog';
import { buildRequirementsWorkbook, buildWorkingCopySheets } from './requirementsExport';
import { useAuth } from '../store/useAuth';
import { useProjects } from '../store/useProjects';

export type SyncState = 'disabled' | 'synced' | 'pending' | 'offline' | 'auth' | 'error';
interface SyncStore { state: SyncState; pending: number; lastSyncedAt: string | null; message: string | null; sheetUrls: Record<string, string>; conflicts: string[]; orphans: string[] }
export const URLS_KEY = 'tm.sheetUrls';
const loadUrls = (): Record<string, string> => { try { return JSON.parse(localStorage.getItem(URLS_KEY) ?? '{}'); } catch { return {}; } };
export const useSync = create<SyncStore>()(() => ({ state: API_URL ? 'pending' : 'disabled', pending: 0, lastSyncedAt: null, message: null, sheetUrls: loadUrls(), conflicts: [], orphans: [] }));

interface Receipt { stale: boolean; receiptId: string; projectId: string; interviews: number; requirements: number; review: number; url: string }
const MAX_AUTO_ATTEMPTS = 5;
let running = false;
/** Fingerprint of the sheet layout last accepted by the server, per interview. The layout is only sent again when it changed. */
const sentLayout = new Map<string, string>();
const fp = (x: unknown): string => { const t = JSON.stringify(x); let h = 5381; for (let i = 0; i < t.length; i++) h = ((h * 33) ^ t.charCodeAt(i)) >>> 0; return `${t.length}:${h}`; };

async function pushOne(projectId: string, attempts: number, token: string) {
  const p = await db.projects.get(projectId);
  if (!p) { await db.outbox.delete(projectId); return; }
  let r: Receipt;
  try { // `view` is what the hospital's own Google Sheet shows: the CLEAN copy (client answers), then the WORKING copy and module weights.
    const view = [...buildRequirementsWorkbook(p, functionsOf, undefined, new Date(), 'Last updated').sheets, ...buildWorkingCopySheets(p, functionsOf, getScoring().departmentWeights)];
    const mark = fp(view), same = sentLayout.get(projectId) === mark;
    try { r = await api<Receipt>('syncProject', same ? { project: p, view: [], viewSame: true } : { project: p, view }, token); }
    catch (e) { if (same && e instanceof ApiError && e.code === 'E-SYNC-04') { sentLayout.delete(projectId); r = await api<Receipt>('syncProject', { project: p, view }, token); } else throw e; }
    sentLayout.set(projectId, mark); }
  catch (e) {
    sentLayout.delete(projectId);
    if (e instanceof ApiError && e.code === 'E-APR-01') {          // the server refused the approval: take it back here too, so the interview is not locked on this device only
      useProjects.getState().update(projectId, withdrawApproval, { force: true });
      toast.error(`${e.message} (${e.code})`, { id: 'approval-refused', duration: 12000 });
      await db.outbox.update(projectId, { attempts: 0, lastError: undefined });
      return;
    }
    if (e instanceof ApiError && e.code === 'E-FIN-01') {          // the server refused "interview finished": take it back here too
      useProjects.getState().update(projectId, withdrawFinish, { force: true });
      toast.error(`${e.message} (${e.code})`, { id: 'finish-refused', duration: 12000 });
      await db.outbox.update(projectId, { attempts: 0, lastError: undefined });
      return;
    }
    // Network and sign-in problems are not the project's fault, so they do not use up its retries.
    if (!(e instanceof ApiError && (e.code === 'E-NET-01' || e.code === 'E-AUTH-01'))) await db.outbox.update(projectId, { attempts: attempts + 1, lastError: e instanceof ApiError ? `${e.message} (${e.code})` : 'Unexpected error.' });
    throw e;
  }
  if (r.stale) {
    useSync.setState(s => ({ conflicts: s.conflicts.includes(projectId) ? s.conflicts : [...s.conflicts, projectId] }));
    const m = 'This interview was changed on another device. Nothing was overwritten. Open it from Home and press Resolve. (E-SYNC-02)'; await db.outbox.update(projectId, { attempts: MAX_AUTO_ATTEMPTS, lastError: m }); throw new ApiError('E-SYNC-02', m.replace(' (E-SYNC-02)', '')); }
  const want = countSyncItems(p);
  if (r.interviews !== want.interviews || r.requirements !== want.requirements || r.review !== want.review) {
    await db.outbox.update(projectId, { attempts: attempts + 1, lastError: 'The server received fewer items than were sent. (E-SYNC-03)' });
    throw new ApiError('E-SYNC-03', 'The server received fewer items than were sent. Your work is safe on this device and will be sent again.');
  }
  const urls = { ...useSync.getState().sheetUrls, [projectId]: r.url };
  useSync.setState({ sheetUrls: urls });
  try { localStorage.setItem(URLS_KEY, JSON.stringify(urls)); } catch { /* storage blocked */ }
  // Only forget it if nothing changed while it was travelling; otherwise the newer version stays queued.
  const now = await db.projects.get(projectId);
  if (now?.updatedAt === p.updatedAt) await db.outbox.delete(projectId);
}

/** Sends every queued project. `manual` ignores the retry limit (used by the "Retry" button). */
export async function runSync(manual = false): Promise<void> {
  if (!API_URL || running) return;
  const token = useAuth.getState().token;
  if (!token) { useSync.setState({ state: 'auth', message: null }); return; }
  running = true;
  try {
    await useProjects.getState().flush();                   // newest edits reach the disk first
    const all = await db.outbox.toArray();
    const items = manual ? all : all.filter(i => i.attempts < MAX_AUTO_ATTEMPTS);
    const paused = manual ? [] : all.filter(i => i.attempts >= MAX_AUTO_ATTEMPTS);
    for (const i of items) await pushOne(i.projectId, i.attempts, token);
    const left = await db.outbox.count();
    // Never hide a stuck interview: after repeated failures we stop retrying on our own, but we keep saying why.
    if (paused.length) {
      try { await api('ping', {}, token); }                                         // is it really the interview, or has the session ended?
      catch (e) { if (e instanceof ApiError && e.code === 'E-AUTH-01') { useAuth.getState().markExpired(); useSync.setState({ state: 'auth', pending: left, message: e.message }); return; } }
      useSync.setState({ state: 'error', pending: left, message: `${paused[0].lastError ?? 'The server rejected this interview.'} Sending is paused after repeated errors. Press Retry.` }); return; }
    useSync.setState({ state: left ? 'pending' : 'synced', pending: left, message: null, lastSyncedAt: left ? useSync.getState().lastSyncedAt : new Date().toISOString() });
  } catch (e) {
    const pending = await db.outbox.count().catch(() => 0);
    if (e instanceof ApiError && e.code === 'E-NET-01') useSync.setState({ state: 'offline', pending, message: e.message });
    else if (e instanceof ApiError && e.code === 'E-AUTH-01') { useAuth.getState().markExpired(); useSync.setState({ state: 'auth', pending, message: e.message }); }
    else useSync.setState({ state: 'error', pending, message: e instanceof ApiError ? `${e.message} (${e.code})` : 'Unexpected sync problem.' });
  } finally { running = false; }
}

/** Starts the triggers: after each save, when the connection returns, and every 30 seconds. Returns a cleanup function. */
export function startSyncTriggers(): () => void {
  if (!API_URL) return () => {};
  let t: ReturnType<typeof setTimeout> | undefined;
  const soon = () => { clearTimeout(t); t = setTimeout(() => void runSync(), 1500); };
  const unsub = useProjects.subscribe((s, prev) => {
    if (s.save === 'saving' && prev.save !== 'saving') useSync.setState(x => (x.state === 'synced' ? { state: 'pending' } : x));
    if (s.save === 'saved' && prev.save !== 'saved') soon();
  });
  const onOnline = () => void runSync(true);
  window.addEventListener('online', onOnline);
  const every = setInterval(() => void runSync(), 30_000);
  void runSync();
  return () => { unsub(); window.removeEventListener('online', onOnline); clearInterval(every); clearTimeout(t); };
}
