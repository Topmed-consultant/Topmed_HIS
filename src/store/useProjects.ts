import { create } from 'zustand';
import { toast } from 'sonner';
import { db, saveProject } from '../services/db';
import { newProject, normalizeProject, type Project } from '../services/projectModel';
import { changesLockedContent, isInterviewFinished, isLocked } from '../services/review';

export type SaveState = 'idle' | 'saving' | 'saved' | 'failed';
interface Store {
  projects: Project[]; loaded: boolean; save: SaveState;
  load: () => Promise<void>;
  create: (interviewer: string) => Promise<Project>;
  /** `force` is only for applying what the server decided (an admin reopened the review). `updatedAt` keeps the copy newer than the server's. */
  update: (id: string, fn: (p: Project) => Project, opts?: { force?: boolean; updatedAt?: string }) => void;
  flush: () => Promise<void>;
}
const timers = new Map<string, ReturnType<typeof setTimeout>>();

export const useProjects = create<Store>()((set, get) => {
  const run = async (id: string) => {
    clearTimeout(timers.get(id)); timers.delete(id);
    const p = get().projects.find(x => x.id === id);
    if (!p) return;
    try { await saveProject(p); set({ save: timers.size ? 'saving' : 'saved' }); }
    catch { set({ save: 'failed' }); }   // e.g. private mode or storage blocked: the UI shows a red badge
  };
  return {
    projects: [], loaded: false, save: 'idle',
    load: async () => {
      try { set({ projects: (await db.projects.orderBy('updatedAt').reverse().toArray()).map(normalizeProject), loaded: true }); }
      catch { set({ loaded: true, save: 'failed' }); }
    },
    create: async interviewer => {
      const p = newProject(interviewer);
      set(s => ({ projects: [p, ...s.projects], save: 'saving' }));
      try { await saveProject(p); set({ save: 'saved' }); } catch { set({ save: 'failed' }); }
      return p;
    },
    // Edits show instantly; the disk write is debounced by 300 ms.
    update: (id, fn, opts) => {
      const cur = get().projects.find(p => p.id === id);
      if (cur && !opts?.force && isLocked(cur)) {                      // approved = locked: the client's answers and the review cannot change until an admin reopens it
        const next = fn(cur);
        if (changesLockedContent(cur, next)) {
          toast.warning('This interview is approved and locked. An admin can reopen it from the Evaluation Desk.', { id: 'locked', duration: 6000 });
          return;
        }
      }
      if (cur && !opts?.force && !isLocked(cur) && isInterviewFinished(cur) && fn(cur).departments !== cur.departments) {   // finished = the client's answers are frozen
        toast.warning('The interview is finished, so the client’s answers cannot change. Correct them in Review & Approve, or ask an admin to reopen the interview.', { id: 'finished', duration: 7000 });
        return;
      }
      set(s => ({ projects: s.projects.map(p => (p.id === id ? { ...fn(p), updatedAt: opts?.updatedAt ?? new Date().toISOString() } : p)), save: 'saving' }));
      clearTimeout(timers.get(id));
      timers.set(id, setTimeout(() => void run(id), 300));
    },
    flush: async () => { await Promise.all([...timers.keys()].map(run)); },
  };
});
