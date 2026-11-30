import { parseFunctionText } from '../services/functionText';

/** A function written on several lines: the lead-in, then its points as a tidy list (the source sheet has "o" and "●" glyphs). */
export function FunctionText({ text }: { text: string }) {
  const { lead, items } = parseFunctionText(text);
  return (
    <div>
      {lead && <p>{lead}</p>}
      {items.length > 0 && (
        <ul className={`${lead ? 'mt-1.5' : ''} list-disc space-y-0.5 pl-5 marker:text-brand`}>
          {items.map((t, i) => <li key={i}>{t}</li>)}
        </ul>
      )}
    </div>
  );
}
