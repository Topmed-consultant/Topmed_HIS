import { useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faCheck, faRotateLeft } from '@fortawesome/free-solid-svg-icons';
import { AnswerSelect } from '../../components/AnswerSelect';
import { ErrorPanel } from '../../components/ErrorPanel';
import { FunctionText } from '../../components/FunctionText';
import { api } from '../../services/api';
import { appliedEdits, type ServerResults, type ServerVendor } from '../../services/evaluation';
import { fmtDate } from '../../services/requirementsExport';
import { tagTone } from '../../services/sheetStyle';
import type { Answer } from '../../services/types';
import { toErr, type Err } from './useDeskData';

const card = 'mb-5 rounded-card border border-line bg-white p-6';
const field = 'w-full rounded-xl border border-line bg-surface px-3 py-2.5';
const label = (a: string) => (a === 'Not Available' ? 'Not available' : a || '(no answer)');
const Tag = ({ text }: { text: string }) => { const t = tagTone(label(text)); return <span className="rounded-full px-2.5 py-0.5 text-xs font-medium" style={t ? { background: t[0], color: t[1] } : undefined}>{label(text)}</span>; };
const MIN_REASON = 5;

/** Stage 3: check what each vendor submitted, correct it when needed (the vendor's own answer is kept), and mark it as reviewed. */
export default function AnswersPanel({ projectId, token, data, loading, onChanged }: { projectId: string; token: string; data: ServerResults | null; loading: boolean; onChanged: () => void }) {
  const id = projectId;
  const [error, setError] = useState<Err | null>(null);
  const [vendorId, setVendorId] = useState(''), [q, setQ] = useState(''), [only, setOnly] = useState(false);
  const [draft, setDraft] = useState<Record<string, Answer>>({}), [reason, setReason] = useState(''), [saving, setSaving] = useState(false), [marking, setMarking] = useState(false);

  const submitted = useMemo(() => (data?.vendors ?? []).filter(v => v.status === 'submitted'), [data]);
  useEffect(() => { if (!vendorId && submitted[0]) setVendorId(submitted[0].id); }, [submitted, vendorId]);
  const vendor: ServerVendor | undefined = submitted.find(v => v.id === vendorId);
  const pick = (v: string) => { setVendorId(v); setDraft({}); setReason(''); };

  const departments = useMemo(() => [...new Set((data?.requirements ?? []).map(r => r.department))], [data]);

  const originalOf = (itemId: string) => vendor?.edits?.[itemId]?.original.answer ?? vendor?.answers[itemId]?.answer ?? '';
  const storedOf = (itemId: string) => vendor?.answers[itemId]?.answer ?? '';
  const currentOf = (itemId: string) => draft[itemId] ?? storedOf(itemId);
  const staged = Object.keys(draft).length;
  const needsReason = Object.entries(draft).some(([k, a]) => a !== originalOf(k));
  const canSave = staged > 0 && (!needsReason || reason.trim().length >= MIN_REASON) && !saving;
  const setAnswer = (itemId: string, a: Answer) => setDraft(d => { const n = { ...d }; if (a === storedOf(itemId)) delete n[itemId]; else n[itemId] = a; return n; });
  const needle = q.trim().toLowerCase();

  const save = async () => {
    if (!vendor) return;
    setSaving(true); setError(null);
    try {
      await api('editVendorAnswers', { projectId: id, vendorId: vendor.id, reason: reason.trim(), edits: Object.entries(draft).map(([itemId, answer]) => ({ id: itemId, answer })) }, token);
      toast.success(`Saved. ${vendor.name}’s original answers are untouched; the “Edited - …” tab in the Google Sheet shows your corrections.`);
      setDraft({}); setReason(''); onChanged();
    } catch (e) { setError(toErr(e)); } finally { setSaving(false); }
  };

  const mark = async (reviewed: boolean) => {
    if (!vendor) return;
    setMarking(true); setError(null);
    try { await api('markVendorReviewed', { projectId: id, vendorId: vendor.id, reviewed }, token); onChanged(); toast.success(reviewed ? `${vendor.name} marked as reviewed.` : 'The reviewed mark was removed.'); }
    catch (e) { setError(toErr(e)); } finally { setMarking(false); }
  };

  return (
    <div>
      <div className="mb-5 grid gap-3 md:grid-cols-2">
        <p className="rounded-2xl bg-white p-4 text-sm ring-1 ring-line"><b>Original</b><br />Exactly what the vendor submitted. It is never changed (tab “Response - …”).</p>
        <p className="rounded-2xl bg-white p-4 text-sm ring-1 ring-line"><b>Edited</b><br />Your correction, with the reason. Scores use the edited answer (tab “Edited - …”).</p>
      </div>
      <main>
        {error && <ErrorPanel title="Could not complete this" code={error.code}><p>{error.message}</p></ErrorPanel>}
        {loading && !data && <p className="p-4 text-muted">Loading…</p>}
        {(!data || submitted.length === 0) && !loading && <section className={card}><p className="text-muted">No vendor has submitted yet. Answers appear here as soon as a vendor submits, and you get an e-mail.</p></section>}

        {data && submitted.length > 0 && (
          <section className={card}>
            <div className="flex flex-wrap items-center gap-2">
              {submitted.map(v => (
                <button key={v.id} type="button" aria-pressed={v.id === vendorId} onClick={() => pick(v.id)}
                  className={`rounded-full border px-4 py-2 text-sm font-medium ${v.id === vendorId ? 'border-brand bg-brand-soft' : 'border-line hover:bg-surface'}`}>
                  {v.name}{v.reviewed ? <FontAwesomeIcon icon={faCheck} className="ml-2 text-green-700" title="Reviewed" /> : <span className="ml-2 rounded-full bg-amber-100 px-2 py-0.5 text-xs text-amber-800">to review</span>}{appliedEdits(v) > 0 && <span className="ml-2 rounded-full bg-white px-2 py-0.5 text-xs text-muted">{appliedEdits(v)} edited</span>}</button>
              ))}
            </div>
            {vendor && (
              <>
                <div className="mt-3 flex flex-wrap items-center gap-3">
                  <p className="mr-auto text-sm text-muted">{vendor.respondent} · submitted {vendor.submittedAt.slice(0, 10)} · {vendor.answered} answers</p>
                  {vendor.reviewed
                    ? <><span className="rounded-full bg-green-100 px-3 py-1 text-sm font-medium text-green-800"><FontAwesomeIcon icon={faCheck} className="mr-1" />Reviewed by {vendor.reviewed.by} · {fmtDate(vendor.reviewed.at)}</span>
                        <button type="button" disabled={marking} onClick={() => void mark(false)} className="text-sm font-medium text-brand underline disabled:opacity-50">Remove the mark</button></>
                    : <button type="button" disabled={marking || staged > 0} title={staged > 0 ? 'Save or discard your corrections first' : undefined} onClick={() => void mark(true)} className="rounded-xl border border-line px-4 py-2 text-sm font-medium hover:bg-surface disabled:opacity-50"><FontAwesomeIcon icon={faCheck} className="mr-2" />Mark as reviewed</button>}
                </div>
                <div className="mt-4 flex flex-wrap items-center gap-3">
                  <input type="search" aria-label="Search functions" placeholder="Search functions" className={`${field} max-w-xs`} value={q} onChange={e => setQ(e.target.value)} />
                  <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={only} onChange={e => setOnly(e.target.checked)} />Edited answers only</label>
                </div>
                {departments.map(dep => {
                  const rows = data.requirements.filter(r => r.department === dep && (!needle || r.text.toLowerCase().includes(needle)) && (!only || vendor.edits?.[r.id] || draft[r.id] !== undefined));
                  if (!rows.length) return null;
                  const nEdited = rows.filter(r => vendor.edits?.[r.id] && !vendor.edits[r.id].outdated).length;
                  return (
                    <details key={dep} className="mt-4 rounded-xl border border-line" open={!!needle || only || departments.length === 1}>
                      <summary className="flex cursor-pointer flex-wrap items-center gap-3 px-4 py-3 font-semibold">{dep}<span className="text-sm font-normal text-muted">{rows.length} shown{nEdited ? ` · ${nEdited} edited` : ''}</span></summary>
                      {rows.map(r => {
                        const e = vendor.edits?.[r.id], orig = originalOf(r.id), cur = currentOf(r.id), changed = draft[r.id] !== undefined, applied = !!e && !e.outdated;
                        return (
                          <div key={r.id} className={`grid gap-3 border-t border-line px-4 py-3 md:grid-cols-[1fr_auto] md:gap-x-6 ${changed ? 'bg-amber-50' : applied ? 'bg-brand-soft/40' : ''}`}>
                            <div>
                              <FunctionText text={r.text} />
                              <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs">
                                <span className="rounded-full bg-surface px-2.5 py-0.5 text-muted">{r.theme}</span><Tag text={r.desire} />
                                <span className="text-muted">Original:</span><Tag text={orig} />
                                {applied && !changed && <span className="rounded-full bg-brand-soft px-2.5 py-0.5 font-medium text-brand-dark">Edited</span>}
                                {e?.outdated && <span className="rounded-full bg-amber-100 px-2.5 py-0.5 font-medium text-amber-800">Your earlier correction no longer applies: the vendor changed this answer</span>}
                              </div>
                              {vendor.answers[r.id]?.comment && <p className="mt-1 text-xs text-muted">Vendor comment: “{vendor.answers[r.id].comment}”</p>}
                              {applied && <p className="mt-1 text-xs text-muted">Reason: {e.reason} · {e.by} · {e.at.slice(0, 10)}</p>}
                            </div>
                            <div className="flex flex-col items-start gap-2 md:items-end">
                              <AnswerSelect label={`Edited answer for ${r.id}`} value={(cur || null) as Answer | null} onChange={a => setAnswer(r.id, a)} />
                              {cur !== orig && <button type="button" onClick={() => setAnswer(r.id, orig as Answer)} className="text-xs font-medium text-brand underline"><FontAwesomeIcon icon={faRotateLeft} className="mr-1" />Restore the vendor’s answer</button>}
                            </div>
                          </div>
                        );
                      })}
                    </details>
                  );
                })}
              </>
            )}
          </section>
        )}

        {vendor && staged > 0 && (
          <section className="sticky bottom-4 z-10 mb-5 rounded-card border border-line border-l-[6px] border-l-brand bg-white p-5 shadow-lg">
            <p className="font-semibold">{staged} change{staged === 1 ? '' : 's'} to save for {vendor.name}</p>
            {needsReason && <>
              <label htmlFor="why" className="mb-1 mt-2 block text-sm text-muted">Why are you correcting these answers? (required, kept with the change)</label>
              <textarea id="why" rows={2} maxLength={500} className={field} value={reason} onChange={e => setReason(e.target.value)} />
            </>}
            <div className="mt-3 flex flex-wrap justify-end gap-3">
              <button type="button" disabled={saving} onClick={() => { setDraft({}); setReason(''); }} className="rounded-xl border border-line px-5 py-2.5 font-medium hover:bg-surface disabled:opacity-50">Discard</button>
              <button type="button" disabled={!canSave} onClick={() => void save()} className="rounded-xl bg-brand px-6 py-2.5 font-semibold text-white hover:bg-brand-dark disabled:opacity-50">{saving ? 'Saving…' : 'Save corrections'}</button>
            </div>
          </section>
        )}
      </main>
    </div>
  );
}
