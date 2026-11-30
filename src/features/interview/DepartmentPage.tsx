import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { toast } from 'sonner';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faArrowRight, faPlus, faTrash } from '@fortawesome/free-solid-svg-icons';
import { useProjects } from '../../store/useProjects';
import { functionsOf } from '../../services/catalog';
import {
  addCustom, deptSlug, departmentProgress, neighbour, removeCustom, saveDepartment, setComment, setDesire,
  setInterviewee, todayLocal, updateCustom, validateDepartment, type Issue,
} from '../../services/projectModel';
import type { Desire } from '../../services/types';
import { THEMES } from '../../services/themes';
import { ErrorPanel } from '../../components/ErrorPanel';
import { LockBanner } from '../../components/LockBanner';
import { isInterviewLocked } from '../../services/review';
import { PrioritySelect } from '../../components/PrioritySelect';
import { ProjectSidebar } from '../../components/ProjectSidebar';
import { ask } from '../../lib/confirm';
import { FunctionRow } from './FunctionRow';

const field = 'w-full rounded-xl border border-line bg-surface px-3 py-2.5';
type Show = 'all' | 'unanswered' | 'required';

export default function DepartmentPage() {
  const { id, slug = '' } = useParams();
  const nav = useNavigate();
  const projects = useProjects(s => s.projects);
  const loaded = useProjects(s => s.loaded);
  const update = useProjects(s => s.update);
  const flush = useProjects(s => s.flush);

  const project = projects.find(p => p.id === id);
  const dept = project?.departments.find(d => deptSlug(d.department) === slug);
  const name = dept?.department;
  const pid = project?.id;
  const fns = useMemo(() => (name ? functionsOf(name) : []), [name]);
  const themes = useMemo(() => [...new Set(fns.map(f => f.theme))].sort(), [fns]);


  const [q, setQ] = useState('');
  const [theme, setTheme] = useState('');
  const [show, setShow] = useState<Show>('all');
  const [issues, setIssues] = useState<Issue[]>([]);
  const [outcome, setOutcome] = useState<'ok' | 'failed' | null>(null);
  const listTop = useRef<HTMLDivElement>(null);

  useEffect(() => { setQ(''); setTheme(''); setShow('all'); setIssues([]); setOutcome(null); window.scrollTo(0, 0); }, [slug]);

  const onDesire = useCallback((fid: string, v: Desire) => { if (pid && name) update(pid, p => setDesire(p, name, fid, v)); }, [pid, name, update]);
  const onComment = useCallback((fid: string, t: string) => { if (pid && name) update(pid, p => setComment(p, name, fid, t)); }, [pid, name, update]);

  const answers = dept?.answers;
  const visible = useMemo(() => fns.filter(f => {
    const e = answers?.[String(f.id)];
    if (theme && f.theme !== theme) return false;
    if (show === 'unanswered' && e?.desire) return false;
    if (show === 'required' && (!e?.desire || e.desire === 'Not required')) return false;
    return !q || `${f.text} ${f.grouping}`.toLowerCase().includes(q.toLowerCase());
  }), [fns, answers, q, theme, show]);

  if (!loaded) return <p className="p-8 text-muted">Loading…</p>;
  if (!project || !dept || !name || !pid) {
    return (
      <main className="mx-auto max-w-3xl px-7 py-8">
        <ErrorPanel title={project ? 'This department is not part of the interview' : 'This interview is not on this device'} code="E-NOTFOUND">
          <p>{project ? 'Add it from the setup page.' : 'Interviews are stored in the browser that created them.'}</p>
          <Link to={project ? `/p/${project.id}/setup` : '/'} className="mt-3 inline-block font-semibold text-brand">
            {project ? 'Go to setup' : 'Back to all interviews'}
          </Link>
        </ErrorPanel>
      </main>
    );
  }

  const edit = (fn: Parameters<typeof update>[1]) => update(pid, fn);
  const { answered, total } = departmentProgress(dept, fns.length);
  const next = neighbour(project, name, 1);
  const nextPath = next ? `/p/${pid}/d/${deptSlug(next.department)}` : `/p/${pid}/summary`;

  const save = async () => {
    const found = validateDepartment(dept, fns.map(f => String(f.id)));
    setIssues(found); setOutcome(null);
    if (found.length) return;
    edit(p => saveDepartment(p, name));
    await flush();                                  // wait for the disk write before claiming success
    setOutcome(useProjects.getState().save === 'failed' ? 'failed' : 'ok');
    const noTheme = dept.custom.filter(c => c.text.trim() && !c.theme).length;
    if (noTheme) toast.warning(`${noTheme} added requirement${noTheme > 1 ? 's have' : ' has'} no theme yet. Choose it here or in the review: vendors cannot receive it until it has a theme.`, { duration: 9000 });
  };
  const showUnanswered = () => { setShow('unanswered'); setQ(''); setTheme(''); listTop.current?.scrollIntoView({ behavior: 'smooth' }); };

  return (
    <div className="mx-auto grid max-w-[1360px] gap-6 px-7 py-6 lg:grid-cols-[290px_1fr]">
      <ProjectSidebar project={project} active={slug} />
      <main>
        <LockBanner project={project} only="interview" />
        <fieldset disabled={isInterviewLocked(project)} className="m-0 min-w-0 border-0 p-0">
        <section className="mb-5 rounded-card border border-line bg-white p-7">
          <div className="flex items-center gap-3">
            <h1 className="text-3xl font-semibold">{name}</h1>
            <span className={`rounded-full px-3 py-1 text-sm font-medium ${dept.status === 'saved' ? 'bg-green-100 text-green-800' : 'bg-surface text-muted'}`}>
              {dept.status === 'saved' ? 'Saved' : 'Draft'}
            </span>
          </div>
          <div className="mb-5 mt-2 h-1 w-16 rounded bg-brand" />
          <p className="mb-4 text-sm text-muted">Type the interview details by hand. They are kept exactly as typed. Hospital: {project.hospital || 'not set'}.</p>
          <div className="grid gap-4 md:grid-cols-2">
            <div><label htmlFor="pname" className="mb-1 block text-sm text-muted">Interviewee name *</label>
              <input id="pname" className={field} autoComplete="off" value={dept.intervieweeName} onChange={e => edit(p => setInterviewee(p, name, 'intervieweeName', e.target.value))} /></div>
            <div><label htmlFor="prole" className="mb-1 block text-sm text-muted">Interviewee role *</label>
              <input id="prole" className={field} autoComplete="off" value={dept.intervieweeRole} onChange={e => edit(p => setInterviewee(p, name, 'intervieweeRole', e.target.value))} /></div>
            <div><label htmlFor="pint" className="mb-1 block text-sm text-muted">TopMed interviewer *</label>
              <input id="pint" className={field} autoComplete="off" value={dept.interviewer} onChange={e => edit(p => setInterviewee(p, name, 'interviewer', e.target.value))} /></div>
            <div><label htmlFor="pdate" className="mb-1 block text-sm text-muted">Interview date *</label>
              <input id="pdate" type="date" max={todayLocal()} className={field} value={dept.interviewedAt ?? ''} onChange={e => edit(p => setInterviewee(p, name, 'interviewedAt', e.target.value))} /></div>
          </div>
        </section>

        <section className="mb-5 rounded-card border border-line bg-white p-7">
          <div ref={listTop} className="mb-3 flex flex-wrap items-center gap-3">
            <input type="search" aria-label="Search functions" placeholder="Search functions" className={`${field} min-w-[200px] flex-1`} value={q} onChange={e => setQ(e.target.value)} />
            <select aria-label="Filter by theme" className={`${field} w-auto`} value={theme} onChange={e => setTheme(e.target.value)}>
              <option value="">All themes</option>{themes.map(t => <option key={t}>{t}</option>)}
            </select>
            <select aria-label="Show" className={`${field} w-auto`} value={show} onChange={e => setShow(e.target.value as Show)}>
              <option value="all">All functions</option><option value="unanswered">Unanswered only</option><option value="required">Required only</option>
            </select>
          </div>
          <div className="mb-2 flex items-center gap-3 text-sm text-muted">
            <span>{answered} of {total} reviewed</span>
            <span className="h-1.5 flex-1 overflow-hidden rounded bg-surface"><span className="block h-full bg-brand transition-[width]" style={{ width: `${total ? (answered / total) * 100 : 0}%` }} /></span>
          </div>
          {visible.length === 0
            ? <p className="py-6 text-muted">No functions match. Clear the search or filters to see them all.</p>
            : visible.map(f => <FunctionRow key={f.id} fn={f} entry={answers?.[String(f.id)]} onDesire={onDesire} onComment={onComment} />)}
        </section>

        <section className="mb-5 rounded-card border border-line bg-white p-7">
          <h2 className="text-xl font-semibold">Other requirements</h2>
          <p className="mb-2 mt-1 text-muted">Anything the client needs that is not in the list above.</p>
          {dept.custom.map(c => (
            <div key={c.id} className="grid gap-3 border-t border-line py-4 md:grid-cols-[1fr_auto_auto] md:gap-x-4">
              <textarea rows={2} className={field} placeholder="Describe the requirement" aria-label="Requirement description" value={c.text}
                onChange={e => edit(p => updateCustom(p, name, c.id, { text: e.target.value }))} />
              <PrioritySelect label="Priority for added requirement" value={c.desire} onChange={v => edit(p => updateCustom(p, name, c.id, { desire: v }))} />
              <button type="button" aria-label="Remove requirement" className="self-start rounded-xl border border-line px-3 py-2 text-muted hover:text-brand"
                onClick={async () => { if (!c.text.trim() || await ask({ title: 'Remove this requirement?', message: 'It will be deleted from this department.', confirmLabel: 'Remove', danger: true })) edit(p => removeCustom(p, name, c.id)); }}>
                <FontAwesomeIcon icon={faTrash} /></button>
              <select aria-label="Theme for added requirement" className={`${field} md:col-span-3`} value={c.theme ?? ''}
                onChange={e => edit(p => updateCustom(p, name, c.id, { theme: e.target.value || null }))}>
                <option value="">Theme: choose later (needed before publishing)</option>{THEMES.map(t => <option key={t}>{t}</option>)}
              </select>
              <input className="rounded-xl border border-dashed border-line bg-transparent px-3 py-2 md:col-span-3" placeholder="Comment (optional)" aria-label="Comment for added requirement"
                value={c.comment} onChange={e => edit(p => updateCustom(p, name, c.id, { comment: e.target.value }))} />
            </div>
          ))}
          <button type="button" onClick={() => edit(p => addCustom(p, name))} className="mt-2 rounded-xl border border-line px-4 py-2 font-medium hover:bg-surface">
            <FontAwesomeIcon icon={faPlus} className="mr-2" />Add a requirement
          </button>
        </section>
        </fieldset>

        {issues.length > 0 && (
          <ErrorPanel title={`${name} is not ready to save`} code="E-VAL-01">
            <ul className="list-disc pl-5">
              {issues.map(i => (
                <li key={i.text}>{i.text}{i.action === 'show-unanswered' && <> <button type="button" onClick={showUnanswered} className="font-semibold text-brand underline">Show them</button></>}</li>
              ))}
            </ul>
          </ErrorPanel>
        )}
        {outcome === 'failed' && (
          <ErrorPanel title="Could not save on this device" code="E-STORE-01">
            <p>Your answers are still on screen, but the browser refused to store them. Do not close this page. Check that the browser is not in private mode, then press Save again.</p>
          </ErrorPanel>
        )}
        {outcome === 'ok' && dept.status === 'saved' && (
          <div role="status" className="mb-5 rounded-2xl border border-line border-l-[6px] border-l-green-600 bg-white p-5">
            <h3 className="text-lg font-semibold">{name} saved <code className="ml-3 rounded-md bg-surface px-2 py-0.5 text-xs font-normal">Saved on this device</code></h3>
            <p className="mt-1 text-sm">{answered} requirements recorded.</p>
            <button type="button" onClick={() => nav(nextPath)} className="mt-3 rounded-xl bg-brand px-5 py-2.5 font-semibold text-white hover:bg-brand-dark">
              {next ? `Continue to ${next.department}` : 'Review the summary'}<FontAwesomeIcon icon={faArrowRight} className="ml-2" />
            </button>
          </div>
        )}

        <div className="flex flex-wrap justify-end gap-3">
          <button type="button" onClick={save} disabled={isInterviewLocked(project)} className="rounded-xl bg-brand px-6 py-3 font-semibold text-white hover:bg-brand-dark disabled:opacity-50">Save department</button>
        </div>
      </main>
    </div>
  );
}
