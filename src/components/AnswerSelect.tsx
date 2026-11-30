import type { Answer } from '../services/types';

const OPTIONS: { value: Answer; label: string; on: string }[] = [
  { value: 'Not Available', label: 'Not available', on: 'bg-ink text-white' },
  { value: 'Partial', label: 'Partial', on: 'bg-amber-200' },
  { value: 'Almost', label: 'Almost', on: 'bg-green-200' },
  { value: 'Available', label: 'Available', on: 'bg-green-600 text-white' },
];
export function AnswerSelect({ value, onChange, label, disabled }: { value: Answer | null; onChange: (v: Answer) => void; label: string; disabled?: boolean }) {
  return (
    <div role="group" aria-label={label} className="flex self-start overflow-hidden rounded-xl border border-line">
      {OPTIONS.map(o => (
        <button key={o.value} type="button" disabled={disabled} aria-pressed={value === o.value} onClick={() => onChange(o.value)}
          className={`border-r border-line px-3 py-2 text-sm font-medium last:border-r-0 disabled:cursor-not-allowed ${value === o.value ? o.on : 'bg-white hover:bg-surface'}`}>
          {o.label}
        </button>
      ))}
    </div>
  );
}
