import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { toast } from 'sonner';
import { ErrorPanel } from '../../components/ErrorPanel';
import { ApiError } from '../../services/api';
import { fetchServerCopy, keepBoth, keepMyVersion, takeServerVersion, type ServerCopy } from '../../services/conflict';
import { departmentStats, projectLabel, type DepartmentStat } from '../../services/projectModel';
import { useProjects } from '../../store/useProjects';
import { ask } from '../../lib/confirm';

type Err = { code: string; message: string };
const toErr = (e: unknown): Err => (e instanceof ApiError ? { code: e.code, message: e.message } : { code: 'E-UNKNOWN', message: 'Something went wrong. Try again.' });
const when = (iso: string) => new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });

function Version({ title, updatedAt, note, stats }: { title: string; updatedAt: string; note?: string; stats: DepartmentStat[] }) {
  return (
    <section className="rounded-card border border-line bg-white p-6">
      <h2 className="text-xl font-semibold">{title}</h2>
      <p className="mb-3 text-sm text-muted">Last changed {when(updatedAt)}{note ? ` · ${note}` : ''}</p>
      {stats.length === 0 ? <p className="text-muted">No departments.</p> : stats.map(d => (
        <p key={d.department} className="flex flex-wrap items-center gap-2 border-t border-line py-2 text-sm">
          <b className="font-medium">{d.department}</b>
          <span className={`rounded-full px-2.5 py-0.5 ${d.status === 'saved' ? 'bg-green-100 text-green-800' : 'bg-surface text-muted'}`}>{d.status === 'saved' ? 'Saved' : 'Draft'}</span>
          <span className="text-muted">{d.answered} answered{d.added ? ` · ${d.added} added` : ''}{d.interviewee ? ` · ${d.interviewee}` : ''}</span>
        </p>))}
    </section>
  );
}

export default function ConflictPage() {
  const { id = '' } = useParams();
  const nav = useNavigate();
  const local = useProjects(s => s.projects.find(p => p.id === id));
  const [server, setServer] = useState<ServerCopy | null>(null);
  const [error, setError] = useState<Err | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { fetchServerCopy(id).then(setServer).catch(e => setError(toErr(e))); }, [id]);

  const run = async (job: () => Promise<unknown>, done: string) => {
    setBusy(true); setError(null);
    try { await job(); toast.success(done); nav('/'); } catch (e) { setError(toErr(e)); } finally { setBusy(false); }
  };
  if (!local) return <main className="mx-auto max-w-3xl px-7 py-8"><ErrorPanel title="This interview is not on this device" code="E-NOTFOUND"><Link to="/" className="font-semibold text-brand underline">Back to Home</Link></ErrorPanel></main>;

  const card = 'rounded-2xl border border-line bg-white p-5 text-start disabled:opacity-50';
  return (
    <main className="mx-auto max-w-5xl px-7 py-8">
      <h1 className="text-3xl font-semibold">Choose which version to keep</h1>
      <div className="mb-3 mt-2 h-1 w-16 rounded bg-brand" />
      <p className="mb-5 text-muted">{projectLabel(local)} was changed on this device and also on another device. Nothing has been overwritten. Pick one option; you can always choose “Keep both”.</p>
      {error && <ErrorPanel title="Could not complete this" code={error.code}><p>{error.message}</p></ErrorPanel>}
      {!server && !error && <p className="text-muted">Loading the server’s version…</p>}
      {server && (<>
        <div className="mb-5 grid gap-5 md:grid-cols-2">
          <Version title="On this device" updatedAt={local.updatedAt} stats={departmentStats(local)} />
          <Version title="On the server" updatedAt={server.project.updatedAt} note={`saved by ${server.syncedBy}`} stats={departmentStats(server.project)} />
        </div>
        <div className="grid gap-4 md:grid-cols-3">
          <button type="button" disabled={busy} className={`${card} border-brand/50 hover:bg-brand-soft`}
            onClick={() => void run(() => keepBoth(id, server.project), 'Both versions are kept. The copy from this device is on Home.')}>
            <b className="block text-lg">Keep both <span className="ml-1 rounded-full bg-brand px-2 py-0.5 text-xs font-medium text-white">safest</span></b>
            <span className="mt-1 block text-sm text-muted">The server’s version stays as the main one. This device’s version is saved as a separate copy named “… (copy from this device)”. Nothing is lost.</span></button>
          <button type="button" disabled={busy} className={`${card} hover:bg-surface`}
            onClick={async () => { if (await ask({ title: 'Use the server’s version?', danger: true, confirmLabel: 'Use the server’s', message: 'The changes made on this device are discarded.' })) void run(() => takeServerVersion(id, server.project), 'This device now has the server’s version.'); }}>
            <b className="block text-lg">Use the server’s version</b>
            <span className="mt-1 block text-sm text-muted">Discards what you changed on this device.</span></button>
          <button type="button" disabled={busy} className={`${card} hover:bg-surface`}
            onClick={async () => { if (await ask({ title: 'Keep this device’s version?', danger: true, confirmLabel: 'Replace the server’s', message: 'The version on the server is replaced by the one on this device.' })) void run(() => keepMyVersion(id, server.project.updatedAt), 'This device’s version replaced the server’s.'); }}>
            <b className="block text-lg">Keep this device’s version</b>
            <span className="mt-1 block text-sm text-muted">Replaces what is on the server.</span></button>
        </div>
      </>)}
      <Link to="/" className="mt-6 inline-block rounded-xl border border-line bg-white px-5 py-3 font-medium">Back to Home</Link>
    </main>
  );
}
