import { useCallback, useEffect, useState } from 'react';
import { api, ApiError, API_URL } from '../../services/api';
import type { ServerResults } from '../../services/evaluation';
import { useAuth } from '../../store/useAuth';
import type { Control } from '../../services/control';

export type { Control };
export type Err = { code: string; message: string };
export const toErr = (e: unknown): Err => (e instanceof ApiError ? { code: e.code, message: e.message } : { code: 'E-UNKNOWN', message: 'Something went wrong. Try again.' });

/**
 * What the Desk knows about a hospital, read from the hospital's OWN data (its Google Sheet), not from whether it is open to vendors right now.
 * `results` is null until the hospital has reached the server; `control` says which hospital vendors can answer at the moment.
 */
export function useDeskData(projectId: string) {
  const token = useAuth(s => s.token) ?? '';
  const [control, setControl] = useState<Control | null>(null);
  const [results, setResults] = useState<ServerResults | null>(null);
  const [loading, setLoading] = useState(false), [error, setError] = useState<Err | null>(null);

  const reload = useCallback(async () => {
    if (!API_URL || !token) return;
    setLoading(true); setError(null);
    const [c, r] = await Promise.allSettled([api<Control>('getControl', {}, token), api<ServerResults>('getResults', { projectId }, token)]);
    if (c.status === 'fulfilled') setControl(c.value);
    if (r.status === 'fulfilled') setResults(r.value);
    else if (!(r.reason instanceof ApiError && r.reason.code === 'E-PUB-01')) setError(toErr(r.reason));   // E-PUB-01 = the hospital has not reached the server yet: nothing to show, not an error
    setLoading(false);
  }, [projectId, token]);
  useEffect(() => { void reload(); }, [reload]);

  return { control, results, loading, error, reload, token };
}
