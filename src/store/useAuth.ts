import { create } from 'zustand';
import { api } from '../services/api';

const KEY = 'tm.auth';
interface Saved { token: string; email: string; name: string; role?: 'admin' | 'staff' }
interface AuthState {
  token: string | null; email: string; name: string; role: 'admin' | 'staff'; expired: boolean; notice: string;
  login: (email: string, password: string) => Promise<void>;
  logout: (notice?: string) => void; markExpired: () => void;
}
const read = (): Saved | null => { try { return JSON.parse(localStorage.getItem(KEY) ?? 'null'); } catch { return null; } };
const write = (s: Saved | null) => { try { s ? localStorage.setItem(KEY, JSON.stringify(s)) : localStorage.removeItem(KEY); } catch { /* storage blocked */ } };

/** The token lives in this browser. An expired token never blocks work: the app is local-first, only syncing needs a fresh sign-in. */
export const useAuth = create<AuthState>()((set) => {
  const saved = read();
  return {
    token: saved?.token ?? null, email: saved?.email ?? '', name: saved?.name ?? '', role: saved?.role === 'admin' ? 'admin' : 'staff', expired: false, notice: '',
    login: async (email, password) => {
      const r = await api<{ user: Saved }>('login', { email, password });
      const role = r.user.role === 'admin' ? 'admin' : 'staff';
      write({ token: r.user.token, email: r.user.email, name: r.user.name, role });
      set({ token: r.user.token, email: r.user.email, name: r.user.name, role, expired: false, notice: '' });
    },
    logout: (notice = '') => { write(null); set({ token: null, email: '', name: '', role: 'staff', expired: false, notice }); },
    markExpired: () => set({ expired: true }),
  };
});
