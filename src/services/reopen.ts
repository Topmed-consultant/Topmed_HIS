import { api } from './api';
import { normalizeProject, type Project, type Review } from './projectModel';
import { withServerReview } from './review';
import { useProjects } from '../store/useProjects';
import { URLS_KEY, useSync } from './syncEngine';
import { toast } from 'sonner';

/**
 * Asks the server to reopen an approved review (or, with scope 'interview', a finished interview) (admins only, a written reason is required) and applies what the server decided.
 * The server copies the whole Google Sheet into a NEW file ("<hospital> - updated vN") and the work continues there; the old file stays as it was.
 * The reason is kept in the review history.
 */
export async function reopenOnServer(project: Project, reason: string, token: string, scope: 'review' | 'interview' = 'review'): Promise<void> {
  const r = await api<{ review: Review; serverTime: string; url?: string; fileName?: string }>(scope === 'interview' ? 'reopenInterview' : 'reopenReview', { projectId: project.id, reason }, token);
  const stamp = new Date(Math.max(Date.now(), Date.parse(r.serverTime) + 1)).toISOString();     // never older than the server's copy
  useProjects.getState().update(project.id, p => withServerReview(p, normalizeProject({ ...p, review: r.review }).review), { force: true, updatedAt: stamp });
  if (r.url) {                                                                                      // the hospital's sheet is now the new file
    const urls = { ...useSync.getState().sheetUrls, [project.id]: r.url };
    useSync.setState({ sheetUrls: urls });
    try { localStorage.setItem(URLS_KEY, JSON.stringify(urls)); } catch { /* storage blocked */ }
    toast.success(`A new Google Sheet was created: ${r.fileName ?? 'updated version'}. The earlier file is unchanged.`, { id: 'reopen-file', duration: 9000 });
  }
}
