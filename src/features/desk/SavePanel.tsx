import { useMemo, useState } from 'react';
import { toast } from 'sonner';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faFileExcel, faPrint, faTableList, faTriangleExclamation } from '@fortawesome/free-solid-svg-icons';
import { ErrorPanel } from '../../components/ErrorPanel';
import { api } from '../../services/api';
import { getScoring, lookupFunction } from '../../services/catalog';
import { buildEvaluation, buildFinalReport, evaluationFileName, reportFileName, unreviewedVendors, type ServerResults } from '../../services/evaluation';
import { downloadWorkbook } from '../../services/excelExport';
import type { Project } from '../../services/projectModel';
import { fmtDate } from '../../services/requirementsExport';
import type { ScoringConfig } from '../../services/types';
import { useAuth } from '../../store/useAuth';
import { ReportTables } from './ReportTables';
import { toErr, type Err } from './useDeskData';

const card = 'mb-5 rounded-card border border-line bg-white p-6';

/** Stage 5: write the comparison to the hospital's Google Sheet, and produce the final report (Excel, or print / PDF). */
export default function SavePanel({ project, projectId, token, data, onSaved, onGoAnswers }: { project: Project; projectId: string; token: string; data: ServerResults | null; onSaved: () => void; onGoAnswers: () => void }) {
  const who = useAuth(s => s.name || s.email);
  const [writing, setWriting] = useState(false), [error, setError] = useState<Err | null>(null), [written, setWritten] = useState<{ tabs: number; url: string } | null>(null);
  const ev = useMemo(() => (data ? buildEvaluation(data, getScoring() as unknown as ScoringConfig, id => lookupFunction(id)?.grouping ?? '') : null), [data]);
  const todo = data ? unreviewedVendors(data) : [];
  const empty = !ev || ev.sheets.length === 0 || ev.ranked.length === 0;
  const today = new Date().toISOString().slice(0, 10);

  const save = async () => {
    if (!ev) return;
    setWriting(true); setError(null); setWritten(null);
    try { setWritten(await api<{ tabs: number; url: string }>('writeTabs', { projectId, view: ev.sheets }, token)); onSaved(); }
    catch (e) { setError(toErr(e)); } finally { setWriting(false); }
  };
  const excel = async (kind: 'evaluation' | 'report') => {
    if (!ev || !data) return;
    try {
      const name = kind === 'evaluation'
        ? await downloadWorkbook({ fileName: evaluationFileName(project.hospital), sheets: ev.sheets })
        : await downloadWorkbook({ fileName: reportFileName(project.hospital), sheets: buildFinalReport({ hospital: project.hospital || 'Hospital', date: today, version: project.review.version, preparedBy: who || 'TopMed' }, ev, data) });
      toast.success(`File created: ${name}`);
    } catch (e) { console.error(e); setError({ code: 'E-EXPORT-01', message: 'The Excel file could not be created. Your data is safe. Try again.' }); }
  };

  return (
    <div>
      <section className={`${card} no-print`}>
        <h2 className="text-xl font-semibold">Save the comparison</h2>
        <p className="mt-2 text-muted">Writes the ranking, the module scores and one tab per vendor into this hospital’s own Google Sheet, with live formulas. Save again whenever you correct an answer or a vendor changes its submission.</p>
        {data?.comparison && <p className="mt-2 text-sm text-green-800">Last saved by {data.comparison.by} on {fmtDate(data.comparison.at)}.</p>}
        {todo.length > 0 && (
          <div role="alert" className="mt-4 flex flex-wrap items-start gap-3 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
            <FontAwesomeIcon icon={faTriangleExclamation} className="mt-0.5" />
            <p className="min-w-[240px] flex-1"><b>{todo.length} vendor{todo.length > 1 ? 's' : ''} not reviewed yet:</b> {todo.map(v => v.name).join(', ')}. You can still save, but the comparison would include answers nobody has checked.</p>
            <button type="button" onClick={onGoAnswers} className="rounded-xl border border-amber-400 px-3 py-1.5 font-medium hover:bg-amber-100">Go to Vendor answers</button>
          </div>
        )}
        {error && <div className="mt-4"><ErrorPanel title="Could not complete this" code={error.code}><p>{error.message}</p></ErrorPanel></div>}
        {written && (
          <div role="status" className="mt-4 rounded-2xl border border-line border-l-[6px] border-l-green-600 bg-white p-4">
            <h3 className="font-semibold">Comparison saved</h3>
            <p className="mt-1 text-sm">{written.tabs} tabs were written to this hospital’s Google Sheet. <a href={written.url} target="_blank" rel="noreferrer" className="font-semibold text-brand underline">Open it</a></p>
          </div>
        )}
        <div className="mt-4 flex flex-wrap gap-3">
          <button type="button" onClick={() => void save()} disabled={empty || writing} className="rounded-xl bg-brand px-6 py-3 font-semibold text-white hover:bg-brand-dark disabled:opacity-50"><FontAwesomeIcon icon={faTableList} className="mr-2" />{writing ? 'Saving…' : 'Save comparison to the hospital’s Google Sheet'}</button>
        </div>
      </section>

      <section className={`${card} no-print`}>
        <h2 className="text-xl font-semibold">Final report</h2>
        <p className="mt-2 text-muted">A clean copy to hand to the client: ranking, module scores and each vendor’s answers to the requested functions. No formulas, no internal notes.</p>
        <div className="mt-4 flex flex-wrap gap-3">
          <button type="button" onClick={() => void excel('report')} disabled={empty} className="rounded-xl border border-line px-5 py-2.5 font-medium hover:bg-surface disabled:opacity-50"><FontAwesomeIcon icon={faFileExcel} className="mr-2" />Download report (Excel)</button>
          <button type="button" onClick={() => window.print()} disabled={empty} className="rounded-xl border border-line px-5 py-2.5 font-medium hover:bg-surface disabled:opacity-50"><FontAwesomeIcon icon={faPrint} className="mr-2" />Print / Save as PDF</button>
          <button type="button" onClick={() => void excel('evaluation')} disabled={empty} className="rounded-xl border border-line px-5 py-2.5 font-medium hover:bg-surface disabled:opacity-50"><FontAwesomeIcon icon={faFileExcel} className="mr-2" />Download working evaluation (Excel)</button>
        </div>
        <p className="mt-3 text-sm text-muted">“Print / Save as PDF” opens your browser’s print window: choose “Save as PDF” as the printer. Only the report below is printed.</p>
      </section>

      <div className="print-only mb-4">
        <h1 className="text-2xl font-semibold">{project.hospital || 'Hospital'} · vendor comparison</h1>
        <p className="text-sm">Report date {today} · requirements {project.review.version <= 1 ? 'original' : `updated (version ${project.review.version})`} · prepared by {who || 'TopMed'}</p>
      </div>
      {ev && !empty ? <ReportTables ev={ev} /> : <section className={`${card} no-print`}><p className="text-muted">Nothing to save yet. A vendor must submit first.</p></section>}
    </div>
  );
}
