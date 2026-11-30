import { rankVendors, scoreVendor } from './scoring.ts';
import { sheetName, type Cell, type SheetSpec } from './requirementsExport.ts';
import { THEMES } from './themes.ts';
import { GUIDE_ROWS } from './sheetStyle.ts';
import type { Answer, Priority, Requirement, ScoringConfig, VendorResult } from './types';

export interface ServerRequirement { department: string; id: string; kind: string; module: string; theme: string; text: string; desire: string }
/** TopMed's correction of one vendor answer, with the vendor's own answer beside it. */
export interface VendorEdit { answer: string; comment: string; reason: string; by: string; at: string; original: { answer: string; comment: string }; outdated?: boolean }
export interface ServerVendor {
  id: string; name: string; respondent: string; status: string; answered: number; total: number; submittedAt: string;
  /** What scores use: the vendor's answers with TopMed's corrections applied. */
  answers: Record<string, { answer: string; comment: string }>;
  edits?: Record<string, VendorEdit>; outdated?: string[];
  /** TopMed checked this submission (the mark is only valid for the submission it was made on). */
  reviewed?: { by: string; at: string } | null;
}
export const appliedEdits = (v: ServerVendor): number => Object.values(v.edits ?? {}).filter(e => !e.outdated).length;
/** `requirements` and `weights` are the ones that were PUBLISHED (the working copy at that moment), so the scores always match what vendors answered. */
export interface ServerResults { requirements: ServerRequirement[]; weights: Record<string, number>; vendors: ServerVendor[]; comparison?: { by: string; at: string } | null }
export interface Ranked { rank: number; vendor: ServerVendor; result: VendorResult }
export interface Evaluation { ranked: Ranked[]; pending: ServerVendor[]; departments: string[]; weights: Record<string, number>; sheets: SheetSpec[]; warnings: string[] }

export const MAX_VENDOR_COLUMNS = 9;
const r1 = (n: number) => Math.round(n * 10) / 10;
export const colLetter = (n: number): string => { let s = ''; while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); } return s; };
const quote = (name: string) => `'${name.replace(/'/g, "''")}'`;
const LOOKUP = "'Evaluation values'!$B:$C";

/**
 * Scores and ranks the vendors that SUBMITTED (an unanswered item scores 0, so ranking a draft would be unfair), and prepares the
 * working workbook for the hospital's Google Sheet: the same layout as the TFAT workbook, with LIVE formulas.
 */
export function buildEvaluation(r: ServerResults, cfg: ScoringConfig, groupingOf: (id: string) => string = () => '', now = new Date()): Evaluation {
  void now;
  const items = r.requirements.filter(x => x.desire in cfg.priorityWeights);
  const reqs: Requirement[] = items.map(x => ({ id: x.id, department: x.department, theme: x.theme, desire: x.desire as Priority }));
  const departments = [...new Set(items.map(x => x.department))];
  const answersOf = (v: ServerVendor) => Object.fromEntries(Object.entries(v.answers).map(([k, a]) => [k, a.answer as Answer]));
  const submitted = r.vendors.filter(v => v.status === 'submitted'), pending = r.vendors.filter(v => v.status !== 'submitted');
  const byId = new Map(submitted.map(v => [v.id, v]));
  const warnings: string[] = [];
  let ranked: Ranked[] = [];
  try { ranked = rankVendors(submitted.map(v => scoreVendor(v.id, reqs, answersOf(v), cfg, r.weights))).map(res => ({ rank: res.rank!, vendor: byId.get(res.vendor)!, result: res })); }
  catch (e) { warnings.push(`${(e as Error).message}. Fix the weights in Review and weights, then publish again.`); }
  if (items.length === 0) warnings.push('This hospital has no published functions yet.');
  else if (submitted.length === 0) warnings.push('No vendor has submitted yet, so there is nothing to rank.');
  if (pending.length) warnings.push(`${pending.length} vendor${pending.length > 1 ? 's have' : ' has'} not submitted and ${pending.length > 1 ? 'are' : 'is'} not ranked.`);
  if (ranked.length > MAX_VENDOR_COLUMNS) warnings.push(`Only the first ${MAX_VENDOR_COLUMNS} vendors appear in the sheet’s department tabs.`);
  const unknown = [...new Set(items.map(x => x.theme))].filter(t => !(THEMES as readonly string[]).includes(t));
  if (unknown.length) warnings.push(`Unknown theme: ${unknown.join(', ')}. Its points are not shown in the theme columns.`);

  return { ranked, pending, departments, weights: r.weights, warnings, sheets: workingSheets(items, departments, r.weights, ranked, pending, cfg, groupingOf) };
}

function workingSheets(items: ServerRequirement[], departments: string[], weights: Record<string, number>, ranked: Ranked[], pending: ServerVendor[], cfg: ScoringConfig, groupingOf: (id: string) => string): SheetSpec[] {
  const shown = ranked.slice(0, MAX_VENDOR_COLUMNS), V = shown.length, D = departments.length;
  const used = new Set(['ranking', 'evaluation score', 'evaluation values', 'colour guide', 'interview info', 'client answers', 'working copy', 'module weights']);
  const tab = new Map(departments.map(d => [d, sheetName(d, used)]));
  const label = (s: string) => s.slice(0, 80);

  // ---- Evaluation values: every number a score is calculated from
  const values: SheetSpec = {
    name: 'Evaluation values',
    notes: [['Inputs', 'Every score is calculated from the numbers on this tab.'], ['Module weights', 'Set in the app (Review and weights) and they add up to 100. If you change them here, the app writes them again the next time it saves.']],
    columns: [{ header: 'Type', width: 10 }, { header: 'Name', width: 34 }, { header: 'Value', width: 12 }, { header: 'TFAT weight', width: 14 }, { header: 'Note', width: 44 }],
    rows: [
      ...(Object.entries(cfg.answerScores) as [string, number][]).map(([k, v]): Cell[] => ['Answer', k, v, '', 'Score of a vendor answer']),
      ...(Object.entries(cfg.priorityWeights) as [string, number][]).map(([k, v]): Cell[] => ['Priority', k, v, '', 'Weight of a function’s priority']),
      ...departments.map((d): Cell[] => ['Module', d, weights[d], cfg.departmentWeights[d] ?? '', 'Weight of this module in this hospital']),
      ['Check', 'Module weights total (must be 100)', { f: '=SUMIFS($C:$C,$A:$A,"Module")' }, '', ''],
    ],
    style: { bands: true },
  };

  // ---- one tab per department: the TFAT department tab with a column of answers, scores and weighted scores per vendor
  const ans = (k: number) => 8 + k, sc = (k: number) => 8 + V + k, wt = (k: number) => 8 + 2 * V + k;
  const deptTabs: SheetSpec[] = departments.map(dept => {
    const mine = items.filter(x => x.department === dept);
    let customN = 0;
    return {
      name: tab.get(dept)!,
      columns: [{ header: 'No', width: 9 }, { header: 'Module', width: 22 }, { header: 'Theme', width: 26 }, { header: 'Function', width: 70 }, { header: 'Grouping', width: 22 },
        { header: 'Priority', width: 14, kind: 'priority' as const }, { header: 'Priority weight', width: 10 },
        ...shown.map(s => ({ header: label(s.vendor.name), width: 16, kind: 'answer' as const })), ...shown.map(s => ({ header: `${label(s.vendor.name)} score`, width: 12, kind: 'ratio' as const })), ...shown.map(s => ({ header: `${label(s.vendor.name)} weighted`, width: 12 }))],
      rows: mine.map((it, i): Cell[] => {
        const R = i + 2;
        return [it.kind === 'custom' ? `OTH-${++customN}` : it.id, it.module, it.theme, it.text, it.kind === 'custom' ? '' : groupingOf(it.id), it.desire,
          { f: `=IFERROR(VLOOKUP($F${R},${LOOKUP},2,FALSE),0)` },
          ...shown.map(s => s.vendor.answers[it.id]?.answer ?? ''),
          ...shown.map((_, k): Cell => ({ f: `=IFERROR(VLOOKUP(${colLetter(ans(k))}${R},${LOOKUP},2,FALSE),0)` })),
          ...shown.map((_, k): Cell => ({ f: `=$G${R}*${colLetter(sc(k))}${R}` }))];
      }),
      style: { bands: true },
    };
  });

  // ---- Evaluation Score: the TFAT layout. One block per vendor, one row per module, columns D to K = the eight themes
  const evalRows: Cell[][] = [];
  shown.forEach((s, k) => {
    const first = 2 + k * D, last = first + D - 1, W = colLetter(wt(k));
    departments.forEach((dept, j) => {
      const R = first + j, t = quote(tab.get(dept)!);
      evalRows.push([j === 0 ? s.vendor.name : '', j === 0 ? { f: `=SUM(O${first}:O${last})` } : '', dept,
        ...THEMES.map((_, ti): Cell => ({ f: `=SUMIFS(${t}!$${W}:$${W},${t}!$C:$C,${colLetter(4 + ti)}$1)` })),
        { f: `=SUM(D${R}:K${R})` }, { f: `=SUM(${t}!$G:$G)` }, { f: `=IFERROR(VLOOKUP($C${R},${LOOKUP},2,FALSE),0)` }, { f: `=IFERROR(N${R}*(L${R}/M${R}),0)` }]);
    });
  });
  const evaluation: SheetSpec = {
    name: 'Evaluation Score',
    columns: [{ header: 'Vendor Name', width: 26 }, { header: 'Total Weighted Score per Vendor', width: 18, kind: 'score100' as const }, { header: 'Module', width: 30 },
      ...THEMES.map(t => ({ header: t, width: 16 })), { header: 'Total per Module', width: 14 }, { header: 'Max Module Score', width: 14 }, { header: 'Module Weight', width: 13 }, { header: 'Weighted Score', width: 14 }],
    rows: evalRows, style: { groupRows: true },
  };

  // ---- Ranking: submitted vendors, best first, with a live rank
  const lastRanked = 1 + ranked.length;
  const ranking: SheetSpec = {
    name: 'Ranking',
    notes: [['Score', 'Out of 100. A module earns at most its weight. Only vendors who submitted are ranked.'], ['Answers used', 'The vendor’s answers after TopMed’s corrections. The originals stay on the “Response - …” tabs; corrections are on the “Edited - …” tabs.']],
    columns: [{ header: 'Rank', width: 8 }, { header: 'Vendor', width: 30 }, { header: 'Score (out of 100)', width: 18, kind: 'score100' as const }, { header: 'Status', width: 14 }, { header: 'Answered', width: 12 }, { header: 'Corrected by TopMed', width: 20 }],
    rows: [], style: { bands: true },
  };
  const rankRowsStart = (ranking.notes?.length ?? 0) + 3;                 // notes, one blank line, the header, then the data
  ranked.forEach((x, i): void => {
    const R = rankRowsStart + i;
    ranking.rows.push([{ f: `=RANK(C${R},$C$${rankRowsStart}:$C$${rankRowsStart + ranked.length - 1})` }, x.vendor.name,
      i < V ? { f: `='Evaluation Score'!B${2 + i * D}` } : r1(x.result.total), 'Submitted', x.vendor.answered, appliedEdits(x.vendor)]);
  });
  void lastRanked;
  pending.forEach(v => ranking.rows.push(['–', v.name, '', v.status === 'draft' ? 'In progress' : 'Not started', v.answered, '']));

  const guide: SheetSpec = {
    name: 'Colour guide',
    notes: [['How to read the colours', 'Soft colours only: warm for priorities, green to red for answers and scores. The colour follows the number, so it updates when the numbers change.']],
    columns: [{ header: 'Colour', width: 22, kind: 'tag' }, { header: 'Meaning', width: 70 }],
    rows: GUIDE_ROWS.map((r): Cell[] => [...r]),
  };
  return [ranking, evaluation, values, guide, ...deptTabs];
}

export const evaluationFileName = (hospital: string, now = new Date()) =>
  `TopMed_Evaluation_${(hospital.replace(/[\\/:*?"<>|]/g, '').trim().replace(/\s+/g, '_')) || 'Hospital'}_${now.toISOString().slice(0, 10)}.xlsx`;

// ---------- the final report (what TopMed hands to the client): plain values, no formulas
export interface ReportMeta { hospital: string; date: string; version: number; preparedBy: string }
/** Submitted vendors that TopMed has not marked as reviewed (or whose review is outdated). */
export const unreviewedVendors = (r: ServerResults): ServerVendor[] => r.vendors.filter(v => v.status === 'submitted' && !v.reviewed);
export function buildFinalReport(meta: ReportMeta, ev: Evaluation, r: ServerResults): SheetSpec[] {
  const shown = ev.ranked.slice(0, MAX_VENDOR_COLUMNS), name = (s: string) => s.slice(0, 60);
  const summary: SheetSpec = {
    name: 'Summary',
    notes: [['Hospital', meta.hospital], ['Report date', meta.date], ['Requirements version', meta.version <= 1 ? 'original' : `updated (version ${meta.version})`], ['Prepared by', meta.preparedBy],
      ['Vendors compared', String(ev.ranked.length)], ['Score', 'Out of 100. Each module earns at most its weight; the module weights add up to 100.']],
    columns: [{ header: 'Rank', width: 8 }, { header: 'Vendor', width: 32 }, { header: 'Score (out of 100)', width: 18, kind: 'score100' as const }, { header: 'Answered', width: 12 }, { header: 'Answers corrected by TopMed', width: 28 }],
    rows: ev.ranked.map((x): Cell[] => [x.rank, x.vendor.name, r1(x.result.total), x.vendor.answered, appliedEdits(x.vendor)]),
    style: { bands: true },
  };
  const modules: SheetSpec = {
    name: 'By module',
    notes: [['Reading this tab', 'Points earned out of the module’s weight, for each vendor.']],
    columns: [{ header: 'Module', width: 34 }, { header: 'Weight', width: 10 }, ...shown.map(s => ({ header: name(s.vendor.name), width: 16, kind: 'ratio' as const }))],
    rows: ev.departments.map((d): Cell[] => [d, ev.weights[d], ...shown.map(s => r1(s.result.departments.find(x => x.department === d)?.score ?? 0))]),
    style: { bands: true },
  };
  const functions: SheetSpec = {
    name: 'Requested functions',
    notes: [['Reading this tab', 'The functions the hospital asked for, with each vendor’s answer (after TopMed’s corrections).']],
    columns: [{ header: 'Module', width: 28 }, { header: 'Theme', width: 26 }, { header: 'Function', width: 70 }, { header: 'Priority', width: 14, kind: 'priority' as const }, ...shown.map(s => ({ header: name(s.vendor.name), width: 16, kind: 'answer' as const }))],
    rows: r.requirements.filter(x => ev.departments.includes(x.department)).map((x): Cell[] => [x.department, x.theme, x.text, x.desire, ...shown.map(s => s.vendor.answers[x.id]?.answer ?? '')]),
    style: { bands: true },
  };
  return [summary, modules, functions];
}
export const reportFileName = (hospital: string, now = new Date()) => evaluationFileName(hospital, now).replace('TopMed_Evaluation_', 'TopMed_Report_');
