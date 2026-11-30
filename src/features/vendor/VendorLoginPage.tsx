import { useState, type FormEvent } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import logo from '../../assets/topmed-logo.svg';
import { ErrorPanel } from '../../components/ErrorPanel';
import { ApiError, API_URL } from '../../services/api';
import { useVendor } from '../../store/useVendor';

const field = 'w-full rounded-xl border border-line bg-surface px-3 py-2.5';

export default function VendorLoginPage() {
  const { token, login } = useVendor();
  const nav = useNavigate();
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ code: string; message: string } | null>(null);
  if (!API_URL) return <Navigate to="/" replace />;
  if (token) return <Navigate to="/vendor" replace />;

  const submit = async (e: FormEvent) => {
    e.preventDefault(); setBusy(true); setError(null);
    try { await login(code, name); nav('/vendor', { replace: true }); }
    catch (err) { setError(err instanceof ApiError ? { code: err.code, message: err.message } : { code: 'E-UNKNOWN', message: 'Something went wrong. Try again.' }); }
    finally { setBusy(false); }
  };
  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center px-6">
      <div className="rounded-card border border-line bg-white p-8">
        <img src={logo} alt="TopMed" className="h-10" />
        <h1 className="mt-6 text-2xl font-semibold">Vendor portal</h1>
        <div className="mb-5 mt-2 h-1 w-16 rounded bg-brand" />
        {error && <ErrorPanel title="Could not sign in" code={error.code}><p>{error.message}</p></ErrorPanel>}
        <form onSubmit={submit} className="grid gap-4">
          <div><label htmlFor="code" className="mb-1 block text-sm text-muted">Access code (from TopMed)</label>
            <input id="code" autoComplete="off" required className={`${field} uppercase`} placeholder="TM-XXXX-XXXX-XXXX" value={code} onChange={e => setCode(e.target.value)} /></div>
          <div><label htmlFor="who" className="mb-1 block text-sm text-muted">Your name</label>
            <input id="who" autoComplete="name" required minLength={2} className={field} value={name} onChange={e => setName(e.target.value)} /></div>
          <button type="submit" disabled={busy} className="rounded-xl bg-brand px-6 py-3 font-semibold text-white hover:bg-brand-dark disabled:opacity-60">{busy ? 'Signing in…' : 'Continue'}</button>
        </form>
        <p className="mt-4 text-sm"><Link to="/vendor/help" className="font-semibold text-brand underline">Need help? How to use</Link></p>
      </div>
    </main>
  );
}
