import { functionsOf, getScoring } from './catalog';
import { BAND, GROUP, HEADER, LINE, SCORE_RULES, tagTone } from './sheetStyle';
const argb = (hex: string) => `FF${hex.slice(1)}`;
import { buildRequirementsWorkbook, buildWorkingCopySheets, requirementsFileName, type WorkbookSpec } from './requirementsExport';
import type { Project } from './projectModel';

const colRef = (n: number): string => { let o = ''; while (n > 0) { const m = (n - 1) % 26; o = String.fromCharCode(65 + m) + o; n = Math.floor((n - 1) / 26); } return o; };

/** The CLEAN copy: the client's answers as recorded. */
export const downloadRequirements = (project: Project, only?: string[]) => downloadWorkbook(buildRequirementsWorkbook(project, functionsOf, only));
/** The WORKING copy (after the review) with the module weights, next to the clean copy's tabs. */
export const downloadWorkingCopy = (project: Project) => {
  const clean = buildRequirementsWorkbook(project, functionsOf);
  return downloadWorkbook({ fileName: requirementsFileName(project).replace('Requirements', 'WorkingCopy'), sheets: [...clean.sheets, ...buildWorkingCopySheets(project, functionsOf, getScoring().departmentWeights)] });
};

/** Builds a workbook in the browser and starts the download. Formula cells ({ f }) stay live formulas. Returns the file name. */
export async function downloadWorkbook(spec: WorkbookSpec): Promise<string> {
  const ExcelJS = (await import('exceljs')).default;   // loaded on demand: keeps the first page light
  const wb = new ExcelJS.Workbook();
  wb.creator = 'TopMed HIS Selection Tool';
  wb.created = new Date();
  wb.calcProperties = { fullCalcOnLoad: true };            // Excel works the formulas out when the file opens

  for (const s of spec.sheets) {
    const ws = wb.addWorksheet(s.name);
    let r = 1;
    for (const [label, value] of s.notes ?? []) {
      ws.getCell(r, 1).value = label; ws.getCell(r, 1).font = { bold: true, color: { argb: argb(HEADER[0]) } };
      ws.getCell(r, 2).value = value; r++;
    }
    if (s.notes?.length) r++;
    const headerRow = r;
    s.columns.forEach((c, i) => {
      const cell = ws.getCell(r, i + 1);
      cell.value = c.header;
      cell.font = { bold: true, color: { argb: argb(HEADER[1]) } };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: argb(HEADER[0]) } };
      cell.alignment = { vertical: 'middle', horizontal: c.kind ? 'center' : 'left', wrapText: true };
      ws.getColumn(i + 1).width = c.width;
    });
    s.rows.forEach((row, ri) => {
      r++;
      const groupStart = !!s.style?.groupRows && row[0] !== undefined && row[0] !== '';
      s.columns.forEach((col, i) => {
        const v = row[i] ?? '';
        const cell = ws.getCell(r, i + 1);
        cell.value = typeof v === 'object' ? { formula: v.f.replace(/^=/, '') } : v;   // formulas come only from our own builders, never from typed text
        cell.alignment = { vertical: 'top', horizontal: col.kind ? 'center' : 'left', wrapText: true };
        cell.border = { bottom: { style: 'thin', color: { argb: argb(LINE) } } };
        const tone = col.kind === 'priority' || col.kind === 'answer' || col.kind === 'tag' ? tagTone(v) : undefined;
        const fill = tone ? tone[0] : groupStart ? GROUP : s.style?.bands && ri % 2 === 1 ? BAND : undefined;
        if (fill) cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: argb(fill) } };
        cell.font = { color: { argb: argb(tone ? tone[1] : '#2B323A') } };
      });
    });
    if (s.rows.length) {
      s.columns.forEach((col, i) => {
        if (col.kind !== 'score100' && col.kind !== 'ratio') return;
        const ref = `${colRef(i + 1)}${headerRow + 1}:${colRef(i + 1)}${headerRow + s.rows.length}`;
        // ws.addConditionalFormatting({ ref, rules: SCORE_RULES[col.kind].map((rule, k) => ({
        //   type: 'cellIs' as const, priority: k + 1,
        //   operator: rule.from !== null && rule.to !== null ? 'between' as const : rule.from !== null ? 'greaterThanOrEqual' as const : 'lessThan' as const,
        //   formulae: rule.from !== null && rule.to !== null ? [rule.from, rule.to - 0.0001] : [rule.from ?? rule.to],
        //   style: { fill: { type: 'pattern' as const, pattern: 'solid' as const, bgColor: { argb: argb(rule.tone[0]) } }, font: { color: { argb: argb(rule.tone[1]) } } },
        // })) });
                ws.addConditionalFormatting({ ref, rules: SCORE_RULES[col.kind].map((rule, k) => ({
          type: 'cellIs' as const, priority: k + 1,
          operator: (rule.from !== null && rule.to !== null ? 'between' : rule.from !== null ? 'greaterThanOrEqual' : 'lessThan') as 'between',
          formulae: rule.from !== null && rule.to !== null ? [rule.from, rule.to - 0.0001] : [rule.from ?? rule.to],
          style: { fill: { type: 'pattern' as const, pattern: 'solid' as const, bgColor: { argb: argb(rule.tone[0]) } }, font: { color: { argb: argb(rule.tone[1]) } } },
        })) });
      });
    }
    ws.views = [{ state: 'frozen', ySplit: headerRow }];
    ws.autoFilter = { from: { row: headerRow, column: 1 }, to: { row: headerRow, column: s.columns.length } };
    ws.properties.tabColor = { argb: 'FFC98F91' };
  }
  const buffer = await wb.xlsx.writeBuffer();
  const url = URL.createObjectURL(new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
  const a = document.createElement('a');
  a.href = url; a.download = spec.fileName;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return spec.fileName;
}
