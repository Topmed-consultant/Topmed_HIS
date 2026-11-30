import { useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faCheck, faFileExcel, faLock, faRotateLeft, faScaleBalanced, faXmark } from '@fortawesome/free-solid-svg-icons';
import { ErrorPanel } from '../../components/ErrorPanel';
import { FunctionText } from '../../components/FunctionText';
import { LockBanner } from '../../components/LockBanner';
import { PrioritySelect } from '../../components/PrioritySelect';
import { approveAndLock } from '../../services/approvalActions';
import { functionsOf, getScoring } from '../../services/catalog';
import { downloadWorkingCopy } from '../../services/excelExport';
import type { Project } from '../../services/projectModel';
import { fmtDate } from '../../services/requirementsExport';
import { autoBalance, interviewState, isRequired, resetDepartmentReview, reviewState, setCustomOverride, setWeight, setWorkingDesire } from '../../services/review';
import { THEMES } from '../../services/themes';
import { useAuth } from '../../store/useAuth';
import { useProjects } from '../../store/useProjects';

const field = 'w-full rounded-xl border border-line bg-surface px-3 py-2.5';
const card = 'rounded-card border border-line bg-white p-6';
type Tab = 'weights' | 'priorities' | 'others';

/** A number box that lets you type "12." on the way to "12.5": it keeps its own text and only reports numbers. */
function WeightInput({ value, label, onChange }: { value: number; label: string; onChange: (n: number) => void }) {
  const [text, setText] = useState(String(value)), [focus, setFocus] = useState(false);
  useEffect(() => { if (!focus) setText(String(value)); }, [value, focus]);
  return (
    <input inputMode="decimal" aria-label={label} className="w-24 rounded-xl border border-line bg-surface px-3 py-2 text-right" value={text}
      onFocus={() => setFocus(true)} onBlur={() => { setFocus(false); setText(String(value)); }}
      onChange={e => { setText(e.target.value); const n = Number(e.target.value.replace(',', '.')); if (e.target.value.trim() !== '' && Number.isFinite(n)) onChange(n); }} />
  );
}

/** Stage 1: review the client's answers as a working copy, then approve (= lock). One page: weights, priorities and Others as tabs, with a live checklist beside them. */
export default function ReviewPanel({ project }: { project: Project }) {
  const update = useProjects(s => s.update);
  const who = useAuth(s => s.name || s.email);
  const tfat = getScoring().departmentWeights;
  const [tab, setTab] = useState<Tab>('weights');
  const [q, setQ] = useState(''), [all, setAll] = useState(false), [busy, setBusy] = useState(false), [failed, setFailed] = useState(false);

  const st = useMemo(() => reviewState(project, functionsOf, tfat), [project, tfat]);
  const edit = (fn: Parameters<typeof update>[1]) => update(project.id, fn);
  const needle = q.trim().toLowerCase();
  const modules = st.departments;
  const customs = project.departments.flatMap(d => d.custom.filter(c => (project.review.custom[d.department]?.[c.id]?.text ?? c.text).trim()).map(c => ({ d: d.department, c, o: project.review.custom[d.department]?.[c.id] })));
  const noTheme = customs.filter(({ c, o }) => !(o?.theme !== undefined ? o.theme : c.theme)).length;
  const fin = interviewState(project.review.history);
  const checks: { ok: boolean; text: string; go?: Tab }[] = [
    { ok: fin.finished || st.locked, text: 'Interview finished' },
    { ok: st.weights.issues.length === 0 && modules.length > 0, text: modules.length ? `Module weights add up to 100 (now ${st.weights.total})` : 'At least one module has required functions', go: 'weights' },
    { ok: noTheme === 0, text: noTheme ? `${noTheme} added requirement${noTheme > 1 ? 's' : ''} without a theme` : 'Every added requirement has a theme', go: 'others' },
  ];
  const history = [...project.review.history].reverse();
  const download = async () => {
    setBusy(true); setFailed(false);
    try { toast.success(`File created: ${await downloadWorkingCopy(project)}`); } catch (e) { console.error(e); setFailed(true); } finally { setBusy(false); }
  };

  return (
    <div>
      {st.locked && <LockBanner project={project} />}
      <div className="grid gap-5 lg:grid-cols-[1fr_320px]">
        <div className="min-w-0">
          <div role="tablist" className="mb-4 inline-flex overflow-hidden rounded-xl border border-line bg-white">
            {([['weights', 'Weights'], ['priorities', `Priorities${st.changes ? ` · ${st.changes} changed` : ''}`], ['others', `Others${customs.length ? ` · ${customs.length}` : ''}${noTheme ? ' ⚠' : ''}`]] as const).map(([k, label]) => (
              <button key={k} role="tab" type="button" aria-selected={tab === k} onClick={() => setTab(k)} className={`px-5 py-2.5 text-sm font-medium ${tab === k ? 'bg-ink text-white' : 'hover:bg-surface'}`}>{label}</button>))}
          </div>
          <p className="mb-4 text-sm text-muted">Two copies exist: the <b>original</b> (the client’s answers, never changed) and the <b>edited working copy</b> (what you change here). Vendors are asked the working copy and scores use it.</p>

          <fieldset disabled={st.locked} className="m-0 min-w-0 border-0 p-0">
            {tab === 'weights' && (
              <section className={card}>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div><h2 className="text-xl font-semibold">Module weights</h2>
                    <p className="mt-1 text-muted">The 100 points are shared between the modules this hospital chose. The TFAT weights are the starting point.</p></div>
                  <button type="button" onClick={() => { edit(autoBalance); toast.success('Weights reset to the TFAT weights, scaled to add up to 100.'); }}
                    className="rounded-xl border border-line px-4 py-2 font-medium hover:bg-surface"><FontAwesomeIcon icon={faScaleBalanced} className="mr-2" />Auto-balance</button>
                </div>
                {modules.length === 0 ? <p className="mt-4 text-muted">No module has required functions yet.</p> : (
                  <table className="mt-4 w-full text-left text-sm">
                    <thead><tr className="text-muted"><th className="py-2 pr-4 font-medium">Module</th><th className="py-2 pr-4 font-medium">TFAT weight</th><th className="py-2 text-right font-medium">Weight for this hospital</th></tr></thead>
                    <tbody>
                      {modules.map(m => (
                        <tr key={m} className="border-t border-line"><td className="py-2.5 pr-4">{m}</td><td className="py-2.5 pr-4 text-muted">{tfat[m] ?? '–'}</td>
                          <td className="py-2 text-right"><WeightInput label={`Weight of ${m}`} value={st.weights.weights[m] ?? 0} onChange={n => edit(p => setWeight(p, m, n, modules, tfat))} /></td></tr>
                      ))}
                      <tr className="border-t-2 border-line font-semibold"><td className="py-3" colSpan={2}>Total</td>
                        <td className={`py-3 text-right ${Math.abs(st.weights.total - 100) > 0.011 ? 'text-brand-dark' : 'text-green-700'}`}>{st.weights.total} / 100 {Math.abs(st.weights.total - 100) > 0.011 ? '' : '✓'}</td></tr>
                    </tbody>
                  </table>
                )}
              </section>
            )}

            {tab === 'priorities' && (
              <section className={card}>
                <div className="flex flex-wrap items-center gap-3">
                  <h2 className="mr-auto text-xl font-semibold">Working priorities</h2>
                  <input type="search" aria-label="Search functions" placeholder="Search functions" className={`${field} max-w-xs`} value={q} onChange={e => setQ(e.target.value)} />
                  <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={all} onChange={e => setAll(e.target.checked)} />Also show functions the client did not need</label>
                </div>
                <p className="mt-1 text-muted">Change a priority to clean up the client’s answer. The client’s own choice stays in the clean copy.</p>
                {project.departments.map(d => {
                  const fns = functionsOf(d.department);
                  const rows = fns.filter(f => {
                    const cid = String(f.id), client = d.answers[cid]?.desire ?? null, ov = project.review.desires[d.department]?.[cid];
                    if (needle && !`${f.text} ${f.grouping}`.toLowerCase().includes(needle)) return false;
                    return all || isRequired(client) || ov !== undefined;
                  });
                  const changed = Object.keys(project.review.desires[d.department] ?? {}).length;
                  return (
                    <details key={d.department} className="mt-4 rounded-xl border border-line" open={rows.length > 0 && rows.length <= 12 && !!needle}>
                      <summary className="flex cursor-pointer flex-wrap items-center gap-3 px-4 py-3 font-semibold">
                        {d.department}<span className="text-sm font-normal text-muted">{rows.length} shown{changed ? ` · ${changed} changed` : ''}</span>
                        {changed > 0 && <button type="button" className="ml-auto text-sm font-medium text-brand underline" onClick={e => { e.preventDefault(); edit(p => resetDepartmentReview(p, d.department)); }}>
                          <FontAwesomeIcon icon={faRotateLeft} className="mr-1" />Undo my changes here</button>}
                      </summary>
                      {rows.length === 0 ? <p className="px-4 pb-4 text-muted">Nothing to show.</p> : rows.map(f => {
                        const cid = String(f.id), client = d.answers[cid]?.desire ?? null, ov = project.review.desires[d.department]?.[cid], now = ov ?? client;
                        return (
                          <div key={cid} className={`grid gap-3 border-t border-line px-4 py-3 md:grid-cols-[1fr_auto] md:gap-x-6 ${ov ? 'bg-brand-soft/40' : ''}`}>
                            <div><FunctionText text={f.text} />
                              <p className="mt-1 text-xs text-muted">Client: {client ?? 'not answered'}{d.answers[cid]?.comment ? ` · “${d.answers[cid].comment}”` : ''}</p></div>
                            <PrioritySelect label={`Working priority for function ${cid}`} value={now} onChange={v => edit(p => setWorkingDesire(p, d.department, cid, v))} />
                          </div>
                        );
                      })}
                    </details>
                  );
                })}
              </section>
            )}

            {tab === 'others' && (
              <section className={card}>
                <h2 className="text-xl font-semibold">Added requirements (Others)</h2>
                <p className="mb-2 mt-1 text-muted">Each one needs a theme before it can be approved, published or scored.</p>
                {customs.length === 0 && <p className="mt-3 text-muted">The client did not add any requirement of their own.</p>}
                {customs.map(({ d, c, o }) => {
                  const text = o?.text ?? c.text, theme = o?.theme !== undefined ? o.theme : c.theme, desire = o?.desire ?? c.desire;
                  return (
                    <div key={c.id} className="grid gap-3 border-t border-line py-4 md:grid-cols-[1fr_auto] md:gap-x-6">
                      <div>
                        <p className="mb-1 text-xs text-muted">{d}</p>
                        <textarea rows={2} aria-label="Requirement text" className={field} value={text} onChange={e => edit(p => setCustomOverride(p, d, c.id, { text: e.target.value }))} />
                        <select aria-label="Theme" className={`${field} mt-2 ${theme ? '' : 'border-brand'}`} value={theme ?? ''} onChange={e => e.target.value && edit(p => setCustomOverride(p, d, c.id, { theme: e.target.value }))}>
                          <option value="">Choose a theme (required)</option>{THEMES.map(t => <option key={t}>{t}</option>)}
                        </select>
                        {c.comment && <p className="mt-1 text-xs text-muted">Client comment: “{c.comment}”</p>}
                      </div>
                      <PrioritySelect label="Working priority for added requirement" value={desire} onChange={v => edit(p => setCustomOverride(p, d, c.id, { desire: v }))} />
                    </div>
                  );
                })}
              </section>
            )}
          </fieldset>
        </div>

        <aside className={`${card} self-start lg:sticky lg:top-56`}>
          <h2 className="text-lg font-semibold">Before you approve</h2>
          <ul className="mt-3 space-y-2 text-sm">
            {checks.map(c => (
              <li key={c.text} className="flex items-start gap-2">
                <span className={`mt-0.5 flex h-5 w-5 flex-none items-center justify-center rounded-full text-[11px] ${c.ok ? 'bg-green-600 text-white' : 'bg-amber-200 text-amber-900'}`}><FontAwesomeIcon icon={c.ok ? faCheck : faXmark} /></span>
                {!c.ok && c.go ? <button type="button" onClick={() => setTab(c.go!)} className="text-left underline decoration-line underline-offset-2">{c.text}</button> : <span>{c.text}</span>}
              </li>
            ))}
          </ul>
          {!st.locked && st.blockers.length > 0 && (
            <details className="mt-3 text-sm" open={st.blockers.length <= 3}><summary className="cursor-pointer font-medium text-brand-dark">{st.blockers.length} thing{st.blockers.length > 1 ? 's' : ''} to fix</summary>
              <ul className="mt-2 list-disc space-y-1 pl-5">{st.blockers.map(b => <li key={b}>{b}</li>)}</ul></details>
          )}
          <p className="mt-3 text-sm text-muted">{st.changes} change{st.changes === 1 ? '' : 's'} from the client’s answers.</p>
          {st.stale && <p className="mt-2 rounded-xl bg-brand-soft p-2 text-sm text-brand-dark">Changed after approval: approve again.</p>}
          {st.locked
            ? <p className="mt-4 flex items-center gap-2 rounded-xl bg-green-50 p-3 text-sm font-medium text-green-800"><FontAwesomeIcon icon={faLock} />Approved{project.review.approvedBy ? ` by ${project.review.approvedBy}` : ''} · version {project.review.version}{project.review.approvedAt ? ` · ${fmtDate(project.review.approvedAt)}` : ''}</p>
            : <button type="button" disabled={st.blockers.length > 0} onClick={() => void approveAndLock(project, st, who)} className="mt-4 w-full rounded-xl bg-brand px-5 py-3 font-semibold text-white hover:bg-brand-dark disabled:opacity-50">Approve and lock</button>}
          <button type="button" disabled={busy} onClick={() => void download()} className="mt-3 w-full rounded-xl border border-line px-4 py-2.5 font-medium hover:bg-surface disabled:opacity-50">
            <FontAwesomeIcon icon={faFileExcel} className="mr-2" />{busy ? 'Creating…' : 'Download working copy'}</button>
          {failed && <div className="mt-3"><ErrorPanel title="Could not create the Excel file" code="E-EXPORT-01"><p>Your review is safe on this device. Press the button again.</p></ErrorPanel></div>}
          <details className="mt-4 border-t border-line pt-3 text-sm">
            <summary className="cursor-pointer font-medium">Version history{history.length ? ` (${history.length})` : ''}</summary>
            {history.length === 0 ? <p className="mt-2 text-muted">Each approval and reopening will be listed here with who did it and why.</p> : (
              <ul className="mt-2 divide-y divide-line">
                {history.map((h, i) => (
                  <li key={i} className="py-2">
                    <p className="font-medium">{h.kind === 'approved' ? `Approved · v${h.version}` : h.kind === 'reopened' ? `Reopened · now v${h.version}` : h.kind === 'finished' ? 'Interview finished' : `Interview reopened · now v${h.version}`}</p>
                    <p className="text-xs text-muted">{h.by} · {fmtDate(h.at)}</p>
                    {h.reason && <p className="text-xs text-muted">Reason: {h.reason}</p>}
                  </li>
                ))}
              </ul>
            )}
          </details>
        </aside>
      </div>
    </div>
  );
}
