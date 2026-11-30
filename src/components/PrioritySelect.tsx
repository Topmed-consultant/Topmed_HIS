import type { Desire } from '../services/types';

export const DESIRES: { value: Desire; label: string; on: string }[] = [
  { value: 'Not required', label: 'Not required', on: 'bg-ink text-white' },
  { value: 'Nice-to-have', label: 'Nice', on: 'bg-brand/20' },
  { value: 'Could-have', label: 'Could', on: 'bg-brand/45' },
  { value: 'Should-have', label: 'Should', on: 'bg-brand/75 text-white' },
  { value: 'Must-have', label: 'Must', on: 'bg-brand text-white' },
];

export function PrioritySelect({ value, onChange, label }: { value: Desire | null; onChange: (v: Desire) => void; label: string }) {
  return (
    <div role="group" aria-label={label} className="flex self-start overflow-hidden rounded-xl border border-line">
      {DESIRES.map(o => (
        <button key={o.value} type="button" aria-pressed={value === o.value} onClick={() => onChange(o.value)}
          className={`border-r border-line px-3 py-2 text-sm font-medium last:border-r-0 ${value === o.value ? o.on : 'bg-white hover:bg-surface'}`}>
          {o.label}
        </button>
      ))}
    </div>
  );
}
