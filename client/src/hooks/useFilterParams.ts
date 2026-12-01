import { useCallback, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';

/** Keeps list filters, sorting and page in the URL so views are shareable and survive refresh/back. */
export function useFilterParams(keys: readonly string[], defaults: Record<string, string> = {}) {
  const [sp, setSp] = useSearchParams();

  const filters = useMemo(
    () => Object.fromEntries(keys.map((k) => [k, sp.get(k) ?? defaults[k] ?? ''])) as Record<string, string>,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [sp, keys.join(',')],
  );
  const page = Math.max(1, parseInt(sp.get('page') ?? '1', 10) || 1);

  const set = useCallback((patch: Record<string, string>) => {
    const next = new URLSearchParams(sp);
    for (const [k, v] of Object.entries(patch)) {
      if (v) next.set(k, v); else next.delete(k);
    }
    next.delete('page'); // any filter change returns to the first page
    setSp(next, { replace: true });
  }, [sp, setSp]);

  const setPage = useCallback((p: number) => {
    const next = new URLSearchParams(sp);
    if (p > 1) next.set('page', String(p)); else next.delete('page');
    setSp(next, { replace: true });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [sp, setSp]);

  const reset = useCallback(() => setSp(new URLSearchParams(), { replace: true }), [setSp]);
  const activeCount = keys.filter((k) => k !== 'sort' && (sp.get(k) ?? '') !== '').length;

  return { filters, page, set, setPage, reset, activeCount };
}
