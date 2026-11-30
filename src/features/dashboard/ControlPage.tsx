import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { ErrorPanel } from '../../components/ErrorPanel';
import { toast } from 'sonner';
import { api, ApiError } from '../../services/api';
import { useAuth } from '../../store/useAuth';
import { ask } from '../../lib/confirm';
import type { Control } from '../../services/control';

type Err = { code: string; message: string };

const when = (iso: string) => (iso ? new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '–');
const CHIP = { 'not-started': 'bg-surface text-muted', draft: 'bg-amber-100 text-amber-800', submitted: 'bg-green-100 text-green-800' };
const LABEL = { 'not-started': 'Not started', draft: 'In progress', submitted: 'Submitted' };
const toErr = (e: unknown): Err => (e instanceof ApiError ? { code: e.code, message: e.message } : { code: 'E-UNKNOWN', message: 'Something went wrong.' });
const field = 'rounded-xl border border-line bg-surface px-3 py-2.5';

export default function ControlPage() {
  const token = useAuth(s => s.token) ?? '';
  const [data, setData] = useState<Control | null>(null);
  const [error, setError] = useState<Err | null>(null);
  const [busy, setBusy] = useState(false);
  const [name, setName] = useState('');
  const [added, setAdded] = useState<{ name: string; code: string } | null>(null);

  const refresh = useCallback(async () => {
    try { setData(await api<Control>('getControl', {}, token)); setError(null); } catch (e) { setError(toErr(e)); }
  }, [token]);
  useEffect(() => { void refresh(); const t = setInterval(() => void refresh(), 15_000); return () => clearInterval(t); }, [refresh]);

  const act = async (action: string, extra: Record<string, unknown> = {}, timeoutMs = 25_000) => {
    setBusy(true);
    try { const r = await api<Record<string, unknown>>(action, extra, token, timeoutMs); await refresh(); return r; }
    catch (e) { setError(toErr(e)); return null; }
    finally { setBusy(false); }
  };
  const addVendor = async (e: FormEvent) => {
    e.preventDefault(); setAdded(null);
    const r = await act('addVendor', { name });
    if (r) { setAdded({ name: String(r.name), code: String(r.code) }); setName(''); }
  };
  const portal = `${location.origin}${location.pathname}#/vendor/login`;

  return (
    <main className="mx-auto max-w-5xl px-7 py-8">
      <h1 className="text-3xl font-semibold">Vendor control</h1>
      <div className="mb-6 mt-2 h-1 w-16 rounded bg-brand" />
      {error && <ErrorPanel title="Could not complete this" code={error.code}><p>{error.message}</p></ErrorPanel>}

      <section className="mb-5 rounded-card border border-line bg-white p-7">
        <h2 className="text-xl font-semibold">Hospitals published to vendors</h2>
        <p className="mb-2 mt-1 text-sm text-muted">Vendors know a hospital only by its code. Several can be open at once. Choose below which vendor sees which hospital.</p>
        {!data ? <p className="mt-2 text-muted">Loading…</p> : data.hospitals.length === 0 ? <p className="mt-2 text-muted">Nothing is published. Vendors see “Waiting for the next request”. Publish a hospital from its Evaluation Desk.</p> : data.hospitals.map(h => (
          <div key={h.projectId} className="flex flex-wrap items-center justify-between gap-3 border-t border-line py-3">
            <p><b>{h.hospital || 'A hospital'}</b> <code className="ml-2 rounded bg-surface px-2 py-0.5 font-semibold">{h.code}</code>
              <span className={`ml-2 rounded-full px-3 py-0.5 text-sm font-medium ${h.live ? 'bg-green-100 text-green-800' : 'bg-surface text-muted'}`}>{h.live ? 'Open' : 'Closed to all'}</span>
              <span className="ml-2 text-sm text-muted">{h.items} items{h.live ? ` · published ${when(h.publishedAt)} by ${h.publishedBy}` : ''}</span></p>
            <div className="flex flex-wrap gap-2">
              {h.url && <a href={h.url} target="_blank" rel="noreferrer" className="rounded-xl border border-line px-4 py-2 font-medium hover:bg-surface">Open Google Sheet</a>}
              {h.live && <>
                <button type="button" disabled={busy} onClick={async () => { const r = await act('refreshResponses', { projectId: h.projectId }); if (r) toast.success(`Vendor tabs updated (${r.tabs} submitted)`); }}
                  className="rounded-xl border border-line px-4 py-2 font-medium hover:bg-surface disabled:opacity-50">Refresh vendor tabs</button>
                <button type="button" disabled={busy} onClick={async () => { if (await ask({ title: `Close ${h.hospital || h.code} to every vendor?`, message: 'Vendors will no longer see it. Their answers are kept.', confirmLabel: 'Close to all' })) void act('unpublish', { projectId: h.projectId }); }}
                  className="rounded-xl border border-line px-4 py-2 font-medium hover:bg-surface disabled:opacity-50">Close to all</button></>}
            </div>
          </div>))}
      </section>

      <section className="rounded-card border border-line bg-white p-7">
        <h2 className="text-xl font-semibold">Vendors</h2>
        <p className="mb-4 mt-1 text-sm text-muted">Vendor portal link: <code className="rounded bg-surface px-2 py-0.5">{portal}</code></p>
        <form onSubmit={addVendor} className="mb-2 flex flex-wrap gap-3">
          <label className="sr-only" htmlFor="vname">Vendor name</label>
          <input id="vname" className={`${field} min-w-[240px] flex-1`} placeholder="Vendor name, for example Epic" value={name} onChange={e => setName(e.target.value)} />
          <button type="submit" disabled={busy || name.trim().length < 2} className="rounded-xl bg-brand px-5 py-2.5 font-semibold text-white hover:bg-brand-dark disabled:opacity-50">Add vendor</button>
        </form>
        {added && <p role="status" className="mb-3 rounded-xl bg-green-50 p-3 text-sm text-green-800">{added.name} added. Access code: <code className="rounded bg-white px-2 py-0.5 font-semibold">{added.code}</code>. Send it to the vendor together with the portal link.</p>}
        {data?.vendors.length === 0 && <p className="text-muted">No vendors yet. Add the first one above.</p>}
        {data?.vendors.map(v => (
          <div key={v.id} className="border-t border-line py-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <p className="font-semibold">{v.name}{!v.active && <span className="ml-2 text-sm font-normal text-muted">(inactive)</span>}</p>
                <p className="text-sm">Access code <code className="rounded bg-surface px-2 py-0.5">{v.code}</code>
                  <button type="button" className="ml-2 font-semibold text-brand underline" onClick={() => void navigator.clipboard?.writeText(v.code)}>Copy</button></p>
              </div>
              <button type="button" disabled={busy} onClick={() => void act('setVendorActive', { vendorId: v.id, active: !v.active })}
                className="rounded-xl border border-line px-4 py-2 font-medium hover:bg-surface disabled:opacity-50">{v.active ? 'Deactivate' : 'Activate'}</button>
            </div>
            {data.hospitals.map(h => {
              const pr = v.hospitals[h.projectId], state = pr?.access ?? 'none';
              return (
                <div key={h.projectId} className="mt-2 flex flex-wrap items-center gap-3 rounded-xl bg-surface px-4 py-2.5">
                  <span className="mr-auto text-sm"><b>{h.hospital || 'A hospital'}</b> <code className="ml-1">{h.code}</code>
                    {pr && <span className="ml-2 text-muted">{pr.status === 'not-started' ? 'No answers yet' : `${pr.answered} of ${pr.total} answered · ${pr.respondent} · updated ${when(pr.updatedAt)}`}{pr.status === 'submitted' && ` · submitted ${when(pr.submittedAt)} · ${pr.receiptId}`}</span>}
                    {pr && <span className={`ml-2 rounded-full px-2.5 py-0.5 text-xs font-medium ${CHIP[pr.status]}`}>{LABEL[pr.status]}</span>}</span>
                  {pr?.status === 'submitted' && <button type="button" disabled={busy} onClick={async () => { if (await ask({ title: `Reopen ${v.name} for ${h.code}?`, message: 'They will be able to edit their answers and must submit again.', confirmLabel: 'Reopen' })) void act('reopenVendor', { projectId: h.projectId, vendorId: v.id }); }}
                    className="rounded-xl border border-line bg-white px-3 py-1.5 text-sm font-medium hover:bg-white/60 disabled:opacity-50">Reopen</button>}
                  <label className="sr-only" htmlFor={`a-${v.id}-${h.projectId}`}>{v.name} access to {h.code}</label>
                  <select id={`a-${v.id}-${h.projectId}`} disabled={busy} value={state} onChange={e => void act('setAccess', { projectId: h.projectId, vendorId: v.id, state: e.target.value })} className="rounded-xl border border-line bg-white px-3 py-1.5 text-sm">
                    <option value="none">No access</option><option value="open">Open</option><option value="closed">Closed (answers kept)</option>
                  </select>
                </div>);
            })}
          </div>
        ))}
      </section>
      <section className="mt-5 rounded-card border border-line bg-white p-7">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-xl font-semibold">Backup</h2>
          <button type="button" disabled={busy} onClick={async () => { const r = await act('backupNow', {}, 300_000); if (r) { const bad = Number(r.failed) + Number(r.skipped); (bad ? toast.warning : toast.success)(bad ? `Backup finished with ${bad} file(s) left. Press “Back up now” again.` : `Backup done: ${r.files} file(s) copied.`); } }}
            className="rounded-xl bg-brand px-5 py-2.5 font-semibold text-white hover:bg-brand-dark disabled:opacity-50">{busy ? 'Working…' : 'Back up now'}</button>
        </div>
        <p className="mt-1 text-sm text-muted">Backups are made only when you press the button. Press it before important changes. It can take a minute. Copies are kept 30 days in your Drive folder “TopMed HIS - Backups”.</p>
        {!data ? <p className="mt-2 text-muted">Loading…</p> : !data.backup?.at ? (
          <p className="mt-2 text-muted">No backup has been made yet.</p>
        ) : data.backup.info.error ? (
          <p className="mt-2"><span className="mr-2 inline-block h-3 w-3 rounded-full bg-brand align-middle" />The last backup failed ({when(data.backup.at)}): {data.backup.info.error}</p>
        ) : (
          <p className="mt-2"><span className={`mr-2 inline-block h-3 w-3 rounded-full align-middle ${data.backup.info.failed || data.backup.info.skipped ? 'bg-amber-500' : 'bg-green-600'}`} />
            Last backup {when(data.backup.at)}: {data.backup.info.files ?? 0} file{data.backup.info.files === 1 ? '' : 's'} copied
            {data.backup.info.failed ? `, ${data.backup.info.failed} failed (press the button again to retry them)` : ''}{data.backup.info.skipped ? `, ${data.backup.info.skipped} not reached (press the button again)` : ''}.</p>
        )}
      </section>
    </main>
  );
}
