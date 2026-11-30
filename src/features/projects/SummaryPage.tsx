import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faFileExcel, faLock } from '@fortawesome/free-solid-svg-icons';
import { useProjects } from '../../store/useProjects';
import { functionsOf } from '../../services/catalog';
import { fmtDate } from '../../services/requirementsExport';
import { deptSlug, priorityCounts, projectLabel, savedCount } from '../../services/projectModel';
import { downloadRequirements } from '../../services/excelExport';
import { finishInterview, finishProblems, interviewState, isLocked } from '../../services/review';
import { useSync } from '../../services/syncEngine';
import { ErrorPanel } from '../../components/ErrorPanel';
import { ProjectSidebar } from '../../components/ProjectSidebar';
import { LockBanner } from '../../components/LockBanner';
import { useAuth } from '../../store/useAuth';
import { ask } from '../../lib/confirm';
import { paths } from '../../app/navigation';
import { rememberCard } from '../hub/lastCard';

const fmt = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : 'not set');
const fmtDay = (v: string | null) => (v ? fmtDate(v) : 'date not entered');
const chip = 'rounded-full bg-surface px-3 py-1 text-sm';

export default function SummaryPage() {
  const { id } = useParams();
  const projects = useProjects(s => s.projects);
  const loaded = useProjects(s => s.loaded);
  const sheetUrls = useSync(s => s.sheetUrls);
  const who = useAuth(s => s.name || s.email);
  const update = useProjects(s => s.update);
  const [busy, setBusy] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [created, setCreated] = useState<string | null>(null);

  if (!loaded) return <p className="p-8 text-muted">Loading…</p>;
  const project = projects.find(p => p.id === id);
  if (!project) {
    return (
      <main className="mx-auto max-w-3xl px-7 py-8">
        <ErrorPanel title="This interview is not on this device" code="E-NOTFOUND">
          <p>Interviews are stored in the browser that created them.</p>
          <Link to="/" className="mt-3 inline-block font-semibold text-brand">Back to all interviews</Link>
        </ErrorPanel>
      </main>
    );
  }
  const fin = interviewState(project.review.history), approved = isLocked(project), problems = finishProblems(project);
  rememberCard(project.id, 'interview');
  const pending = project.departments.filter(d => d.status !== 'saved');
  const ready = project.departments.length > 0 && pending.length === 0;

  const run = async (key: string, only?: string[]) => {
    setBusy(key); setFailed(false); setCreated(null);
    try { setCreated(await downloadRequirements(project, only)); }
    catch (e) { console.error(e); setFailed(true); }
    finally { setBusy(null); }
  };

  return (
    <div className="mx-auto grid max-w-[1360px] gap-6 px-7 py-6 lg:grid-cols-[290px_1fr]">
      <ProjectSidebar project={project} active="summary" />
      <main>
        <section className="mb-5 rounded-card border border-line bg-white p-7">
          <h1 className="text-3xl font-semibold">Interview summary</h1>
          <div className="mb-3 mt-2 h-1 w-16 rounded bg-brand" />
          <p className="text-muted">{projectLabel(project)} · record created by {project.interviewer || 'not set'} · started {fmt(project.createdAt)}</p>

          {id && sheetUrls[id] && <p className="mt-2"><a href={sheetUrls[id]} target="_blank" rel="noreferrer" className="font-semibold text-brand underline">Open this hospital’s Google Sheet</a></p>}
          {project.departments.length === 0 && <p className="mt-6">No departments yet. <Link to={`/p/${project.id}/setup`} className="font-semibold text-brand">Choose departments</Link></p>}
          {project.departments.map(d => {
            const c = priorityCounts(d, functionsOf(d.department).map(f => String(f.id)));
            return (
              <div key={d.department} className="mt-5 grid gap-3 border-t border-line pt-5 md:grid-cols-[1fr_auto]">
                <div>
                  <p className="text-lg font-semibold">{d.department}
                    <span className={`ml-3 rounded-full px-3 py-0.5 text-sm font-medium ${d.status === 'saved' ? 'bg-green-100 text-green-800' : 'bg-surface text-muted'}`}>
                      {d.status === 'saved' ? 'Saved' : 'Draft'}</span></p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    <span className={chip}>Must {c['Must-have']}</span><span className={chip}>Should {c['Should-have']}</span>
                    <span className={chip}>Could {c['Could-have']}</span><span className={chip}>Nice {c['Nice-to-have']}</span>
                    <span className={chip}>Not required {c['Not required']}</span>
                    {c.unanswered > 0 && <span className="rounded-full bg-brand-soft px-3 py-1 text-sm text-brand-dark">Unanswered {c.unanswered}</span>}
                  </div>
                  <p className="mt-2 text-sm text-muted">Interviewee: {d.intervieweeName || 'not entered'}{d.intervieweeRole && `, ${d.intervieweeRole}`} · {fmtDay(d.interviewedAt)} · interviewer {d.interviewer || 'not entered'}</p>
                </div>
                <div className="flex items-start gap-2">
                  <Link to={`/p/${project.id}/d/${deptSlug(d.department)}`} className="rounded-xl border border-line px-4 py-2 font-medium hover:bg-surface">Open</Link>
                  <button type="button" disabled={busy !== null} onClick={() => run(d.department, [d.department])}
                    className="rounded-xl border border-line px-4 py-2 font-medium hover:bg-surface disabled:opacity-50">
                    <FontAwesomeIcon icon={faFileExcel} className="mr-2" />{busy === d.department ? 'Creating…' : 'Excel'}
                  </button>
                </div>
              </div>
            );
          })}
        </section>

        <LockBanner project={project} only="interview" />
        <section className="mb-5 rounded-card border border-line bg-white p-7">
          {fin.finished || approved ? (
            <>
              <h2 className="text-xl font-semibold"><FontAwesomeIcon icon={faLock} className="mr-2 text-ink" />Interview finished</h2>
              <p className="mt-1 text-muted">{fin.finished ? `Finished by ${fin.by || 'TopMed'} on ${fmtDate(fin.at)}. ` : ''}The client’s answers are frozen. TopMed continues in the Evaluation Desk: review and approval, publishing to vendors, vendor answers, comparison.</p>
              <div className="mt-3"><Link to={paths.desk(project.id)} className="inline-block rounded-xl bg-brand px-5 py-2.5 font-semibold text-white hover:bg-brand-dark">Open the Evaluation Desk</Link></div>
            </>
          ) : (
            <>
              <h2 className="text-xl font-semibold">Finish the interview</h2>
              <p className="mt-1 text-muted">When the client’s part is complete, finish the interview. The answers are then frozen: any later correction goes through Review &amp; Approve in the Evaluation Desk, so the original is never lost.</p>
              {problems.length > 0 && <ul className="mt-3 list-disc space-y-1 pl-5 text-sm">{problems.map(p => <li key={p}>To finish: {p}.</li>)}</ul>}
              <div className="mt-4"><button type="button" disabled={problems.length > 0} onClick={async () => {
                if (!(await ask({ title: 'Finish this interview?', confirmLabel: 'Finish interview', message: 'The client’s answers can no longer be changed here. Corrections are made in Review & Approve. Only an admin can reopen the interview, with a written reason.' }))) return;
                update(project.id, p => finishInterview(p, who || 'TopMed'));
              }} className="rounded-xl bg-brand px-5 py-2.5 font-semibold text-white hover:bg-brand-dark disabled:opacity-50">Finish interview</button></div>
            </>
          )}
        </section>
        {pending.length > 0 && project.departments.length > 0 && (
          <ErrorPanel title="Some departments are not saved yet" code="E-VAL-03">
            <p>You can still download the file, but unsaved departments are marked Draft in it.</p>
            <ul className="mt-2 list-disc pl-5">
              {pending.map(d => <li key={d.department}>{d.department} <Link to={`/p/${project.id}/d/${deptSlug(d.department)}`} className="font-semibold text-brand underline">Open it</Link></li>)}
            </ul>
          </ErrorPanel>
        )}
        {ready && (
          <div role="status" className="mb-5 rounded-2xl border border-line border-l-[6px] border-l-green-600 bg-white p-5">
            <h3 className="text-lg font-semibold">All {savedCount(project)} departments are saved</h3>
            <p className="mt-1 text-sm">{fin.finished || approved ? 'The interview is finished.' : 'Next: finish the interview.'}</p>
          </div>
        )}
        {failed && (
          <ErrorPanel title="Could not create the Excel file" code="E-EXPORT-01">
            <p>Your interview data is safe on this device. Press the download button again. If it keeps failing, tell TopMed support and quote this code.</p>
          </ErrorPanel>
        )}
        {created && (
          <div role="status" className="mb-5 rounded-2xl border border-line border-l-[6px] border-l-green-600 bg-white p-5">
            <h3 className="text-lg font-semibold">File created</h3>
            <p className="mt-1 text-sm break-all">{created}</p>
            <p className="mt-1 text-sm text-muted">Look in your Downloads folder and open it once to check it is complete.</p>
          </div>
        )}

        <div className="flex flex-wrap justify-end gap-3">
          <button type="button" disabled={busy !== null || project.departments.length === 0} onClick={() => run('all')}
            className="rounded-xl bg-brand px-6 py-3 font-semibold text-white hover:bg-brand-dark disabled:opacity-50">
            <FontAwesomeIcon icon={faFileExcel} className="mr-2" />{busy === 'all' ? 'Creating…' : 'Download clean copy (Excel)'}
          </button>
        </div>
      </main>
    </div>
  );
}
