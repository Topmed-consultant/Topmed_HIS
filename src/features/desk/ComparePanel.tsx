import { useEffect, useMemo } from 'react';
import { toast } from 'sonner';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faRotate } from '@fortawesome/free-solid-svg-icons';
import { ErrorPanel } from '../../components/ErrorPanel';
import { getScoring, lookupFunction } from '../../services/catalog';
import { buildEvaluation, type ServerResults } from '../../services/evaluation';
import type { ScoringConfig } from '../../services/types';
import { NotRanked, ReportTables } from './ReportTables';
import type { Err } from './useDeskData';

/** Stage 4: scores and ranking, worked out on demand from the vendors' answers after TopMed's corrections. */
export default function ComparePanel({ data, loading, error, onReload, onCorrections }: { data: ServerResults | null; loading: boolean; error: Err | null; onReload: () => void; onCorrections: () => void }) {
  const ev = useMemo(() => (data ? buildEvaluation(data, getScoring() as unknown as ScoringConfig, id => lookupFunction(id)?.grouping ?? '') : null), [data]);
  useEffect(() => { ev?.warnings.forEach((w, i) => toast.warning(w, { id: `res-${i}`, duration: 7000 })); }, [ev]);
  return (
    <div>
      <section className="mb-5 rounded-card border border-line bg-white p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-xl font-semibold">Compare vendors</h2>
          <button type="button" onClick={onReload} disabled={loading} className="rounded-xl border border-line px-4 py-2 font-medium hover:bg-surface disabled:opacity-50"><FontAwesomeIcon icon={faRotate} className="mr-2" />{loading ? 'Loading…' : 'Refresh'}</button>
        </div>
        <p className="mt-2 text-muted">Scores use each vendor’s answers after TopMed’s corrections (the originals are kept). TFAT formula: each module earns its weight × (points earned ÷ maximum points of the requested functions). The module weights add up to 100, so the total is out of 100.</p>
      </section>
      {error && <ErrorPanel title="Could not complete this" code={error.code}><p>{error.message}</p></ErrorPanel>}
      {ev && ev.ranked.length === 0 && !loading && <section className="mb-5 rounded-card border border-line bg-white p-6"><p className="text-muted">Nothing to rank yet. A vendor appears here once it has submitted.</p></section>}
      {ev && <ReportTables ev={ev} onCorrections={onCorrections} />}
      {ev && <NotRanked ev={ev} />}
    </div>
  );
}
