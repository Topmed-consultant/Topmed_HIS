import { useState } from 'react';
import type { Evaluation } from '../../services/evaluation';
import { moduleChart, type ChartMode } from '../../services/moduleChart';

const r1 = (n: number) => (Math.round(n * 10) / 10).toFixed(1);
/** Grouped horizontal bars per module: the module's weight (pale bar = the most it can earn) against the top three vendors. Plain HTML, so it prints. */
export function ModuleChart({ ev }: { ev: Evaluation }) {
  const [mode, setMode] = useState<ChartMode>('all');
  const c = moduleChart(ev, mode);
  if (c.vendors.length === 0) return null;
  const max = Math.max(1, ...c.rows.map(r => r.weight));
  const tone = (i: number) => (i === 0 ? 'bg-brand' : i === 1 ? 'bg-ink/70' : 'bg-ink/35');
  return (
    <section className="mb-5 rounded-card border border-line bg-white p-6 print-area">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl font-semibold">Modules: weight and top {c.vendors.length} vendors</h2>
        <div className="no-print inline-flex rounded-xl border border-line p-0.5 text-sm" role="group" aria-label="Modules shown">
          {(['all', 'top10'] as const).map(m => (
            <button key={m} type="button" aria-pressed={mode === m} onClick={() => setMode(m)}
              className={`rounded-lg px-3 py-1.5 font-medium ${mode === m ? 'bg-ink text-white' : 'hover:bg-surface'}`}>{m === 'all' ? 'All modules' : 'Top 10 modules'}</button>))}
        </div>
      </div>
      <p className="mb-3 mt-1 text-sm text-muted">{mode === 'top10' ? `The 10 modules where these vendors earned the most points (${c.hidden} hidden). ` : ''}The pale bar is the module’s weight, the most a vendor can earn there. Vendors are the top {c.vendors.length} by total score.</p>
      <ul className="mb-4 flex flex-wrap gap-x-5 gap-y-1 text-sm">
        <li className="flex items-center gap-2"><span className="inline-block h-3 w-6 rounded bg-line" />Module weight</li>
        {c.vendors.map((v, i) => <li key={v.id} className="flex items-center gap-2"><span className={`tm-fill inline-block h-3 w-6 rounded ${tone(i)}`} />{v.name} <span className="text-muted">{r1(v.total)}</span></li>)}
      </ul>
      {c.rows.map(row => (
        <div key={row.module} className="grid gap-1 border-t border-line py-3 md:grid-cols-[200px_1fr] md:gap-4 [break-inside:avoid]">
          <p className="text-sm font-medium">{row.module}<span className="block text-xs font-normal text-muted">weight {row.weight}</span></p>
          <div className="space-y-1">
            {row.scores.map((s, i) => (
              <div key={c.vendors[i].id} className="flex items-center gap-2" title={`${c.vendors[i].name}: ${r1(s)} of ${row.weight}`}>
                <div className="relative h-3.5 flex-1">
                  <div className="tm-fill absolute inset-y-0 left-0 rounded bg-line" style={{ width: `${(row.weight / max) * 100}%` }} />
                  <div className={`tm-fill absolute inset-y-0 left-0 rounded ${tone(i)}`} style={{ width: `${(s / max) * 100}%` }} />
                </div>
                <span className="w-20 text-right text-xs tabular-nums text-muted">{r1(s)} / {row.weight}</span>
              </div>))}
          </div>
        </div>))}
    </section>
  );
}
