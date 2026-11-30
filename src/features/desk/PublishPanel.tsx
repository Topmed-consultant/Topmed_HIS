import { useState } from 'react';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import { ErrorPanel } from '../../components/ErrorPanel';
import { api, API_URL } from '../../services/api';
import { functionsOf, getScoring } from '../../services/catalog';
import { hospitalOf, type Control } from '../../services/control';
import type { Project } from '../../services/projectModel';
import { buildPublication, publishBlockers } from '../../services/publication';
import { useSync } from '../../services/syncEngine';
import { ask } from '../../lib/confirm';
import { toErr, type Err } from './useDeskData';

const card = 'rounded-card border border-line bg-white p-6';
type Choice = 'none' | 'open' | 'closed';
const LABEL: Record<Choice, string> = { none: 'No access', open: 'Open', closed: 'Closed (answers kept)' };

/** Stage 2: send the approved list to vendors. Several hospitals can be open at once; each has a code, and each vendor gets its own access. */
export default function PublishPanel({ project, control, token, submitted, onChanged }: { project: Project; control: Control | null; token: string; submitted: number; onChanged: () => void }) {
  const sync = useSync();
  const tfat = getScoring().departmentWeights;
  const [busy, setBusy] = useState(false), [ok, setOk] = useState<string | null>(null), [err, setErr] = useState<Err | null>(null);
  const [picked, setPicked] = useState<Record<string, boolean>>({});
  const hosp = hospitalOf(control, project.id), isLive = !!hosp?.live, everPublished = !!hosp;
  const blockers = publishBlockers(project, functionsOf, tfat);
  if (sync.state !== 'synced' || sync.pending > 0) blockers.push('Wait until the badge at the top says “Saved and synced”.');
  const vendors = (control?.vendors ?? []).filter(v => v.active);
  const others = (control?.hospitals ?? []).filter(h => h.live && h.projectId !== project.id).length;
  const choice = (id: string): Choice => (everPublished ? (control?.vendors.find(v => v.id === id)?.hospitals[project.id]?.access ?? 'none') : (picked[id] === false ? 'none' : 'open'));

  if (!API_URL) return <section className={card}><h2 className="text-xl font-semibold">Publish to vendors</h2><p className="mt-2 text-muted">Publishing needs the server. This copy of the website is not connected to one.</p></section>;

  const run = async (kind: 'publish' | 'close') => {
    setBusy(true); setErr(null); setOk(null);
    try {
      if (kind === 'close') { await api('unpublish', { projectId: project.id }, token); setOk('Closed to every vendor. Answers already submitted are kept and you can keep working on them.'); }
      else {
        const body: Record<string, unknown> = { projectId: project.id, publication: buildPublication(project, functionsOf, tfat) };
        if (!everPublished) body.vendors = vendors.filter(v => choice(v.id) === 'open').map(v => v.id);
        const r = await api<{ items: number; reused: boolean; code: string }>('publish', body, token);
        setOk(`Published: ${r.items} items, code ${r.code}${r.reused ? ' (same request as before, vendors keep their status)' : ''}.`);
      }
      onChanged();
    } catch (e) { setErr(toErr(e)); } finally { setBusy(false); }
  };
  const setAccess = async (vendorId: string, state: Choice) => {
    if (!everPublished) { setPicked(p => ({ ...p, [vendorId]: state === 'open' })); return; }
    setBusy(true); setErr(null);
    try { await api('setAccess', { projectId: project.id, vendorId, state }, token); toast.success('Access updated.', { id: 'access' }); onChanged(); }
    catch (e) { setErr(toErr(e)); } finally { setBusy(false); }
  };

  return (
    <section className={card}>
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="mr-auto text-xl font-semibold">Publish to vendors</h2>
        {hosp && <span className="rounded-full bg-surface px-3 py-1 text-sm font-medium">Code <code className="font-semibold">{hosp.code}</code>
          <button type="button" className="ml-2 font-semibold text-brand underline" onClick={() => { void navigator.clipboard?.writeText(hosp.code); toast.success('Code copied.', { id: 'code' }); }}>Copy</button></span>}
        <span className={`rounded-full px-3 py-1 text-sm font-medium ${isLive ? 'bg-green-100 text-green-800' : 'bg-surface text-muted'}`}>{isLive ? 'Open to vendors' : 'Closed to vendors'}</span>
      </div>
      <p className="mt-2 text-muted">Vendors see the requested functions only: no hospital name, no priorities, no “Not required” items. This hospital is known to vendors only by its code. Several hospitals can be open at the same time{others ? ` (${others} other${others === 1 ? ' is' : 's are'} open now)` : ''}. The server refuses to publish anything that is not approved.</p>
      <p className="mt-2 text-sm text-muted">You can stop publishing at any time. Answers vendors already submitted stay here, and you can still check, compare and save them.</p>

      <h3 className="mt-5 text-lg font-semibold">Who can answer this hospital</h3>
      {vendors.length === 0 ? <p className="mt-1 text-sm text-muted">No active vendors yet. Add them in <Link to="/control" className="font-semibold text-brand underline">Vendor control</Link>.</p> : (
        <ul className="mt-2 divide-y divide-line rounded-xl border border-line">
          {vendors.map(v => {
            const pr = control?.vendors.find(x => x.id === v.id)?.hospitals[project.id];
            return (
              <li key={v.id} className="flex flex-wrap items-center gap-3 px-4 py-2.5">
                <span className="mr-auto font-medium">{v.name}{pr && <span className="ml-2 text-sm font-normal text-muted">{pr.status === 'submitted' ? 'submitted' : pr.status === 'draft' ? `${pr.answered} of ${pr.total} answered` : 'not started'}</span>}</span>
                <label className="sr-only" htmlFor={`acc-${v.id}`}>{v.name} access</label>
                <select id={`acc-${v.id}`} disabled={busy} value={choice(v.id)} onChange={e => void setAccess(v.id, e.target.value as Choice)} className="rounded-xl border border-line bg-surface px-3 py-2">
                  {(['none', 'open', 'closed'] as const).filter(c => everPublished || c !== 'closed').map(c => <option key={c} value={c}>{LABEL[c]}</option>)}
                </select>
              </li>);
          })}
        </ul>)}
      <p className="mt-2 text-sm text-muted">{everPublished ? 'Changes here apply at once. “Closed” stops that vendor from answering or changing anything, and keeps what it already answered.' : 'Choose who receives this hospital. You can change it later, vendor by vendor.'}</p>

      {blockers.length > 0 && <ul className="mt-3 list-disc pl-5 text-sm">{blockers.map(b => <li key={b}>{b}</li>)}</ul>}
      {err && <div className="mt-3"><ErrorPanel title="Could not complete this" code={err.code}><p>{err.message}</p></ErrorPanel></div>}
      {ok && <p role="status" className="mt-3 rounded-xl bg-green-50 p-3 text-sm text-green-800">{ok}</p>}
      <div className="mt-4 flex flex-wrap items-center gap-3">
        {isLive ? (
          <>
            <button type="button" disabled={busy || blockers.length > 0} onClick={() => void run('publish')} className="rounded-xl border border-line px-4 py-2 font-medium hover:bg-surface disabled:opacity-50">Publish changes</button>
            <button type="button" disabled={busy} onClick={async () => { if (await ask({ title: 'Close this hospital to every vendor?', confirmLabel: 'Close to all vendors', message: 'No vendor can open or submit it. Answers already given are kept, and you can keep checking and comparing them. To cut off one vendor only, use its access above.' })) void run('close'); }}
              className="rounded-xl border border-line px-4 py-2 font-medium hover:bg-surface disabled:opacity-50">Close to all vendors</button>
          </>
        ) : (
          <button type="button" disabled={busy || blockers.length > 0} onClick={async () => { if (await ask({ title: 'Publish to vendors?', confirmLabel: 'Publish', message: 'The vendors you chose will see the requested functions under this hospital’s code, without its name or your priorities.' })) void run('publish'); }}
            className="rounded-xl bg-brand px-5 py-2.5 font-semibold text-white hover:bg-brand-dark disabled:opacity-50">{everPublished ? 'Publish again' : 'Publish to vendors'}</button>
        )}
        <Link to="/control" className="font-semibold text-brand underline">Vendor control</Link>
        <span className="text-sm text-muted">{submitted} of {vendors.filter(v => choice(v.id) !== 'none').length || '–'} vendor{vendors.length === 1 ? '' : 's'} submitted</span>
      </div>
    </section>
  );
}
