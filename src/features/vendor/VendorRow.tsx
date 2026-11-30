import { memo } from 'react';
import { FunctionText } from '../../components/FunctionText';
import { AnswerSelect } from '../../components/AnswerSelect';
import type { Answer } from '../../services/types';
import { needsComment } from '../../services/vendorRules';
import type { VendorItem } from '../../services/vendorTypes';

interface Props {
  item: VendorItem; answer: Answer | null; comment: string; locked: boolean;
  onAnswer: (id: string, a: Answer) => void; onComment: (id: string, c: string) => void; flag?: boolean;
}
export const VendorRow = memo(function VendorRow({ item, answer, comment, locked, onAnswer, onComment, flag }: Props) {
  const must = needsComment(answer), lack = must && flag && !comment.trim();
  return (
    <div className={`grid gap-3 border-t border-line border-l-4 py-4 pl-4 md:grid-cols-[1fr_auto] md:gap-x-6 ${answer ? 'border-l-transparent' : 'border-l-brand'}`}
      style={{ contentVisibility: 'auto', containIntrinsicSize: 'auto 110px' }}>
      <div>
        <FunctionText text={item.text} />
        <div className="mt-1.5 flex flex-wrap gap-2 text-xs">
          <span className="rounded-full bg-surface px-2.5 py-0.5 text-muted">{item.theme}</span>
          {item.module && <span className="rounded-full bg-surface px-2.5 py-0.5 text-muted">{item.module}</span>}
        </div>
      </div>
      <AnswerSelect label="Your answer" value={answer} disabled={locked} onChange={a => onAnswer(item.id, a)} />
      <input className={`rounded-xl border border-dashed bg-transparent px-3 py-2 md:col-span-2 ${lack ? 'border-brand bg-red-50/40' : 'border-line'}`} placeholder={must ? 'Comment (required before you submit): what is missing?' : 'Comment (optional)'} aria-label="Comment" aria-invalid={lack}
        disabled={locked} value={comment} onChange={e => onComment(item.id, e.target.value)} />
    </div>
  );
});
