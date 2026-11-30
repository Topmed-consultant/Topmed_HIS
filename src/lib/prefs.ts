// Small per-device preferences. Replaced by the signed-in TopMed account once the backend exists.
const KEY = 'tm.interviewer';
export const getInterviewer = (): string => { try { return localStorage.getItem(KEY) ?? ''; } catch { return ''; } };
export const setInterviewer = (v: string): void => { try { localStorage.setItem(KEY, v); } catch { /* storage blocked: ignore */ } };
