import { normalizeProject } from './projectModel';
import { api, API_URL } from './api';
import { db } from './db';
import type { Project } from './projectModel';
import { URLS_KEY, useSync } from './syncEngine';
import { useAuth } from '../store/useAuth';
import { useProjects } from '../store/useProjects';

interface Listed { id: string; hospital: string; url: string; updatedAt: string }
let pulling = false, lastPull = 0;

/**
 * Brings interviews started on another device onto this one. It never overwrites unsent local work:
 * if this device has changes waiting AND the server has a newer copy, the project is flagged instead (see `conflicts`).
 */
export async function pullProjects(): Promise<{ added: number; updated: number; conflicts: number }> {
  const none = { added: 0, updated: 0, conflicts: 0 };
  const token = useAuth.getState().token;
  if (!API_URL || !token || pulling || useProjects.getState().save === 'saving') return none;
  pulling = true;
  try {
    const { projects } = await api<{ projects: Listed[] }>('listProjects', {}, token);
    const known = useSync.getState().sheetUrls, urls = { ...known }, listed = new Set(projects.map(x => x.id)), orphans: string[] = [];
    // Synced before but gone from the server: it was deleted elsewhere. We never delete local work on our own, we only say so.
    for (const lp of await db.projects.toArray()) if (known[lp.id] && !listed.has(lp.id) && !(await db.outbox.get(lp.id))) orphans.push(lp.id);
    let added = 0, updated = 0; const conflicts: string[] = [];
    for (const item of projects) {
      if (item.url) urls[item.id] = item.url;
      const local = await db.projects.get(item.id);
      if (local && Date.parse(item.updatedAt) <= Date.parse(local.updatedAt)) continue;
      if (local && (await db.outbox.get(item.id))) { conflicts.push(item.id); continue; }
      const { project } = await api<{ project: Project }>('getProject', { projectId: item.id }, token);
      await db.projects.put(normalizeProject(project));                           // straight into the database: nothing to send back
      local ? updated++ : added++;
    }
    try { localStorage.setItem(URLS_KEY, JSON.stringify(urls)); } catch { /* storage blocked */ }
    useSync.setState({ sheetUrls: urls, conflicts, orphans });
    if (added || updated) await useProjects.getState().load();
    lastPull = Date.now();
    return { added, updated, conflicts: conflicts.length };
  } finally { pulling = false; }
}

/** Pull on start, when the connection returns, when the tab is opened again, and every 5 minutes. */
export function startPullTriggers(): () => void {
  if (!API_URL) return () => {};
  const go = () => { void pullProjects().catch(() => undefined); };
  const onVisible = () => { if (document.visibilityState === 'visible' && Date.now() - lastPull > 60_000) go(); };
  const every = setInterval(go, 300_000);
  window.addEventListener('online', go); document.addEventListener('visibilitychange', onVisible);
  go();
  return () => { clearInterval(every); window.removeEventListener('online', go); document.removeEventListener('visibilitychange', onVisible); };
}
