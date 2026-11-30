import { useNavigate } from 'react-router-dom';
import { useProjects } from '../store/useProjects';
import { runSync, useSync } from '../services/syncEngine';
import { paths } from '../app/navigation';

type Look = { dot: string; text: string; hint: string; act?: 'retry' | 'login' };

export function SyncBadge() {
  const save = useProjects(s => s.save);
  const { state, pending, message } = useSync();
  const nav = useNavigate();

  let l: Look;
  if (save === 'failed') l = { dot: 'bg-brand', text: 'Not saved – storage is blocked', hint: 'The browser refused to store your work. Do not close this page.' };
  else if (save === 'saving') l = { dot: 'bg-amber-500', text: 'Saving…', hint: '' };
  else if (state === 'disabled') l = { dot: 'bg-green-600', text: 'Saved on this device', hint: 'Server sync is not configured.' };
  else if (state === 'synced') l = { dot: 'bg-green-600', text: 'Saved and synced', hint: 'Everything is on the server.' };
  else if (state === 'offline') l = { dot: 'bg-brand', text: 'Offline – saved on this device', hint: 'It will upload automatically when the connection returns. Click to try now.', act: 'retry' };
  else if (state === 'auth') l = { dot: 'bg-amber-500', text: 'Sign in to sync', hint: message ?? 'Your work is saved on this device.', act: 'login' };
  else if (state === 'error') l = { dot: 'bg-brand', text: 'Sync problem – saved on this device', hint: `${message ?? ''} Click to try again.`, act: 'retry' };
  else l = { dot: 'bg-amber-500', text: `Saved on this device · ${pending > 1 ? pending + ' waiting' : 'syncing'}`, hint: 'Uploading to the server.', act: 'retry' };

  const click = () => { if (l.act === 'retry') void runSync(true); else if (l.act === 'login') nav(paths.login(), { state: { from: location.hash.slice(1) || '/' } }); };
  return (
    <button type="button" onClick={click} disabled={!l.act} title={l.hint} role="status" aria-live="polite"
      className="inline-flex items-center gap-2 rounded-full bg-surface px-3.5 py-1.5 text-sm font-medium disabled:cursor-default">
      <span className={`h-2.5 w-2.5 rounded-full ${l.dot}`} />{l.text}
    </button>
  );
}
