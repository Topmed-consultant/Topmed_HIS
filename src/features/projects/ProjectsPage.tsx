import { hospitalLive, type Control } from '../../services/control';
import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faBoxArchive, faChevronRight, faPlus, faRotate, faRotateLeft, faTrash } from '@fortawesome/free-solid-svg-icons';
import { toast } from 'sonner';
import receptionImg from '../../assets/reception.webp';
import { ErrorPanel } from '../../components/ErrorPanel';
import { statusChips, type Tone } from '../../services/projectStatus';
import { api, ApiError, API_URL } from '../../services/api';
import { removeLocalProject } from '../../services/localProjects';
import { isArchived, projectLabel, setArchived, type Project } from '../../services/projectModel';
import { pullProjects } from '../../services/pull';
import { runSync, useSync } from '../../services/syncEngine';
import { db } from '../../services/db';
import { useAuth } from '../../store/useAuth';
import { useProjects } from '../../store/useProjects';
import { getInterviewer } from '../../lib/prefs';
import { ask } from '../../lib/confirm';

type Err = { code: string; message: string };
const when = (iso: string) => new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
const TONE: Record<Tone, string> = { neutral: 'bg-surface text-muted', info: 'bg-blue-50 text-blue-800', ok: 'bg-green-100 text-green-800', warn: 'bg-amber-100 text-amber-800' };
const iconBtn = 'rounded-xl border border-line px-3 py-2 text-sm font-medium hover:bg-surface';

export default function ProjectsPage() {
  const projects = useProjects(s => s.projects);
  const loaded = useProjects(s => s.loaded);
  const create = useProjects(s => s.create);
  const update = useProjects(s => s.update);
  const email = useAuth(s => s.email);
  const token = useAuth(s => s.token) ?? '';
  const conflicts = useSync(s => s.conflicts);
  const orphans = useSync(s => s.orphans);
  const nav = useNavigate();
  const [tab, setTab] = useState<'active' | 'archived'>('active');
  const [error, setError] = useState<Err | null>(null);
  const [control, setControl] = useState<Control | null>(null);
  useEffect(() => {                                                    // which hospital is open to vendors now, and how many submitted (online only; Home works without it)
    if (!API_URL || !token) return;
    api<Control>('getControl', {}, token).then(setControl)
      .catch(() => undefined);
  }, [token]);

  const active = projects.filter(p => !isArchived(p)), archived = projects.filter(isArchived), shown = tab === 'active' ? active : archived;
  const start = async () => { const p = await create(email || getInterviewer()); nav(`/p/${p.id}/setup`); };
  const refresh = async () => {
    try { const r = await pullProjects(); const n = r.added + r.updated; toast[n ? 'success' : 'info'](n ? `Brought ${n} interview${n > 1 ? 's' : ''} from other devices.` : 'Everything on this device is up to date.', { id: 'refresh' }); }
    catch { toast.warning('Could not reach the server. What is on this device is unchanged.', { id: 'refresh' }); }
  };
  const archive = async (p: Project) => {
    if (!(await ask({ title: `Archive ${projectLabel(p)}?`, confirmLabel: 'Archive', message: 'It leaves the list but nothing is deleted. Restore it any time from the Archived tab.' }))) return;
    update(p.id, q => setArchived(q, true)); toast.success('Archived. You will find it under “Archived”.');
  };
  const restore = (p: Project) => { update(p.id, q => setArchived(q, false)); toast.success('Restored to the active list.'); };
  const remove = async (p: Project) => {
    const ok = await ask({ title: `Delete ${projectLabel(p)} permanently?`, danger: true, confirmLabel: 'Delete',
      message: API_URL ? 'It disappears from the list on every device. Its Google Sheet (with the vendors’ answers) moves to the Drive bin, where it can be recovered for 30 days.' : 'There is no server copy in this setup, so this deletes it for good.' });
    if (!ok) return;
    setError(null);
    try {
      if (API_URL) {
        await useProjects.getState().flush(); await runSync(true);                               // the server only deletes what it already knows is archived
        if (await db.outbox.get(p.id)) { setError({ code: 'E-NET-01', message: 'The archive has not reached the server yet. Check the connection and try again.' }); return; }
        await api('deleteProject', { projectId: p.id }, token);
      }
      await removeLocalProject(p.id); toast.success('Deleted.');
    } catch (e) { setError(e instanceof ApiError ? { code: e.code, message: e.message } : { code: 'E-UNKNOWN', message: 'Something went wrong. Try again.' }); }
  };
  const dropLocal = async (p: Project) => {
    if (await ask({ title: 'Remove from this device?', danger: true, confirmLabel: 'Remove', message: `${projectLabel(p)} is no longer on the server. Removing it deletes the copy on this device.` })) { await removeLocalProject(p.id); toast.success('Removed from this device.'); }
  };

  return (
    <main className="mx-auto max-w-5xl px-7 py-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div><h1 className="text-3xl font-semibold">Hospital interviews</h1><div className="mt-2 h-1 w-16 rounded bg-brand" /></div>
        <div className="flex gap-3">
          {API_URL && <button type="button" onClick={() => void refresh()} className="rounded-xl border border-line px-4 py-3 font-medium hover:bg-surface"><FontAwesomeIcon icon={faRotate} className="mr-2" />Refresh from server</button>}
          <button type="button" onClick={() => void start()} className="rounded-xl bg-brand px-5 py-3 font-semibold text-white hover:bg-brand-dark"><FontAwesomeIcon icon={faPlus} className="mr-2" />New interview</button>
        </div>
      </div>
      {error && <div className="mt-5"><ErrorPanel title="Could not complete this" code={error.code}><p>{error.message}</p></ErrorPanel></div>}

      <div role="tablist" className="mt-6 inline-flex overflow-hidden rounded-xl border border-line bg-white">
        {([['active', `Active (${active.length})`], ['archived', `Archived (${archived.length})`]] as const).map(([k, label]) => (
          <button key={k} role="tab" type="button" aria-selected={tab === k} onClick={() => setTab(k)} className={`px-5 py-2.5 text-sm font-medium ${tab === k ? 'bg-ink text-white' : 'hover:bg-surface'}`}>{label}</button>))}
      </div>

      <section className="mt-4 rounded-card border border-line bg-white p-2">
        {!loaded && <p className="p-6 text-muted">Loading…</p>}
        {loaded && shown.length === 0 && (
          <div className="p-10 text-center">
            {tab === 'active' && <img src={receptionImg} alt="" loading="lazy" decoding="async" className="mx-auto mb-6 h-40 w-full max-w-xl rounded-2xl object-cover object-right" />}
            <p className="text-lg font-medium">{tab === 'active' ? 'No interviews yet' : 'Nothing archived'}</p>
            <p className="mt-1 text-muted">{tab === 'active' ? 'Start a new interview to record a hospital’s requirements, department by department.' : 'Archived hospitals appear here. They are hidden from Home but nothing is deleted.'}</p>
          </div>)}
        {shown.map(p => (
          <div key={p.id} className="flex flex-wrap items-center gap-3 rounded-2xl p-4 hover:bg-surface">
            <Link to={`/p/${p.id}`} className="flex min-w-0 flex-1 items-center gap-4">
              <div className="min-w-0 flex-1">
                <p className="truncate text-lg font-semibold">{projectLabel(p)}
                  {orphans.includes(p.id) && <span className="ml-3 rounded-full bg-amber-100 px-3 py-0.5 text-sm font-medium text-amber-800">No longer on the server</span>}</p>
                <p className="text-sm text-muted">Updated {when(p.updatedAt)} · {p.interviewer || 'No interviewer'}</p>
              </div>
              <span className="flex flex-wrap justify-end gap-1.5">
                {statusChips(p, hospitalLive(control, p.id).published ? hospitalLive(control, p.id) : undefined).map(c => <span key={c.label} className={`rounded-full px-3 py-1 text-xs font-medium ${TONE[c.tone]}`}>{c.label}</span>)}
              </span>
              <FontAwesomeIcon icon={faChevronRight} className="text-muted" />
            </Link>
            <div className="flex flex-wrap gap-2">
              {conflicts.includes(p.id) && <Link to={`/p/${p.id}/conflict`} className="rounded-xl bg-amber-100 px-3 py-2 text-sm font-semibold text-amber-900">Changed on another device · Resolve</Link>}
              {orphans.includes(p.id) && <button type="button" className={iconBtn} onClick={() => void dropLocal(p)}>Remove from this device</button>}
              {tab === 'active'
                ? <button type="button" className={iconBtn} aria-label={`Archive ${projectLabel(p)}`} onClick={() => void archive(p)}><FontAwesomeIcon icon={faBoxArchive} className="mr-2" />Archive</button>
                : (<>
                    <button type="button" className={iconBtn} onClick={() => restore(p)}><FontAwesomeIcon icon={faRotateLeft} className="mr-2" />Restore</button>
                    <button type="button" className={`${iconBtn} text-brand`} onClick={() => void remove(p)}><FontAwesomeIcon icon={faTrash} className="mr-2" />Delete</button>
                  </>)}
            </div>
          </div>))}
      </section>
    </main>
  );
}
