import { useEffect, useRef, useState } from 'react';
import { Link, Navigate, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faArrowRightFromBracket, faChevronDown } from '@fortawesome/free-solid-svg-icons';
import logo from '../assets/topmed-logo.svg';
import { SyncBadge } from './SyncBadge';
import { ProjectBar } from './ProjectBar';
import { ErrorPanel } from './ErrorPanel';
import { useProjects } from '../store/useProjects';
import { useAuth } from '../store/useAuth';
import { useCatalog } from '../store/useCatalog';
import { useSync, startSyncTriggers } from '../services/syncEngine';
import { startPullTriggers } from '../services/pull';
import { API_URL } from '../services/api';
import { paths } from '../app/navigation';
import { ask } from '../lib/confirm';
import { useSyncToasts } from '../hooks/useSyncToasts';

const link = (on: boolean) => `rounded-full px-3.5 py-1.5 text-sm font-medium ${on ? 'bg-surface text-ink' : 'text-muted hover:bg-surface hover:text-ink'}`;

export function AppShell() {
  const load = useProjects(s => s.load);
  const { token, email, name, logout } = useAuth();
  const go = useNavigate();
  const loc = useLocation();
  const catalog = useCatalog();
  useSyncToasts();
  useEffect(() => { void load(); }, [load]);
  useEffect(() => { if (token || !API_URL) void useCatalog.getState().load(); }, [token]);
  useEffect(() => (token ? startSyncTriggers() : undefined), [token]);
  useEffect(() => (token ? startPullTriggers() : undefined), [token]);
  useEffect(() => {
    const flush = () => { if (document.visibilityState === 'hidden') void useProjects.getState().flush(); };
    const warn = (e: BeforeUnloadEvent) => {
      const s = useProjects.getState().save;
      if (s === 'saving' || s === 'failed' || useSync.getState().pending > 0) e.preventDefault();   // this one is the browser's own prompt and cannot be restyled
    };
    document.addEventListener('visibilitychange', flush);
    window.addEventListener('beforeunload', warn);
    return () => { document.removeEventListener('visibilitychange', flush); window.removeEventListener('beforeunload', warn); };
  }, []);

  if (API_URL && !token) return <Navigate to={paths.login()} replace state={{ from: loc.pathname }} />;

  const signOut = async () => {
    const waiting = useSync.getState().pending;
    if (waiting > 0 && !(await ask({ title: 'Sign out?', danger: true, confirmLabel: 'Sign out anyway',
      message: `${waiting} interview${waiting > 1 ? 's have' : ' has'} not reached the server yet. They stay on this device and are sent the next time you sign in on it.` }))) return;
    logout(); go(paths.login(), { replace: true });
  };
  const home = loc.pathname === '/' || loc.pathname.startsWith('/p/');
  return (
    <>
      <header className="no-print sticky top-0 z-20 flex h-14 items-center gap-2 border-b border-line bg-white px-7">
        <Link to={paths.projects()} aria-label="TopMed home" className="mr-3 flex-none"><img src={logo} alt="TopMed" className="h-8" /></Link>
        <nav aria-label="Main" className="flex items-center gap-1">
          <Link to={paths.projects()} aria-current={home ? 'page' : undefined} className={link(home)}>Home</Link>
          {API_URL && <Link to="/control" aria-current={loc.pathname === '/control' ? 'page' : undefined} className={link(loc.pathname === '/control')}>Vendors</Link>}
          <Link to="/help" aria-current={loc.pathname === '/help' ? 'page' : undefined} className={link(loc.pathname === '/help')}>Help</Link>
        </nav>
        <span className="flex-1" />
        <SyncBadge />
        {API_URL && <UserMenu email={email} name={name} onSignOut={() => void signOut()} />}
      </header>
      <ProjectBar />
      {catalog.status === 'ready' ? <Outlet /> : catalog.status === 'error' ? (
        <main className="mx-auto max-w-2xl px-7 py-8">
          <ErrorPanel title="Could not load the function list" code={catalog.code}>
            <p>{catalog.message}</p>
            <button type="button" onClick={() => void useCatalog.getState().load()} className="mt-3 font-semibold text-brand underline">Try again</button>
            <Link to="/help" className="ml-4 font-semibold text-brand underline">What does this code mean?</Link>
          </ErrorPanel>
        </main>
      ) : <p className="p-8 text-muted">Loading the function list…</p>}
    </>
  );
}

/** The signed-in person: one small button that opens a menu with their email and Sign out. */
function UserMenu({ email, name, onSignOut }: { email: string; name: string; onSignOut: () => void }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => { if (box.current && !box.current.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', away); document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', away); document.removeEventListener('keydown', esc); };
  }, [open]);
  const initial = (name || email || '?').trim().charAt(0).toUpperCase();
  return (
    <div ref={box} className="relative">
      <button type="button" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(o => !o)} className="flex items-center gap-2 rounded-full border border-line py-1 pl-1 pr-3 hover:bg-surface">
        <span className="flex h-7 w-7 items-center justify-center rounded-full bg-ink text-sm font-semibold text-white">{initial}</span>
        <FontAwesomeIcon icon={faChevronDown} className="text-xs text-muted" />
      </button>
      {open && (
        <div role="menu" className="tm-fade absolute right-0 top-11 z-30 w-64 rounded-2xl border border-line bg-white p-2 shadow-lg">
          <div className="px-3 py-2"><p className="truncate font-medium">{name || email}</p><p className="truncate text-sm text-muted">{email}</p></div>
          <button type="button" role="menuitem" onClick={() => { setOpen(false); onSignOut(); }} className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-sm font-medium hover:bg-surface"><FontAwesomeIcon icon={faArrowRightFromBracket} />Sign out</button>
        </div>
      )}
    </div>
  );
}
