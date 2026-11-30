import { db } from './db';
import { URLS_KEY, useSync } from './syncEngine';
import { useProjects } from '../store/useProjects';

/** Removes one interview from THIS device only (database, unsent queue, remembered sheet link). */
export async function removeLocalProject(id: string): Promise<void> {
  await db.transaction('rw', db.projects, db.outbox, async () => { await db.projects.delete(id); await db.outbox.delete(id); });
  const urls = { ...useSync.getState().sheetUrls }; delete urls[id];
  try { localStorage.setItem(URLS_KEY, JSON.stringify(urls)); } catch { /* storage blocked */ }
  useSync.setState(s => ({ sheetUrls: urls, conflicts: s.conflicts.filter(x => x !== id), orphans: s.orphans.filter(x => x !== id) }));
  await useProjects.getState().load();
}
