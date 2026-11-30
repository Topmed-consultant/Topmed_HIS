export const API_URL: string | undefined = import.meta.env.VITE_API_URL || undefined;

/** `code` is shown to the user and quoted to support. E-NET-* means "the network", never "your data". */
export class ApiError extends Error {
  constructor(public code: string, message: string) { super(message); }
}

export async function api<T>(action: string, payload: Record<string, unknown> = {}, token?: string, timeoutMs = 25_000): Promise<T> {
  if (!API_URL) throw new ApiError('E-CFG-01', 'The server address is not configured.');
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeoutMs);
  let res: Response;
  try {
    // text/plain keeps this a "simple" request, so the browser sends no CORS preflight (Apps Script cannot answer one).
    res = await fetch(API_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ action, token, ...payload }), signal: ctl.signal });
  } catch {
    throw new ApiError('E-NET-01', 'Could not reach the server. Check the internet connection and try again.');
  } finally { clearTimeout(timer); }
  let body: { ok?: boolean; code?: string; message?: string };
  try { body = await res.json(); } catch { throw new ApiError('E-SRV-01', 'The server sent an unexpected reply.'); }
  if (!body.ok) throw new ApiError(body.code ?? 'E-SRV-01', body.message ?? 'The server reported an error.');
  return body as T;
}
