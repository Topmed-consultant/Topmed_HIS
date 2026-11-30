import type { ReactNode } from 'react';

/** Every message says what happened, whether work is safe, and what to do. Code is for support. */
export function ErrorPanel({ title, code, children }: { title: string; code: string; children?: ReactNode }) {
  return (
    <div role="alert" className="mb-5 rounded-2xl border border-line border-l-[6px] border-l-brand bg-white p-5">
      <h3 className="text-lg font-semibold">{title}
        <code className="ml-3 rounded-md bg-surface px-2 py-0.5 text-xs font-normal">{code}</code></h3>
      <div className="mt-2 text-sm">{children}</div>
    </div>
  );
}
