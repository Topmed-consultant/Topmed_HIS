import { useEffect, useState, type FormEvent } from 'react';
import { toast } from 'sonner';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import receptionImg from '../../assets/reception.webp';
import logo from '../../assets/topmed-logo.svg';
import { ErrorPanel } from '../../components/ErrorPanel';
import { ApiError, API_URL } from '../../services/api';
import { runSync } from '../../services/syncEngine';
import { useAuth } from '../../store/useAuth';

const field = 'w-full rounded-xl border border-line bg-surface px-3 py-2.5';

export default function LoginPage() {
  const login = useAuth(s => s.login);
  const notice = useAuth(s => s.notice);
  useEffect(() => { if (notice) toast.warning(notice, { id: 'login-notice', duration: 12000 }); }, [notice]);
  const nav = useNavigate();
  const from = (useLocation().state as { from?: string } | null)?.from ?? '/';
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ code: string; message: string } | null>(null);
  if (!API_URL) return <Navigate to="/" replace />;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true); setError(null);
    try { await login(email, password); void runSync(true); nav(from, { replace: true }); }
    catch (err) { setError(err instanceof ApiError ? { code: err.code, message: err.message } : { code: 'E-UNKNOWN', message: 'Something went wrong. Try again.' }); }
    finally { setBusy(false); }
  };
  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center px-6">
      <div className="overflow-hidden rounded-card border border-line bg-white">
        <img src={receptionImg} alt="" decoding="async" className="h-36 w-full object-cover object-right" />
        <div className="p-8">
        <img src={logo} alt="TopMed" className="h-10" />
        <h1 className="mt-6 text-2xl font-semibold">Sign in</h1>
        <div className="mb-5 mt-2 h-1 w-16 rounded bg-brand" />
        {error && <ErrorPanel title="Could not sign in" code={error.code}><p>{error.message}</p></ErrorPanel>}
        <form onSubmit={submit} className="grid gap-4">
          <div><label htmlFor="email" className="mb-1 block text-sm text-muted">TopMed email</label>
            <input id="email" type="email" autoComplete="username" required className={field} value={email} onChange={e => setEmail(e.target.value)} /></div>
          <div><label htmlFor="pw" className="mb-1 block text-sm text-muted">Shared password</label>
            <input id="pw" type="password" autoComplete="off" required className={field} value={password} onChange={e => setPassword(e.target.value)} /></div>
          <button type="submit" disabled={busy} className="rounded-xl bg-brand px-6 py-3 font-semibold text-white hover:bg-brand-dark disabled:opacity-60">
            {busy ? 'Signing in…' : 'Sign in'}</button>
        </form>
        <p className="mt-4 text-sm text-muted">Use this only on your own work device. Interviews you start stay on it until they reach the server.</p>
        <p className="mt-2 text-sm"><Link to="/help-login" className="font-semibold text-brand underline">Need help? How to use · أكواد الأخطاء</Link></p>
        </div>
      </div>
    </main>
  );
}
