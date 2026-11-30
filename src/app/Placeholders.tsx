import { Link } from 'react-router-dom';
export function Soon({ title }: { title: string }) {
  return (
    <main className="mx-auto max-w-3xl px-7 py-8">
      <div className="rounded-card border border-line bg-white p-8">
        <h1 className="text-2xl font-semibold">{title}</h1>
        <div className="my-3 h-1 w-16 rounded bg-brand" />
        <p className="text-muted">This page is built in the next step.</p>
        <Link to="/" className="mt-4 inline-block font-semibold text-brand">Back to all interviews</Link>
      </div>
    </main>
  );
}
export const NotFound = () => <Soon title="Page not found" />;
