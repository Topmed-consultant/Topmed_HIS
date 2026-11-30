import { hospitalLive } from '../../services/control';
import { useEffect, useMemo, useRef } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faArrowLeft, faArrowRight, faCheck, faRotate } from '@fortawesome/free-solid-svg-icons';
import { ErrorPanel } from '../../components/ErrorPanel';
import { API_URL } from '../../services/api';
import { functionsOf, getScoring } from '../../services/catalog';
import { deskProgress, deskSteps, firstOpenStep, isStepKey, STEP_KEYS, type StepKey, type StepState } from '../../services/desk';
import { appliedEdits } from '../../services/evaluation';
import { projectLabel } from '../../services/projectModel';
import { isInterviewFinished, reviewState } from '../../services/review';
import { useProjects } from '../../store/useProjects';
import { rememberCard } from '../hub/lastCard';
import AnswersPanel from './AnswersPanel';
import ComparePanel from './ComparePanel';
import PublishPanel from './PublishPanel';
import ReviewPanel from './ReviewPanel';
import SavePanel from './SavePanel';
import { useDeskData } from './useDeskData';

const DOT: Record<StepState, string> = { done: 'bg-green-600 text-white', ready: 'bg-brand text-white', todo: 'bg-line text-muted', blocked: 'bg-amber-200 text-amber-900' };

/** The whole evaluation on ONE page: a progress bar, five stages you can open in any order, and the stage's work below them. The stage is in the address (?step=). */
export default function DeskPage() {
  const { id = '' } = useParams();
  const [sp, setSp] = useSearchParams();
  const project = useProjects(s => s.projects.find(p => p.id === id));
  const loaded = useProjects(s => s.loaded);
  const desk = useDeskData(id);
  const tfat = getScoring().departmentWeights;
  const st = useMemo(() => (project ? reviewState(project, functionsOf, tfat) : null), [project, tfat]);
  useEffect(() => { if (id) rememberCard(id, 'desk'); }, [id]);

  const results = desk.results;
  const submittedVendors = (results?.vendors ?? []).filter(v => v.status === 'submitted');
  const lastChange = submittedVendors.flatMap(v => [v.submittedAt, ...Object.values(v.edits ?? {}).map(e => e.at)]).sort().pop() ?? '';
  const steps = useMemo(() => (st && project ? deskSteps({
    finished: isInterviewFinished(project) || st.locked, approved: st.approved, blockers: st.blockers, changes: st.changes,
    published: hospitalLive(desk.control, project.id).published, submitted: submittedVendors.length, vendors: hospitalLive(desk.control, project.id).vendors,
    reviewed: submittedVendors.filter(v => v.reviewed).length, corrected: submittedVendors.reduce((n, v) => n + appliedEdits(v), 0),
    comparisonSaved: !!results?.comparison && results.comparison.at >= lastChange,
  }) : []), [st, project, desk.control, results, submittedVendors, lastChange]);

  const asked = sp.get('step');
  const first = useRef<StepKey | null>(null);
  if (steps.length && !first.current) first.current = firstOpenStep(steps);
  const step: StepKey = isStepKey(asked) ? asked : (first.current ?? 'review');
  const go = (k: StepKey) => setSp({ step: k }, { replace: false });
  useEffect(() => { if (steps.length && !isStepKey(asked)) setSp({ step }, { replace: true }); }, [steps.length, asked, step, setSp]);
  useEffect(() => { window.scrollTo({ top: 0 }); }, [step]);

  if (!loaded) return <p className="p-8 text-muted">Loading…</p>;
  if (!project || !st) {
    return (
      <main className="mx-auto max-w-3xl px-7 py-8">
        <ErrorPanel title="This interview is not on this device" code="E-NOTFOUND"><p>Interviews are stored in the browser that created them.</p>
          <Link to="/" className="mt-3 inline-block font-semibold text-brand">Back to all interviews</Link></ErrorPanel>
      </main>
    );
  }
  const progress = deskProgress(steps), idx = STEP_KEYS.indexOf(step), prev = STEP_KEYS[idx - 1], next = STEP_KEYS[idx + 1];
  const title = steps.find(s => s.key === step)?.title ?? '';
  const submitted = submittedVendors.length;

  return (
    <div className="mx-auto max-w-[1180px] px-7 pb-12">
      <div className="no-print sticky top-14 z-10 -mx-7 border-b border-line bg-surface/95 px-7 pb-3 pt-4 backdrop-blur">
        <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
          <h1 className="text-2xl font-semibold">Evaluation Desk</h1>
          <span className="text-muted">{projectLabel(project)}</span>
          <span className="ml-auto text-sm text-muted">{progress.done} of {progress.total} stages done · version {project.review.version}
            {API_URL && <button type="button" onClick={() => void desk.reload()} disabled={desk.loading} className="ml-3 font-medium text-brand underline disabled:opacity-50"><FontAwesomeIcon icon={faRotate} className="mr-1" />{desk.loading ? 'Loading…' : 'Refresh'}</button>}</span>
        </div>
        <div role="progressbar" aria-label="Evaluation progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress.percent} className="mt-2 h-2 overflow-hidden rounded-full bg-line">
          <div className="tm-fill h-full rounded-full bg-brand" style={{ width: `${progress.percent}%` }} />
        </div>
        <ol className="mt-3 grid grid-cols-2 gap-2 md:grid-cols-5">
          {steps.map((s, i) => (
            <li key={s.key}>
              <button type="button" aria-current={s.key === step ? 'step' : undefined} onClick={() => go(s.key)}
                className={`flex h-full w-full items-start gap-2.5 rounded-2xl border bg-white p-3 text-left hover:shadow-sm ${s.key === step ? 'border-ink shadow-sm' : 'border-line'} ${s.state === 'todo' ? 'opacity-75' : ''}`}>
                <span className={`flex h-7 w-7 flex-none items-center justify-center rounded-full text-xs font-semibold ${DOT[s.state]}`}>{s.state === 'done' ? <FontAwesomeIcon icon={faCheck} /> : i + 1}</span>
                <span className="min-w-0"><span className="block text-sm font-semibold leading-tight">{s.title}</span><span className="mt-0.5 line-clamp-2 block text-xs text-muted">{s.note}</span></span>
              </button>
            </li>
          ))}
        </ol>
      </div>

      {desk.error && <div className="no-print mt-4"><ErrorPanel title="Could not load the hospital’s data" code={desk.error.code}><p>{desk.error.message}</p></ErrorPanel></div>}
      <main key={step} className="tm-fade mt-5" aria-label={title}>
        {step === 'review' && <ReviewPanel project={project} />}
        {step === 'publish' && <PublishPanel project={project} control={desk.control} token={desk.token} submitted={submitted} onChanged={() => void desk.reload()} />}
        {step === 'answers' && <AnswersPanel projectId={project.id} token={desk.token} data={results} loading={desk.loading} onChanged={() => void desk.reload()} />}
        {step === 'results' && <ComparePanel data={results} loading={desk.loading} error={desk.error} onReload={() => void desk.reload()} onCorrections={() => go('answers')} />}
        {step === 'save' && <SavePanel project={project} projectId={project.id} token={desk.token} data={results} onSaved={() => void desk.reload()} onGoAnswers={() => go('answers')} />}
      </main>

      <nav className="no-print mt-6 flex items-center justify-between text-sm">
        {prev ? <button type="button" onClick={() => go(prev)} className="font-medium text-muted hover:text-ink"><FontAwesomeIcon icon={faArrowLeft} className="mr-2" />{steps[idx - 1]?.title}</button> : <span />}
        {next ? <button type="button" onClick={() => go(next)} className="font-medium hover:text-brand">{steps[idx + 1]?.title}<FontAwesomeIcon icon={faArrowRight} className="ml-2" /></button> : <span />}
      </nav>
    </div>
  );
}
