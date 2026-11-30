import { Link, useParams } from 'react-router-dom';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faArrowRight, faCheck, faLock } from '@fortawesome/free-solid-svg-icons';
import receptionImg from '../../assets/reception.webp';
import modelImg from '../../assets/model.webp';
import { ErrorPanel } from '../../components/ErrorPanel';
import { projectLabel, savedCount } from '../../services/projectModel';
import { interviewState, isLocked } from '../../services/review';
import { useProjects } from '../../store/useProjects';
import { paths } from '../../app/navigation';
import { lastCard } from './lastCard';

function ChoiceCard({ to, img, alt, title, text, note, ok, tag }: { to: string; img: string; alt: string; title: string; text: string; note: string; ok: boolean; tag: boolean }) {
  return (
  <Link to={to} className="tm-lift group block overflow-hidden rounded-card border border-line bg-white">
    <div className="relative h-40 overflow-hidden bg-surface sm:h-48">
      <img src={img} alt={alt} loading="lazy" decoding="async" className="h-full w-full object-cover object-right transition-transform duration-500 group-hover:scale-[1.03]" />
      {tag && <span className="absolute left-4 top-4 rounded-full bg-white/90 px-3 py-1 text-xs font-medium shadow-sm">Last opened</span>}
    </div>
    <div className="p-6">
      <h2 className="text-2xl font-semibold">{title}</h2>
      <div className="mb-3 mt-2 h-1 w-12 rounded bg-brand" />
      <p className="text-muted">{text}</p>
      <p className="mt-4 flex items-center gap-2 text-sm font-medium"><span className={`flex h-5 w-5 items-center justify-center rounded-full text-[11px] ${ok ? 'bg-green-600 text-white' : 'bg-line text-muted'}`}><FontAwesomeIcon icon={ok ? (title === 'Interview' ? faCheck : faLock) : faArrowRight} /></span>{note}</p>
      <p className="mt-4 font-semibold text-brand group-hover:underline">Open {title}<FontAwesomeIcon icon={faArrowRight} className="ml-2" /></p>
    </div>
  </Link>
  );
}

/** Opening a hospital: two clear choices, so nobody walks through the whole flow again. */
export default function HubPage() {
  const { id = '' } = useParams();
  const project = useProjects(s => s.projects.find(p => p.id === id));
  const loaded = useProjects(s => s.loaded);
  if (!loaded) return <p className="p-8 text-muted">Loading…</p>;
  if (!project) {
    return (
      <main className="mx-auto max-w-3xl px-7 py-8">
        <ErrorPanel title="This interview is not on this device" code="E-NOTFOUND"><p>Interviews are stored in the browser that created them.</p>
          <Link to="/" className="mt-3 inline-block font-semibold text-brand">Back to all interviews</Link></ErrorPanel>
      </main>
    );
  }
  const fin = interviewState(project.review.history), locked = isLocked(project), last = lastCard(project.id);
  const interviewNote = fin.finished || locked ? 'Finished · the client’s answers are frozen' : project.departments.length === 0 ? 'Not started: choose the departments' : `${savedCount(project)} of ${project.departments.length} departments saved`;
  const deskNote = locked ? `Approved and locked · version ${project.review.version}` : fin.finished ? 'Ready for review and approval' : 'Opens fully once the interview is finished';
  const toInterview = project.departments.length === 0 ? paths.setup(project.id) : fin.finished || locked ? paths.summary(project.id) : paths.setup(project.id);

  return (
    <main className="mx-auto max-w-5xl px-7 pb-12 pt-6">
      <div className="relative overflow-hidden rounded-card border border-line bg-white px-7 py-8">
        
        <div className="relative">
          <p className="text-sm text-muted">Hospital</p>
          <h1 className="text-3xl font-semibold">{projectLabel(project)}</h1>
          <div className="mt-2 h-1 w-16 rounded bg-brand" />
          <p className="mt-3 max-w-xl text-muted">Choose where to work. The interview is the client’s part; the Evaluation Desk is TopMed’s part: review, approve, publish, check vendor answers and compare.</p>
        </div>
      </div>
      <div className="mt-5 grid gap-5 md:grid-cols-2">
        <ChoiceCard to={toInterview} img={receptionImg} alt="A bright, quiet hospital reception with a single red line" title="Interview" text="Record the client’s requirements department by department, then finish the interview." note={interviewNote} ok={fin.finished || locked} tag={last === 'interview'} />
        <ChoiceCard to={paths.desk(project.id)} img={modelImg} alt="An architectural model of a hospital with a red outline" title="Evaluation Desk" text="Review and approve, publish to vendors, check their answers, compare and save." note={deskNote} ok={locked} tag={last === 'desk'} />
      </div>
    </main>
  );
}
