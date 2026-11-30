import { useCallback } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { backTarget } from '../lib/backTarget';

/** Single source of truth for URLs. */
export const paths = {
  projects: () => '/',
  login: () => '/login',
  setup: (id: string) => `/p/${id}/setup`,
  department: (id: string, slug: string) => `/p/${id}/d/${slug}`,
  summary: (id: string) => `/p/${id}/summary`,
  hub: (id: string) => `/p/${id}`,
  desk: (id: string, step?: string) => `/p/${id}/desk${step ? `?step=${step}` : ''}`,
};

/** "Back" = the page you came from. Moving forward (Start, Continue, sidebar) pushes history; Back never adds to it. */
export function useBack(fallback: string) {
  const nav = useNavigate();
  const { key } = useLocation();
  return useCallback(() => {
    const t = backTarget(key, fallback);
    if (t === -1) nav(-1); else nav(t, { replace: true });
  }, [key, fallback, nav]);
}
