import { create } from 'zustand';

/** Our own confirmation dialog (see components/ConfirmHost.tsx). Replaces the browser's "localhost says…" box. */
export interface ConfirmRequest { title: string; message: string; confirmLabel?: string; danger?: boolean; resolve: (ok: boolean) => void }
export const useConfirmStore = create<{ req: ConfirmRequest | null }>()(() => ({ req: null }));

export function ask(o: Omit<ConfirmRequest, 'resolve'>): Promise<boolean> {
  useConfirmStore.getState().req?.resolve(false);                      // a new question cancels an unanswered older one
  return new Promise<boolean>(resolve => useConfirmStore.setState({ req: { ...o, resolve } }));
}
