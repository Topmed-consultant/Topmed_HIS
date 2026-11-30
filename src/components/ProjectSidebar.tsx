import { Link } from 'react-router-dom';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faLock } from '@fortawesome/free-solid-svg-icons';
import { departmentProgress, deptSlug, projectLabel, type Project } from '../services/projectModel';
import { functionsOf } from '../services/catalog';
import { isInterviewLocked } from '../services/review';

/**
 * The Interview part only (setup, each department, summary). TopMed's own work lives in the Evaluation Desk, a separate one-page workspace.
 * `active` is 'setup', 'summary' or a department slug.
 */
export function ProjectSidebar({ project, active }: { project: Project; active: string }) {
  const locked = isInterviewLocked(project);
  const item = (to: string, key: string, title: string, sub: string, pct?: number) => (
    <Link key={key} to={to} aria-current={active === key ? 'page' : undefined}
      className={`mb-1 block rounded-xl px-3 py-2.5 hover:bg-white/10 ${active === key ? 'bg-white/15 shadow-[inset_3px_0_#E5272B]' : ''}`}>
      {title}
      <span className="block text-sm text-white/60">{sub}</span>
      {pct !== undefined && <span className="mt-1.5 block h-1 overflow-hidden rounded bg-white/20"><span className="block h-full bg-brand" style={{ width: `${pct}%` }} /></span>}
    </Link>
  );
  const head = (title: string, extra?: string) => (
    <>
      <h3 className="flex items-center justify-between px-3 text-lg font-semibold">{title}{extra && <span className="text-xs font-normal text-white/60"><FontAwesomeIcon icon={faLock} className="mr-1" />{extra}</span>}</h3>
      <div className="mx-3 mb-3 mt-2 h-[3px] w-9 bg-brand" />
    </>
  );
  return (
    <aside className="self-start rounded-card bg-ink p-5 text-white lg:sticky lg:top-32">
      {head('Interview steps', locked ? 'finished' : undefined)}
      {item(`/p/${project.id}/setup`, 'setup', 'Hospital and departments', projectLabel(project))}
      {project.departments.map(d => {
        const { answered, total } = departmentProgress(d, functionsOf(d.department).length);
        const slug = deptSlug(d.department);
        return item(`/p/${project.id}/d/${slug}`, slug, d.department,
          d.status === 'saved' ? '✓ Saved' : `${answered} of ${total} reviewed`, d.status === 'saved' ? 100 : total ? (answered / total) * 100 : 0);
      })}
      {item(`/p/${project.id}/summary`, 'summary', 'Summary', 'The client’s answers')}
    </aside>
  );
}
