import { memo } from 'react';
import { FunctionText } from '../../components/FunctionText';
import { PrioritySelect } from '../../components/PrioritySelect';
import type { CatalogFunction } from '../../services/catalog';
import type { AnswerEntry } from '../../services/projectModel';
import type { Desire } from '../../services/types';

interface Props {
  fn: CatalogFunction; entry: AnswerEntry | undefined;
  onDesire: (id: string, v: Desire) => void; onComment: (id: string, text: string) => void;
}
/** Memoised: typing in one comment re-renders that row only, not the other 200+. */
export const FunctionRow = memo(function FunctionRow({ fn, entry, onDesire, onComment }: Props) {
  const id = String(fn.id);
  return (
    <div className={`grid gap-3 border-t border-line py-4 pl-4 md:grid-cols-[1fr_auto] md:gap-x-6 border-l-4 ${entry?.desire ? 'border-l-transparent' : 'border-l-brand'}`}
      style={{ contentVisibility: 'auto', containIntrinsicSize: 'auto 110px' }}>
      <div>
        <FunctionText text={fn.text} />
        <div className="mt-1.5 flex flex-wrap gap-2 text-xs">
          <span className="rounded-full bg-surface px-2.5 py-0.5 text-muted">{fn.theme}</span>
          {fn.grouping && <span className="rounded-full bg-surface px-2.5 py-0.5 text-muted">{fn.grouping}</span>}
        </div>
      </div>
      <PrioritySelect label={`Priority for function ${fn.id}`} value={entry?.desire ?? null} onChange={v => onDesire(id, v)} />
      <input className="rounded-xl border border-dashed border-line bg-transparent px-3 py-2 md:col-span-2" placeholder="Comment (optional)"
        aria-label={`Comment for function ${fn.id}`} value={entry?.comment ?? ''} onChange={e => onComment(id, e.target.value)} />
    </div>
  );
});
