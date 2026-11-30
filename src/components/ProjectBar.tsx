import { Link, useLocation, useMatch } from 'react-router-dom';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faChevronLeft } from '@fortawesome/free-solid-svg-icons';
import { useProjects } from '../store/useProjects';
import { projectLabel } from '../services/projectModel';
import { interviewState, isLocked } from '../services/review';
import { paths } from '../app/navigation';

/**
 * The strip under the header: where you are (‹ Hospitals / the hospital / the part), with the small back arrow at its start,
 * and a switch between the hospital's two parts. Shown on every page that belongs to one hospital.
 */
export function ProjectBar() {
  const m = useMatch('/p/:id/*');
  const loc = useLocation();
  const id = m?.params.id ?? '';
  const project = useProjects(s => s.projects.find(p => p.id === id));
  if (!m || !project) return null;
  const rest = loc.pathname.replace(`/p/${id}`, '').replace(/^\//, '');
  const part: 'hub' | 'desk' | 'interview' | 'other' = rest === '' ? 'hub' : rest.startsWith('desk') ? 'desk' : rest.startsWith('conflict') ? 'other' : 'interview';
  const fin = interviewState(project.review.history).finished || isLocked(project);
  const interviewHome = project.departments.length && fin ? paths.summary(id) : paths.setup(id);
  const back = part === 'hub' ? paths.projects() : paths.hub(id);
  const sw = (to: string, label: string, on: boolean) => (
    <Link to={to} aria-current={on ? 'page' : undefined} className={`rounded-full px-3.5 py-1 text-sm font-medium ${on ? 'bg-ink text-white' : 'text-muted hover:bg-white hover:text-ink'}`}>{label}</Link>
  );
  return (
    <div className="no-print border-b border-line bg-surface">
      <div className="mx-auto flex max-w-[1360px] flex-wrap items-center gap-x-3 gap-y-1 px-7 py-2">
        <Link to={back} aria-label={part === 'hub' ? 'Back to all hospitals' : 'Back to the hospital'} title="Back" className="flex h-8 w-8 items-center justify-center rounded-full text-muted hover:bg-white hover:text-ink"><FontAwesomeIcon icon={faChevronLeft} /></Link>
        <nav aria-label="You are here" className="flex min-w-0 items-center gap-2 text-sm text-muted">
          <Link to={paths.projects()} className="hover:text-ink">Hospitals</Link><span aria-hidden="true">/</span>
          {part === 'hub' ? <span className="truncate font-medium text-ink">{projectLabel(project)}</span> : <Link to={paths.hub(id)} className="truncate hover:text-ink">{projectLabel(project)}</Link>}
          {part !== 'hub' && part !== 'other' && <><span aria-hidden="true">/</span><span className="font-medium text-ink">{part === 'desk' ? 'Evaluation Desk' : 'Interview'}</span></>}
        </nav>
        {part !== 'other' && <div className="ml-auto inline-flex rounded-full bg-line/60 p-0.5">{sw(interviewHome, 'Interview', part === 'interview')}{sw(paths.desk(id), 'Evaluation Desk', part === 'desk')}</div>}
      </div>
    </div>
  );
}
