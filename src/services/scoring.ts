import type { DepartmentScore, ScoringConfig, Requirement, VendorAnswers, VendorResult } from './types';

/**
 * The TFAT "Evaluation Score" maths, with per-hospital module weights:
 *   L (Total per Module)  = sum of (answer score x priority weight) over the module's requested functions
 *   M (Max Module Score)  = sum of the priority weights of those functions
 *   N (Module Weight)     = set for this hospital; the weights of the chosen modules add up to 100
 *   O (Weighted Score)    = N x (L / M)            (so a module never earns more than its weight)
 *   Vendor total          = sum of O               (out of 100)
 * "Not required" functions are not in `reqs` at all. A missing vendor answer scores 0 and is counted in `unanswered`.
 */
export function scoreVendor(vendor: string, reqs: Requirement[], answers: VendorAnswers, cfg: ScoringConfig, weights: Record<string, number>): VendorResult {
  const byDept = new Map<string, DepartmentScore>();
  for (const r of reqs) {
    if (r.desire === 'Not required') continue;
    const weight = weights[r.department];
    if (!(weight > 0)) throw new Error(`No weight configured for department "${r.department}"`);
    const pw = cfg.priorityWeights[r.desire];
    const a = answers[r.id];
    const s = a ? cfg.answerScores[a] : 0;
    let d = byDept.get(r.department);
    if (!d) { d = { department: r.department, weight, total: 0, max: 0, percent: 0, score: 0, unanswered: 0, themes: {}, themeMax: {} }; byDept.set(r.department, d); }
    d.max += pw; d.total += s * pw;
    d.themes[r.theme] = (d.themes[r.theme] ?? 0) + s * pw;
    d.themeMax[r.theme] = (d.themeMax[r.theme] ?? 0) + pw;
    if (!a) d.unanswered++;
  }
  const departments = [...byDept.values()];
  const sum = departments.reduce((t, d) => t + d.weight, 0);
  if (departments.length && Math.abs(sum - 100) > 0.011) throw new Error(`Module weights must add up to 100 (they add up to ${sum})`);
  for (const d of departments) { d.percent = d.max ? d.total / d.max : 0; d.score = d.weight * d.percent; }
  return { vendor, departments, total: departments.reduce((t, d) => t + d.score, 0), unanswered: departments.reduce((t, d) => t + d.unanswered, 0) };
}

/** Best to worst. Equal totals share a rank (1, 1, 3). */
export function rankVendors(results: VendorResult[]): VendorResult[] {
  const sorted = [...results].sort((a, b) => b.total - a.total);
  let rank = 1;
  return sorted.map((r, i) => {
    if (i > 0 && Math.abs(r.total - sorted[i - 1].total) > 1e-9) rank = i + 1;
    return { ...r, rank };
  });
}
