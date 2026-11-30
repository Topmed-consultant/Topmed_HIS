import { create } from 'zustand';
import { api } from '../services/api';

const KEY = 'tm.vendor';
interface Saved { token: string; vendorId: string; vendorName: string; respondent: string }
interface VendorAuth extends Saved {
  login: (code: string, respondent: string) => Promise<void>; logout: () => void;
}
const read = (): Saved => { try { return { token: '', vendorId: '', vendorName: '', respondent: '', ...JSON.parse(localStorage.getItem(KEY) ?? '{}') }; } catch { return { token: '', vendorId: '', vendorName: '', respondent: '' }; } };
const write = (s: Saved | null) => { try { s ? localStorage.setItem(KEY, JSON.stringify(s)) : localStorage.removeItem(KEY); } catch { /* storage blocked */ } };

export const useVendor = create<VendorAuth>()((set) => ({
  ...read(),
  login: async (code, respondent) => {
    const r = await api<{ token: string; vendor: { id: string; name: string }; respondent: string }>('vendorLogin', { code, respondent });
    const s = { token: r.token, vendorId: r.vendor.id, vendorName: r.vendor.name, respondent: r.respondent };
    write(s); set(s);
  },
  logout: () => { write(null); set({ token: '', vendorId: '', vendorName: '', respondent: '' }); },
}));
