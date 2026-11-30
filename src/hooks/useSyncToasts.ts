import { useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { paths } from '../app/navigation';
import { runSync, useSync } from '../services/syncEngine';
import { useAuth } from '../store/useAuth';

/** Warnings about syncing are toasts: they appear when the situation changes and go away when it is fixed. */
export function useSyncToasts() {
  const nav = useNavigate();
  const state = useSync(s => s.state);
  const message = useSync(s => s.message);
  const expired = useAuth(s => s.expired);
  const conflicts = useSync(s => s.conflicts);
  const conflictKey = conflicts.join(',');
  const prev = useRef('');
  useEffect(() => {
    const key = expired || state === 'auth' ? 'auth' : state === 'error' ? `error:${message}` : state;
    if (key === prev.current) return;
    const was = prev.current; prev.current = key;
    if (key === 'auth') toast.warning('Your session has ended', { id: 'sync', duration: Infinity,
      description: 'Sign in again to send your work to the server. Everything is saved on this device.',
      action: { label: 'Sign in again', onClick: () => { useAuth.getState().logout(); nav(paths.login()); } } });
    else if (key.startsWith('error:')) toast.warning('Your work is not reaching the server', { id: 'sync', duration: Infinity,
      description: `${message ?? ''} Nothing is lost: everything is saved on this device.`,
      action: { label: 'Retry now', onClick: () => void runSync(true) } });
    else if (key === 'offline') toast.warning('You are offline', { id: 'sync', duration: 8000, description: 'Keep working. Everything is saved on this device and is sent when the connection returns.' });
    else if (key === 'synced') {
      toast.dismiss('sync');
      if (was === 'offline' || was.startsWith('error') || was === 'auth') toast.success('Everything is saved and synced', { id: 'synced', duration: 3500 });
    }
  }, [state, message, expired, nav]);
  useEffect(() => {
    if (!conflictKey) { toast.dismiss('conflict'); return; }
    const first = conflictKey.split(',')[0];
    toast.warning(conflictKey.includes(',') ? 'Interviews changed on another device' : 'An interview changed on another device', { id: 'conflict', duration: Infinity,
      description: 'Nothing was overwritten. Choose which version to keep.', action: { label: 'Resolve', onClick: () => nav(`/p/${first}/conflict`) } });
  }, [conflictKey, nav]);
}
