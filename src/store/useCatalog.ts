import { create } from 'zustand';
import { api, ApiError, API_URL } from '../services/api';
import { setCatalog, type CatalogData } from '../services/catalog';
import { db } from '../services/db';
import { useAuth } from './useAuth';

type Status = 'idle' | 'loading' | 'ready' | 'error';
interface CatalogStore { status: Status; code: string; message: string; load: () => Promise<void> }
interface Reply { unchanged: boolean; version: string; functions?: CatalogData['functions']; scoring?: CatalogData['scoring'] }

/** Loads the function list after sign-in. A copy is kept on the device, so a laptop that is offline still opens the app. */
export const useCatalog = create<CatalogStore>()((set) => ({
  status: 'idle', code: '', message: '',
  load: async () => {
    set({ status: 'loading', code: '', message: '' });
    if (!API_URL) {                                                       // local development only: the files are never part of a production build
      if (import.meta.env.DEV) {
        const [f, s] = await Promise.all([import('../../data-private/functions.json'), import('../../data-private/scoring.json')]);
        setCatalog({ version: 'dev', functions: f.default as CatalogData['functions'], scoring: { priorityWeights: s.default.priorityWeights, answerScores: s.default.answerScores, departmentWeights: Object.fromEntries(s.default.departments.map(d => [d.name, d.weight])) } });
        set({ status: 'ready' });
      } else set({ status: 'error', code: 'E-CFG-01', message: 'The server address is not configured, so the function list cannot be loaded.' });
      return;
    }
    let cached: CatalogData | undefined;
    try { cached = (await db.meta.get('catalog'))?.value as CatalogData | undefined; } catch { /* storage blocked */ }
    if (cached) { setCatalog(cached); set({ status: 'ready' }); }
    try {
      const r = await api<Reply>('getCatalog', { ifVersion: cached?.version ?? '' }, useAuth.getState().token ?? undefined);
      if (!r.unchanged && r.functions && r.scoring) {
        const fresh: CatalogData = { version: r.version, functions: r.functions, scoring: r.scoring };
        setCatalog(fresh); try { await db.meta.put({ key: 'catalog', value: fresh }); } catch { /* storage blocked: still works this session */ }
      }
      set({ status: 'ready' });
    } catch (e) {
      if (cached) { if (e instanceof ApiError && e.code === 'E-AUTH-01') useAuth.getState().markExpired(); return; }   // offline or expired: keep working with the saved copy
      if (e instanceof ApiError && e.code === 'E-AUTH-01') {          // the session ended: send the person to sign-in instead of a dead-end screen
        set({ status: 'idle' });
        useAuth.getState().logout('Your session ended, so the function list could not be loaded. Sign in again. Your interviews are safe on this device.');
        return;
      }
      set({ status: 'error', code: e instanceof ApiError ? e.code : 'E-UNKNOWN', message: e instanceof ApiError ? e.message : 'Something went wrong while loading the function list.' });
    }
  },
}));
