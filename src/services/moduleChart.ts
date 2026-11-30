import type { Evaluation } from './evaluation';

export type ChartMode = 'all' | 'top10';
export interface ChartRow { module: string; weight: number; scores: number[] }
export interface ModuleChart { vendors: { id: string; name: string; total: number }[]; rows: ChartRow[]; hidden: number }
export const CHART_VENDORS = 3, CHART_MODULES = 10;

/**
 * Data for the grouped bars. The vendors are the top three by OVERALL score and stay the same in every module.
 * "Top 10" keeps the ten modules where those vendors earned the most points (their scores added up); ties keep the report order.
 */
export function moduleChart(ev: Evaluation, mode: ChartMode): ModuleChart {
  const top = ev.ranked.slice(0, CHART_VENDORS);
  const rows: ChartRow[] = ev.departments.map(d => ({
    module: d, weight: ev.weights[d] ?? 0,
    scores: top.map(r => r.result.departments.find(x => x.department === d)?.score ?? 0)
  }));
  const sum = (r: ChartRow) => r.scores.reduce((t, x) => t + x, 0);
  const picked = mode === 'top10' && rows.length > CHART_MODULES
    ? rows.map((r, i) => ({ r, i })).sort((a, b) => sum(b.r) - sum(a.r) || a.i - b.i).slice(0, CHART_MODULES).sort((a, b) => sum(b.r) - sum(a.r) || a.i - b.i).map(x => x.r)
    : rows;
  return { vendors: top.map(r => ({ id: r.vendor.id, name: r.vendor.name, total: r.result.total })), rows: picked, hidden: rows.length - picked.length };
}
