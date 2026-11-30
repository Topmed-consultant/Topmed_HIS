import type { CatalogFunction } from './catalog';
import { priorityCounts, projectLabel, type Project } from './projectModel.ts';
import { lastReopen, reviewState, versionLabel, versionName } from './review.ts';
import type { ColumnKind, SheetStyle } from './sheetStyle.ts';

/** A cell is text, a number, or a formula ({ f: "=SUM(A1:A3)" }). Formulas are only used in the working workbook. */
export type Cell = string | number | { f: string };
export interface SheetSpec {
  name: string;
  notes?: [string, string][];            // label/value lines printed above the table
  columns: { header: string; width: number; kind?: ColumnKind }[];   // kind colours the column (priorities, vendor answers, scores)
  rows: Cell[][];
  style?: SheetStyle;
}
export interface WorkbookSpec { fileName: string; sheets: SheetSpec[] }

/** "2026-11-04" -> "4 Nov 2026" (typed dates are plain days, so no time zone is involved); full timestamps are shown as local dates. */
export function fmtDate(v: string | null): string {
  if (!v) return '';
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v);
  const d = m ? new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])) : new Date(v);
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', ...(m ? { timeZone: 'UTC' } : {}) });
}

/** Excel sheet names: max 31 chars, none of [ ] : * ? / \ , and unique. */
export function sheetName(raw: string, used: Set<string>): string {
  const base = raw.replace(/[[\]:*?/\\]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 31) || 'Sheet';
  let name = base, n = 2;
  while (used.has(name.toLowerCase())) { const suffix = ` (${n++})`; name = base.slice(0, 31 - suffix.length) + suffix; }
  used.add(name.toLowerCase());
  return name;
}
export function requirementsFileName(p: Project, now = new Date()): string {
  const hospital = projectLabel(p).replace(/[\\/:*?"<>|]/g, '').trim().replace(/\s+/g, '_');
  return `TopMed_Requirements_${hospital}_${now.toISOString().slice(0, 10)}.xlsx`;
}

/**
 * The CLEAN copy: exactly what the client asked for, as recorded in the interview. Two tabs: who and when, and the answers.
 * "Not required" and unanswered functions are counted on the first tab but not listed. The review never changes this copy.
 */
export function buildRequirementsWorkbook(
  p: Project, functionsOf: (department: string) => CatalogFunction[], only?: string[], now = new Date(), dateLabel = 'File created',
): WorkbookSpec {
  const chosen = p.departments.filter(d => !only || only.includes(d.department));
  const info: SheetSpec = {
    name: 'Interview info',
    notes: [['Hospital', projectLabel(p)], ['Copy', 'ORIGINAL - the client’s interview, as recorded. Never changed.'], ['Hospital record started', fmtDate(p.createdAt)], [dateLabel, fmtDate(now.toISOString())]],
    columns: [['Department', 30], ['Interviewer', 24], ['Interviewee', 24], ['Role', 22], ['Interview date', 15], ['Status', 11], ['Must-have', 11], ['Should-have', 12],
      ['Could-have', 11], ['Nice-to-have', 13], ['Not required', 13], ['Unanswered', 12], ['Added by client', 15]].map(([header, width]) => ({ header: header as string, width: width as number })),
    rows: [], style: { bands: true },
  };
  const answers: SheetSpec = {
    name: 'Client answers',
    notes: [['Copy', 'ORIGINAL - the client’s answers exactly as recorded in the interview. This copy is never changed by the review.']],
    columns: [{ header: 'Department', width: 24 }, { header: 'ID', width: 9 }, { header: 'Module', width: 22 }, { header: 'Theme', width: 26 }, { header: 'Function', width: 70 },
      { header: 'Priority', width: 14, kind: 'priority' }, { header: 'Client comment', width: 40 }],
    rows: [], style: { bands: true },
  };
  for (const d of chosen) {
    const fns = functionsOf(d.department);
    const c = priorityCounts(d, fns.map(f => String(f.id)));
    info.rows.push([d.department, d.interviewer, d.intervieweeName, d.intervieweeRole, fmtDate(d.interviewedAt), d.status === 'saved' ? 'Saved' : 'Draft',
      c['Must-have'], c['Should-have'], c['Could-have'], c['Nice-to-have'], c['Not required'], c.unanswered, c.custom]);
    for (const f of fns) {
      const a = d.answers[String(f.id)];
      if (a?.desire && a.desire !== 'Not required') answers.rows.push([d.department, f.id, f.subModule, f.theme, f.text, a.desire, a.comment]);
    }
    d.custom.forEach((x, i) => { if (x.text.trim() && x.desire && x.desire !== 'Not required') answers.rows.push([d.department, `OTH-${i + 1}`, 'Others', x.theme ?? '', x.text, x.desire, x.comment]); });
  }
  return { fileName: requirementsFileName(p, now), sheets: [info, answers] };
}

/**
 * The WORKING copy shown in the hospital's Google Sheet: the client's answers with the review applied, and the module weights.
 * What vendors are asked and how they are scored comes from this copy. The clean copy is never changed.
 */
export function buildWorkingCopySheets(p: Project, functionsOf: (department: string) => CatalogFunction[], tfat: Record<string, number>): SheetSpec[] {
  const st = reviewState(p, functionsOf, tfat), r = p.review;
  const status = st.approved ? `Approved by ${r.approvedBy || 'TopMed'} on ${fmtDate(r.approvedAt)}` : st.stale ? 'Changed after approval: needs approving again' : 'Draft: not approved yet';
  const v = r.version, label = versionLabel(v), reopen = lastReopen(p);
  const working: SheetSpec = {
    name: versionName('Working copy', v),
    notes: [['Copy', v <= 1 ? 'EDITED - the working copy (version 1). The client’s original is on the “Client answers” tab.' : `EDITED - UPDATED working copy (version ${v}). Earlier versions stay on their own tabs.`],
      ['What this is', 'The client’s answers after TopMed’s review. Vendors are asked these functions, and scores use these priorities. Functions set to Not required are left out.'],
      ['Version', `${v} (${label})`], ['Review status', status],
      ...(reopen ? [['Reason for this update', `${reopen.reason} (${reopen.by}, ${fmtDate(reopen.at)})`] as [string, string]] : [])],
    columns: [{ header: 'Department', width: 24 }, { header: 'ID', width: 9 }, { header: 'Module', width: 22 }, { header: 'Theme', width: 26 }, { header: 'Function', width: 70 },
      { header: 'Client priority', width: 14, kind: 'priority' }, { header: 'Working priority', width: 15, kind: 'priority' }, { header: 'Changed in review', width: 16 }, { header: 'Client comment', width: 40 }],
    rows: [], style: { bands: true },
  };
  const custom: Record<string, number> = {};
  for (const i of st.items) {
    const label = i.kind === 'custom' ? `OTH-${(custom[i.department] = (custom[i.department] ?? 0) + 1)}` : i.id;
    working.rows.push([i.department, label, i.module, i.theme ?? '(no theme yet)', i.text, i.clientDesire ?? '', i.desire, i.changed ? 'Yes' : '', i.clientComment]);
  }
  const rows: Cell[][] = st.departments.map(d => [d, tfat[d] ?? '', st.weights.weights[d] ?? 0]);
  const n = rows.length;
  rows.push(['Total', '', { f: `=SUM(C2:C${n + 1})` }], ['Check', '', { f: `=IF(ROUND(C${n + 2},2)=100,"OK - adds up to 100","Must add up to 100")` }]);
  const weights: SheetSpec = {
    name: versionName('Module weights', v),
    columns: [{ header: 'Module', width: 34 }, { header: 'TFAT weight (reference)', width: 22 }, { header: 'Weight for this hospital', width: 24 }],
    rows, style: { bands: true },
  };
  return [working, weights];
}
