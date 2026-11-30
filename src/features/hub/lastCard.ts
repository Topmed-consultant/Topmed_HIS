/** Which part of a hospital was opened last (per device), so the hub can offer to continue there. Storage can be blocked: every access is guarded. */
export type Card = 'interview' | 'desk';
const key = (id: string) => `tm.card.${id}`;
export function rememberCard(id: string, card: Card): void { try { localStorage.setItem(key(id), card); } catch { /* storage blocked: only the hint is lost */ } }
export function lastCard(id: string): Card | null { try { const v = localStorage.getItem(key(id)); return v === 'interview' || v === 'desk' ? v : null; } catch { return null; } }
