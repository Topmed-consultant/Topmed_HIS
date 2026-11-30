import type { Evaluation } from '../../services/evaluation';
import { appliedEdits } from '../../services/evaluation';
import { ModuleChart } from './ModuleChart';

const card = 'mb-5 rounded-card border border-line bg-white p-6';

/** The ranking, the module scores and the vendors not ranked yet. Shown in Compare, and printed (Save as PDF) from Save. */
export function ReportTables({ ev, onCorrections }: { ev: Evaluation; onCorrections?: () => void }) {
  return (
    <>
      {ev.ranked.length > 0 && (
        <section className={`${card} print-area`}>
          <h2 className="mb-2 text-xl font-semibold">Ranking</h2>
          {ev.ranked.map(r => (
            <div key={r.vendor.id} className="grid grid-cols-[44px_1fr] items-center gap-4 border-t border-line py-4 [break-inside:avoid]">
              <span className={`flex h-11 w-11 items-center justify-center rounded-full text-lg font-semibold ${r.rank === 1 ? 'bg-brand text-white' : 'bg-surface'}`}>{r.rank}</span>
              <div>
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <p className="text-lg font-semibold">{r.vendor.name}<span className="ml-2 text-sm font-normal text-muted">{r.vendor.respondent} · submitted {r.vendor.submittedAt.slice(0, 10)}</span>
                    {appliedEdits(r.vendor) > 0 && (onCorrections
                      ? <button type="button" onClick={onCorrections} className="no-print ml-2 rounded-full bg-brand-soft px-2.5 py-0.5 text-xs font-medium text-brand-dark">{appliedEdits(r.vendor)} answer{appliedEdits(r.vendor) === 1 ? '' : 's'} corrected by TopMed</button>
                      : <span className="ml-2 rounded-full bg-brand-soft px-2.5 py-0.5 text-xs font-medium text-brand-dark">{appliedEdits(r.vendor)} answer{appliedEdits(r.vendor) === 1 ? '' : 's'} corrected by TopMed</span>)}</p>
                  <p><span className="text-2xl font-semibold">{(Math.round(r.result.total * 10) / 10).toFixed(1)}</span><span className="text-muted"> / 100</span></p>
                </div>
                <div className="mt-2 h-2 overflow-hidden rounded bg-surface"><div className={`tm-fill h-full ${r.rank === 1 ? 'bg-brand' : 'bg-ink/60'}`} style={{ width: `${r.result.total}%` }} /></div>
              </div>
            </div>
          ))}
        </section>
      )}
      {ev.ranked.length > 0 && <ModuleChart ev={ev} />}
      {ev.ranked.length > 0 && (
        <section className={`${card} print-area`}>
          <h2 className="mb-1 text-xl font-semibold">By module</h2>
          <p className="mb-3 text-sm text-muted">Points earned out of the module’s weight.</p>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[480px] text-left text-sm">
              <thead><tr className="text-muted"><th className="py-2 pr-4 font-medium">Module</th><th className="py-2 pr-4 font-medium">Weight</th>
                {ev.ranked.map(r => <th key={r.vendor.id} className="py-2 pr-4 font-medium">{r.vendor.name}</th>)}</tr></thead>
              <tbody>{ev.departments.map(d => (
                <tr key={d} className="border-t border-line"><td className="py-2.5 pr-4">{d}</td><td className="py-2.5 pr-4">{ev.weights[d]}</td>
                  {ev.ranked.map(r => <td key={r.vendor.id} className="py-2.5 pr-4">{(Math.round((r.result.departments.find(x => x.department === d)?.score ?? 0) * 10) / 10).toFixed(1)}</td>)}</tr>
              ))}</tbody>
            </table>
          </div>
        </section>
      )}
    </>
  );
}

export function NotRanked({ ev }: { ev: Evaluation }) {
  if (ev.pending.length === 0) return null;
  return (
    <section className={`${card} no-print`}>
      <h2 className="mb-2 text-xl font-semibold">Not ranked yet</h2>
      {ev.pending.map(v => <p key={v.id} className="border-t border-line py-3">{v.name} <span className="text-sm text-muted">· {v.status === 'draft' ? `in progress, ${v.answered} of ${v.total} answered` : 'not started'}</span></p>)}
    </section>
  );
}
