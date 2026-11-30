import { create } from 'zustand';
import { api, ApiError } from './api';
import { db } from './db';
import { useVendor } from '../store/useVendor';
import type { Answer } from './types';
import type { LocalAnswers, VendorDept, VendorDraft, VendorReceipt } from './vendorTypes';

type Phase = 'loading' | 'waiting' | 'choose' | 'request' | 'error';
/** One hospital as the vendor sees it: a code and the vendor's own progress. Never a name. */
export interface HospitalEntry { code: string; publicationId: string; state: 'open' | 'closed'; items: number; status: 'not-started' | 'draft' | 'submitted'; answered: number; submittedAt: string }
type SyncState = 'saved-local' | 'syncing' | 'synced' | 'offline' | 'error';
interface Session {
  phase: Phase; code: string | null; hospitals: HospitalEntry[]; closed: boolean; publicationId: string | null; departments: VendorDept[]; answers: LocalAnswers;
  status: 'draft' | 'submitted'; receipt: VendorReceipt | null; sync: SyncState; message: string | null; dirty: boolean;
  load: () => Promise<void>; poll: () => Promise<void>; pick: (code: string) => Promise<void>; leave: () => void;
  setAnswer: (id: string, a: Answer) => void; setComment: (id: string, c: string) => void;
  retrySync: () => Promise<void>; submit: () => Promise<boolean>; reset: () => void;
}
interface ServerRequest {
  waiting: boolean; code?: string; closed?: boolean; publicationId?: string; departments?: VendorDept[]; total?: number;
  answers?: Record<string, { answer: Answer; comment: string }>; status?: 'draft' | 'submitted'; receiptId?: string; submittedAt?: string;
}
const LAST = 'tm.vendor.last';
let rev = 0;                                                 // counts local edits, so a save never marks newer edits as "sent"
let saveTimer: ReturnType<typeof setTimeout> | undefined, syncTimer: ReturnType<typeof setTimeout> | undefined;
const fail = (e: unknown) => (e instanceof ApiError ? { code: e.code, message: `${e.message} (${e.code})` } : { code: 'E-UNKNOWN', message: 'Something went wrong. Your answers are safe on this device.' });
const answeredList = (a: LocalAnswers) => Object.entries(a).filter(([, v]) => v.answer).map(([id, v]) => ({ id, answer: v.answer, comment: v.comment }));

export const useVendorSession = create<Session>()((set, get) => {
  const key = (code: string, pub: string) => `${useVendor.getState().vendorId}:${code}:${pub}`;
  const persist = () => {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      const s = get(); if (!s.publicationId || !s.code) return;
      const d: VendorDraft = { key: key(s.code ?? '', s.publicationId), publicationId: s.publicationId, departments: s.departments, answers: s.answers, status: s.status, receipt: s.receipt, dirty: s.dirty, updatedAt: new Date().toISOString() };
      void db.vendorDrafts.put(d).catch(() => set({ sync: 'error', message: 'This browser refused to store your answers. Do not close this page.' }));
    }, 300);
  };
  const handle = (e: unknown) => {
    const f = fail(e);
    if (f.code === 'E-AUTH-01') { useVendor.getState().logout(); return; }
    if (f.code === 'E-NET-01') set({ sync: 'offline', message: f.message });
    else if (f.code === 'E-VND-06') { set({ closed: true, sync: 'synced', message: f.message }); }
    else if (f.code === 'E-VND-02') set({ phase: 'waiting', code: null, message: f.message });
    else set({ sync: 'error', message: f.message });
  };
  const pushDraft = async () => {
    const s = get(), token = useVendor.getState().token;
    if (!s.dirty || !s.publicationId || !s.code || s.status === 'submitted' || s.closed) return;
    const sent = rev; set({ sync: 'syncing' });
    try {
      await api('vendorSave', { code: s.code, publicationId: s.publicationId, answers: answeredList(s.answers) }, token);
      set({ dirty: rev !== sent, sync: rev === sent ? 'synced' : 'syncing', message: null }); persist();
      if (rev !== sent) { clearTimeout(syncTimer); syncTimer = setTimeout(() => void pushDraft(), 1500); }
    } catch (e) { handle(e); }
  };
  const touch = () => {
    rev++; set({ dirty: true, sync: 'saved-local' }); persist();
    clearTimeout(syncTimer); syncTimer = setTimeout(() => void pushDraft(), 4000);
  };
  return {
    phase: 'loading', code: null, hospitals: [], closed: false, publicationId: null, departments: [], answers: {}, status: 'draft', receipt: null, sync: 'saved-local', message: null, dirty: false,

    load: async () => {
      const token = useVendor.getState().token;
      try {
        let code = get().code;
        if (!code) {                                                   // which hospital? The vendor picks a code from the list (or types one)
          const list = (await api<{ hospitals: HospitalEntry[] }>('vendorHospitals', {}, token)).hospitals;
          if (list.length === 0) { set({ phase: 'waiting', hospitals: [], code: null, publicationId: null, message: null }); return; }
          const one = list.length === 1 ? list[0] : null;                // one code: open it; several: the vendor chooses
          if (!one) { set({ phase: 'choose', hospitals: list, publicationId: null, message: null }); return; }
          code = one.code; set({ hospitals: list });
        }
        const r = await api<ServerRequest>('vendorRequest', { code }, token);
        if (r.waiting || !r.publicationId) { set({ phase: 'waiting', code: null, publicationId: null, message: null }); return; }
        const local = await db.vendorDrafts.get(key(code, r.publicationId)).catch(() => undefined);
        const server: LocalAnswers = {};
        for (const [id, v] of Object.entries(r.answers ?? {})) server[id] = { answer: v.answer, comment: v.comment };
        const keepLocal = !!local?.dirty && r.status !== 'submitted' && !r.closed;       // unsent local edits win over the server copy
        set({
          phase: 'request', code, closed: !!r.closed, publicationId: r.publicationId, departments: r.departments ?? [], answers: keepLocal ? local!.answers : server,
          status: r.status ?? 'draft', dirty: keepLocal, sync: keepLocal ? 'saved-local' : 'synced', message: null,
          receipt: r.status === 'submitted' ? { receiptId: r.receiptId ?? '', answered: Object.keys(server).length, total: r.total ?? 0, submittedAt: r.submittedAt ?? '' } : null,
        });
        try { localStorage.setItem(LAST, `${code}:${r.publicationId}`); } catch { /* ignore */ }
        persist();
        if (keepLocal) void pushDraft();
      } catch (e) {
        const f = fail(e);
        if (f.code === 'E-AUTH-01') { useVendor.getState().logout(); return; }
        if (f.code === 'E-VND-07') { set({ code: null }); await get().load(); set({ message: f.message }); return; }
        // Offline: reopen what is already on this device so the vendor can keep working.
        let last = ''; try { last = localStorage.getItem(LAST) ?? ''; } catch { /* ignore */ }
        const [lc, lp] = last.split(':'), local = lc && lp ? await db.vendorDrafts.get(key(lc, lp)).catch(() => undefined) : undefined;
        if (f.code === 'E-NET-01' && local) set({ phase: 'request', code: lc, publicationId: local.publicationId, departments: local.departments, answers: local.answers, status: local.status, receipt: local.receipt, dirty: local.dirty, sync: 'offline', message: f.message });
        else set({ phase: 'error', message: f.message });
      }
    },
    /** The vendor chose (or typed) a hospital code. A wrong or foreign code is refused by the server with E-VND-07. */
    pick: async code => {
      const c = code.trim().toUpperCase();
      set({ code: c, phase: 'loading', message: null });
      await get().load();
    },
    leave: () => { clearTimeout(syncTimer); set({ code: null, phase: 'loading', publicationId: null, message: null }); void get().load(); },
    poll: async () => {
      try {
        const r = await api<{ hospitals: { code: string; publicationId: string; state: 'open' | 'closed' }[] }>('vendorPoll', {}, useVendor.getState().token);
        const s = get(), cur = r.hospitals.find(h => h.code === s.code);
        if (s.phase === 'request') { if (!cur || cur.publicationId !== s.publicationId || (cur.state === 'closed') !== s.closed) await get().load(); }
        else if (s.phase === 'waiting' ? r.hospitals.length > 0 : r.hospitals.map(h => h.code).sort().join() !== s.hospitals.map(h => h.code).sort().join()) await get().load();
      } catch (e) { if (fail(e).code === 'E-AUTH-01') useVendor.getState().logout(); else if (get().phase === 'request') set({ sync: 'offline' }); }
    },
    setAnswer: (id, a) => { set(s => ({ answers: { ...s.answers, [id]: { answer: a, comment: s.answers[id]?.comment ?? '' } } })); touch(); },
    setComment: (id, c) => { set(s => ({ answers: { ...s.answers, [id]: { answer: s.answers[id]?.answer ?? null, comment: c } } })); touch(); },
    retrySync: async () => { await pushDraft(); },
    submit: async () => {
      const s = get(); if (!s.publicationId || !s.code || s.closed) return false;
      clearTimeout(syncTimer); set({ sync: 'syncing', message: null });
      try {
        const r = await api<VendorReceipt & { status: string }>('vendorSubmit', { code: s.code, publicationId: s.publicationId, answers: answeredList(s.answers) }, useVendor.getState().token);
        set({ status: 'submitted', dirty: false, sync: 'synced', receipt: { receiptId: r.receiptId, answered: r.answered, total: r.total, submittedAt: r.submittedAt } });
        persist(); return true;
      } catch (e) { handle(e); return false; }
    },
    reset: () => { clearTimeout(saveTimer); clearTimeout(syncTimer); set({ phase: 'loading', code: null, hospitals: [], closed: false, publicationId: null, departments: [], answers: {}, status: 'draft', receipt: null, dirty: false, message: null }); },
  };
});
