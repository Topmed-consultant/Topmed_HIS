import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faArrowLeft, faArrowRight } from '@fortawesome/free-solid-svg-icons';
import { useProjects } from '../../store/useProjects';
import { getDepartments } from '../../services/catalog';
import { deptSlug, hasData, toggleDepartment, validateSetup, type Issue, type Project } from '../../services/projectModel';
import { ErrorPanel } from '../../components/ErrorPanel';
import { LockBanner } from '../../components/LockBanner';
import { isInterviewLocked } from '../../services/review';
import { setInterviewer } from '../../lib/prefs';
import { ask } from '../../lib/confirm';

const input = 'w-full rounded-xl border border-line bg-surface px-3 py-2.5';

export default function SetupPage() {
  const { id } = useParams();
  const nav = useNavigate();
  const projects = useProjects(s => s.projects);
  const loaded = useProjects(s => s.loaded);
  const update = useProjects(s => s.update);
  const [issues, setIssues] = useState<Issue[]>([]);

  const departments = getDepartments();
  if (!loaded) return <p className="p-8 text-muted">Loading…</p>;
  const project = projects.find(p => p.id === id);
  if (!project) {
    return (
      <main className="mx-auto max-w-3xl px-7 py-8">
        <ErrorPanel title="This interview is not on this device" code="E-NOTFOUND">
          <p>Interviews are stored in the browser that created them. Open the list and pick another one, or use the browser where you started it.</p>
          <Link to="/" className="mt-3 inline-block font-semibold text-brand">Back to all interviews</Link>
        </ErrorPanel>
      </main>
    );
  }
  const edit = (fn: (p: Project) => Project) => update(project.id, fn);
  const selected = new Set(project.departments.map(d => d.department));

  const onToggle = async (name: string, on: boolean) => {
    const d = project.departments.find(x => x.department === name);
    if (!on && d && hasData(d) && !(await ask({ title: `Remove ${name}?`, danger: true, confirmLabel: 'Remove and discard', message: 'It already has recorded answers. Removing it deletes them from this interview.' }))) return;
    edit(p => toggleDepartment(p, name, on));
  };
  const start = () => {
    const found = validateSetup(project);
    setIssues(found);
    if (found.length === 0) nav(`/p/${project.id}/d/${deptSlug(project.departments[0].department)}`);
  };

  return (
    <main className="mx-auto max-w-5xl px-7 py-8">
      <Link to="/" className="text-sm text-muted hover:text-ink"><FontAwesomeIcon icon={faArrowLeft} className="mr-2" />All interviews</Link>
      <h1 className="mt-3 text-3xl font-semibold">Interview setup</h1>
      <div className="mb-6 mt-2 h-1 w-16 rounded bg-brand" />

      <section className="mb-5 rounded-card border border-line bg-white p-7">
        <div className="grid gap-4 md:grid-cols-3">
          <div>
            <label htmlFor="hospital" className="mb-1 block text-sm text-muted">Hospital name *</label>
            <input id="hospital" className={input} value={project.hospital} onChange={e => edit(p => ({ ...p, hospital: e.target.value }))} />
          </div>
          <div>
            <label htmlFor="interviewer" className="mb-1 block text-sm text-muted">TopMed interviewer *</label>
            <input id="interviewer" className={input} value={project.interviewer}
              onChange={e => { setInterviewer(e.target.value); edit(p => ({ ...p, interviewer: e.target.value })); }} />
          </div>
          <div>
            <label className="mb-1 block text-sm text-muted">Interview started</label>
            <input className={`${input} opacity-70`} readOnly
              value={new Date(project.createdAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })} />
          </div>
        </div>
      </section>

      <LockBanner project={project} only="interview" />
      <section className="mb-5 rounded-card border border-line bg-white p-7">
        <h2 className="text-xl font-semibold">Departments in this interview</h2>
        <p className="mb-4 mt-1 text-muted">
          Pick every department the hospital needs. Each one gets its own page, interviewee and function list.
          You can come back later and add more.
        </p>
        <fieldset disabled={isInterviewLocked(project)} className="m-0 min-w-0 border-0 p-0">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {departments.map(d => (
            <label key={d.name}
              className="flex cursor-pointer items-center gap-3 rounded-2xl border border-line p-3.5 has-[:checked]:border-brand has-[:checked]:bg-brand-soft">
              <input type="checkbox" className="h-5 w-5 accent-brand" checked={selected.has(d.name)} onChange={e => onToggle(d.name, e.target.checked)} />
              <span>{d.name}<span className="block text-sm text-muted">{d.functionCount} functions</span></span>
            </label>
          ))}
        </div>
        </fieldset>
      </section>

      {issues.length > 0 && (
        <ErrorPanel title="Setup is not complete" code="E-VAL-02">
          <ul className="list-disc pl-5">{issues.map(i => <li key={i.text}>{i.text}</li>)}</ul>
        </ErrorPanel>
      )}
      <div className="flex justify-end">
        <button type="button" onClick={start} className="rounded-xl bg-brand px-6 py-3 font-semibold text-white hover:bg-brand-dark">
          Start with the first department<FontAwesomeIcon icon={faArrowRight} className="ml-2" />
        </button>
      </div>
    </main>
  );
}
