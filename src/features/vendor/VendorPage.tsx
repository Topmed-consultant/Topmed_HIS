import { useEffect, useMemo, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { toast } from 'sonner';
import { ask } from '../../lib/confirm';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faArrowLeft, faArrowRight, faCircleCheck, faCircleQuestion, faHouse } from '@fortawesome/free-solid-svg-icons';
import logo from '../../assets/topmed-logo.svg';
import { ErrorPanel } from '../../components/ErrorPanel';
import { missingComments } from '../../services/vendorRules';
import { API_URL } from '../../services/api';
import { useVendorSession } from '../../services/vendorSession';
import { useVendor } from '../../store/useVendor';
import { VendorRow } from './VendorRow';

const SYNC = { 'saved-local': ['bg-amber-500', 'Saved on this device'], syncing: ['bg-amber-500', 'Saving…'], synced: ['bg-green-600', 'Draft saved'],
  offline: ['bg-brand', 'Offline – saved on this device'], error: ['bg-brand', 'Not saved – tap to retry'] } as const;

export default function VendorPage() {
  const { token, vendorName, respondent, logout } = useVendor();
  const s = useVendorSession();
  const [active, setActive] = useState(0);
  const [onlyOpen, setOnlyOpen] = useState(false);
  const [typed, setTyped] = useState('');
  const [checked, setChecked] = useState(false);
  const [submitFailed, setSubmitFailed] = useState<{ code: string; message: string } | null>(null);
  useEffect(() => {                                                       // offline is a warning: a toast, not a page message
    if (s.sync === 'offline') toast.warning('You are offline', { id: 'v-offline', duration: 8000, description: 'Keep answering. Everything is saved on this device and is sent when the connection returns.' });
    else if (s.sync === 'synced') toast.dismiss('v-offline');
  }, [s.sync]);

  useEffect(() => { if (token) { s.reset(); void s.load(); } }, [token]);                      // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!token) return;
    const every = setInterval(() => void s.poll(), s.phase === 'request' ? 60_000 : 30_000);     // waiting screens check a bit more often
    const warn = (e: BeforeUnloadEvent) => { if (useVendorSession.getState().dirty) e.preventDefault(); };
    window.addEventListener('beforeunload', warn);
    return () => { clearInterval(every); window.removeEventListener('beforeunload', warn); };
  }, [token, s.phase]);                                                                         // eslint-disable-line react-hooks/exhaustive-deps

  const dept = s.departments[Math.min(active, Math.max(0, s.departments.length - 1))];
  const open = useMemo(() => s.departments.map(d => ({ department: d.department, n: d.items.filter(i => !s.answers[i.id]?.answer).length })), [s.departments, s.answers]);
  const rows = dept ? dept.items.filter(i => !onlyOpen || !s.answers[i.id]?.answer) : [];
  const total = s.departments.reduce((t, d) => t + d.items.length, 0), done = total - open.reduce((t, x) => t + x.n, 0);
  const locked = s.status === 'submitted';
  const lacking = useMemo(() => missingComments(s.answers), [s.answers]);

  if (!API_URL) return <Navigate to="/" replace />;
  if (!token) return <Navigate to="/vendor/login" replace />;

  const submit = async () => {
    setChecked(true);
    if (open.some(x => x.n > 0) || lacking.length) return;
    if (!(await ask({ title: 'Submit your response?', confirmLabel: 'Submit', message: 'You will not be able to change it afterwards unless TopMed reopens it.' }))) return;
    const ok = await s.submit();
    if (ok) setSubmitFailed(null);
    else { const g = useVendorSession.getState(); setSubmitFailed({ code: g.sync === 'offline' ? 'E-NET-01' : 'E-SYNC-01', message: g.message ?? 'TopMed did not confirm your submission.' }); }
  };
  const signOut = async () => { if (s.dirty && !(await ask({ title: 'Sign out?', danger: true, confirmLabel: 'Sign out anyway', message: 'Some answers have not reached TopMed yet. They stay on this device.' }))) return; logout(); };
  const [dot, label] = SYNC[s.sync];

  return (
    <>
      <header className="sticky top-0 z-10 flex flex-wrap items-center gap-4 border-b border-line bg-white px-7 py-3">
        <Link to="/vendor" aria-label="Vendor portal home"><img src={logo} alt="TopMed" className="h-9" /></Link>
        <Link to="/vendor" className="rounded-xl border border-line px-4 py-2 text-sm font-medium hover:bg-surface"><FontAwesomeIcon icon={faHouse} className="mr-2" />Home</Link>
        {s.phase === 'request' && s.code && <button type="button" onClick={() => s.leave()} className="rounded-xl border border-line px-4 py-2 text-sm font-medium hover:bg-surface" title="Back to your list of codes">Code <b>{s.code}</b> · change</button>}
        <span className="flex-1 font-medium">Vendor portal · {vendorName}<span className="ml-2 text-sm font-normal text-muted">{respondent}</span></span>
        {s.phase === 'request' && !locked && !s.closed && (
          <button type="button" onClick={() => void s.retrySync()} title={s.message ?? ''} role="status" aria-live="polite" className="inline-flex items-center gap-2 rounded-full bg-surface px-3.5 py-1.5 text-sm font-medium">
            <span className={`h-2.5 w-2.5 rounded-full ${dot}`} />{label}</button>)}
        <Link to="/vendor/help" className="rounded-xl border border-line px-4 py-2 text-sm font-medium hover:bg-surface"><FontAwesomeIcon icon={faCircleQuestion} className="mr-2" />Help</Link>
        <button type="button" onClick={() => void signOut()} className="rounded-xl border border-line px-4 py-2 text-sm font-medium hover:bg-surface">Sign out</button>
      </header>

      {s.phase === 'loading' && <p className="p-8 text-muted">Loading…</p>}
      {s.phase === 'error' && (
        <main className="mx-auto max-w-2xl px-7 py-8">
          <ErrorPanel title="Could not load the request" code="E-NET-01"><p>{s.message}</p>
            <button type="button" onClick={() => void s.load()} className="mt-3 font-semibold text-brand underline">Try again</button></ErrorPanel>
        </main>)}
      {s.phase === 'choose' && (
        <main className="mx-auto max-w-2xl px-7 py-10">
          <div className="rounded-card border border-line bg-white p-8">
            <h1 className="text-2xl font-semibold">Choose a request</h1>
            <div className="mb-4 mt-2 h-1 w-16 rounded bg-brand" />
            <p className="text-muted">Each code is one hospital request TopMed gave you. Answers are kept separately for every code.</p>
            {s.message && <div className="mt-4"><ErrorPanel title="That code did not work" code="E-VND-07"><p>{s.message}</p></ErrorPanel></div>}
            <ul className="mt-4 divide-y divide-line rounded-xl border border-line">
              {s.hospitals.map(h => (
                <li key={h.code} className="flex flex-wrap items-center gap-3 px-4 py-3">
                  <code className="rounded bg-surface px-2.5 py-1 text-lg font-semibold">{h.code}</code>
                  <span className="mr-auto text-sm text-muted">{h.status === 'submitted' ? 'Submitted' : h.status === 'draft' ? `${h.answered} of ${h.items} answered` : `${h.items} requirements · not started`}{h.state === 'closed' && ' · closed by TopMed'}</span>
                  <button type="button" onClick={() => void s.pick(h.code)} className="rounded-xl bg-brand px-4 py-2 font-semibold text-white hover:bg-brand-dark">{h.state === 'closed' ? 'View' : h.status === 'submitted' ? 'View' : 'Open'}</button>
                </li>))}
            </ul>
            <form className="mt-5 flex flex-wrap gap-3" onSubmit={e => { e.preventDefault(); if (typed.trim()) void s.pick(typed); }}>
              <label htmlFor="hcode" className="sr-only">Hospital code</label>
              <input id="hcode" autoComplete="off" className="min-w-[200px] flex-1 rounded-xl border border-line bg-surface px-3 py-2.5 uppercase" placeholder="Or type a code, for example H-4F7K" value={typed} onChange={e => setTyped(e.target.value)} />
              <button type="submit" disabled={!typed.trim()} className="rounded-xl border border-line px-5 py-2.5 font-semibold hover:bg-surface disabled:opacity-50">Open code</button>
            </form>
          </div>
        </main>)}
      {s.phase === 'waiting' && (
        <main className="mx-auto max-w-2xl px-7 py-16 text-center">
          <div className="rounded-card border border-line bg-white p-10">
            <h1 className="text-2xl font-semibold">Waiting for the next request</h1>
            <div className="mx-auto my-4 h-1 w-16 rounded bg-brand" />
            <p className="text-muted">TopMed will open the next hospital request shortly. This page checks automatically. You do not need to refresh it.</p>
            {s.message && <p className="mt-4 text-sm">{s.message}</p>}
          </div>
        </main>)}

      {s.phase === 'request' && locked && s.receipt && (
        <main className="mx-auto max-w-2xl px-7 py-12">
          <div role="status" className="rounded-card border border-line border-l-[6px] border-l-green-600 bg-white p-8">
            <h1 className="text-2xl font-semibold"><FontAwesomeIcon icon={faCircleCheck} className="mr-3 text-green-600" />Submission confirmed</h1>
            <p className="mt-3">Receipt <code className="rounded bg-surface px-2 py-0.5">{s.receipt.receiptId}</code></p>
            <p className="mt-1 text-muted">{s.receipt.answered} of {s.receipt.total} answers received{s.receipt.submittedAt ? ` · ${new Date(s.receipt.submittedAt).toLocaleString('en-GB')}` : ''}</p>
            <p className="mt-4 text-sm text-muted">Keep this receipt. If you need to change something, ask TopMed to reopen your response. This page updates when the next request is opened.</p>
          </div>
        </main>)}

      {s.phase === 'request' && !locked && dept && (
        <div className="mx-auto grid max-w-[1360px] gap-6 px-7 py-6 lg:grid-cols-[290px_1fr]">
          <aside className="self-start rounded-card bg-ink p-5 text-white lg:sticky lg:top-24">
            <h3 className="px-3 text-lg font-semibold">Departments</h3>
            <div className="mx-3 mb-3 mt-2 h-[3px] w-9 bg-brand" />
            {s.departments.map((d, i) => {
              const left = open[i]?.n ?? 0, n = d.items.length;
              return (
                <button key={d.department} type="button" onClick={() => setActive(i)} aria-current={i === active}
                  className={`mb-1 block w-full rounded-xl px-3 py-2.5 text-left hover:bg-white/10 ${i === active ? 'bg-white/15 shadow-[inset_3px_0_#E5272B]' : ''}`}>
                  {d.department}<span className="block text-sm text-white/60">{left === 0 ? '✓ Complete' : `${n - left} of ${n} answered`}</span>
                  <span className="mt-1.5 block h-1 overflow-hidden rounded bg-white/20"><span className="block h-full bg-brand" style={{ width: `${((n - left) / n) * 100}%` }} /></span>
                </button>);
            })}
          </aside>
          <main>
            <section className="mb-5 rounded-card border border-line bg-white p-7">
              <h1 className="text-3xl font-semibold">{dept.department}</h1>
              <div className="mb-3 mt-2 h-1 w-16 rounded bg-brand" />
              <p className="text-muted">For each requirement, tell us how your product covers it today.</p>
              <div className="my-3 flex flex-wrap items-center gap-4 text-sm text-muted">
                <span>{done} of {total} answered overall</span>
                <label className="flex items-center gap-2"><input type="checkbox" checked={onlyOpen} onChange={e => setOnlyOpen(e.target.checked)} />Unanswered only</label>
              </div>
              {rows.length === 0 ? <p className="py-6 text-muted">{onlyOpen ? 'Everything in this department is answered.' : 'No items.'}</p>
                : rows.map(i => <VendorRow key={i.id} item={i} answer={s.answers[i.id]?.answer ?? null} comment={s.answers[i.id]?.comment ?? ''} locked={s.closed} flag={checked} onAnswer={s.setAnswer} onComment={s.setComment} />)}
            </section>
            {checked && open.some(x => x.n > 0) && (
              <ErrorPanel title="Some items still need an answer" code="E-VAL-15">
                <ul className="list-disc pl-5">{open.map((x, i) => x.n > 0 && <li key={x.department}>{x.department}: {x.n} left <button type="button" className="font-semibold text-brand underline" onClick={() => { setActive(i); setOnlyOpen(true); window.scrollTo(0, 0); }}>Show</button></li>)}</ul>
              </ErrorPanel>)}
            {s.closed && <p role="status" className="mb-4 rounded-xl bg-surface p-4">TopMed closed this request for you. Your answers are kept and can no longer be changed. (E-VND-06)</p>}
            {checked && lacking.length > 0 && (
              <ErrorPanel title="Add a short comment to every Partial or Almost answer" code="E-VAL-19">
                <p>{lacking.length} answer{lacking.length > 1 ? 's' : ''} need a comment. Rows marked in red below show where.</p>
                <button type="button" className="mt-1 font-semibold text-brand underline" onClick={() => { const i = s.departments.findIndex(d => d.items.some(x => lacking.includes(x.id))); if (i >= 0) setActive(i); setOnlyOpen(false); window.scrollTo(0, 0); }}>Show the first one</button>
              </ErrorPanel>)}
            {submitFailed && (
              <ErrorPanel title="Your response was NOT submitted yet" code={submitFailed.code}>
                <p>{submitFailed.message}</p><p className="mt-1">Your answers are safe on this device. Check the internet connection and press <b>Submit response</b> again. You will see a receipt only after TopMed has received it.</p>
                <Link to="/vendor/help" className="mt-2 inline-block font-semibold text-brand underline">What does this code mean?</Link>
              </ErrorPanel>)}
            {s.message && s.sync === 'error' && !submitFailed && (
              <ErrorPanel title="Not sent yet" code="E-SYNC-01">
                <p>{s.message}</p><p className="mt-1">Your answers are safe on this device. Press the status button at the top to try again.</p>
              </ErrorPanel>)}
            <div className="flex flex-wrap justify-between gap-3">
              <button type="button" disabled={active === 0} onClick={() => { setActive(active - 1); window.scrollTo(0, 0); }} className="rounded-xl border border-line bg-white px-5 py-3 font-medium disabled:opacity-50"><FontAwesomeIcon icon={faArrowLeft} className="mr-2" />Previous department</button>
              {active < s.departments.length - 1
                ? <button type="button" onClick={() => { setActive(active + 1); window.scrollTo(0, 0); }} className="rounded-xl border border-line bg-white px-5 py-3 font-medium">Next department<FontAwesomeIcon icon={faArrowRight} className="ml-2" /></button>
                : s.closed ? <span /> : <button type="button" onClick={submit} disabled={s.sync === 'syncing'} className="rounded-xl bg-brand px-6 py-3 font-semibold text-white hover:bg-brand-dark disabled:opacity-60">Submit response</button>}
            </div>
          </main>
        </div>)}
    </>
  );
}
