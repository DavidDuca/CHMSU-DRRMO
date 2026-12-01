import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Button } from './Button';
import type { PageMeta } from '../types/api';

export function Pagination({ meta, onPage }: { meta: PageMeta; onPage: (p: number) => void }) {
  // Sits directly on the campus photo, so it gets its own readable glass chip
  if (meta.totalPages <= 1) return meta.total > 0 ? <p className="w-fit rounded-full bg-white/80 px-3 py-1 text-xs font-medium text-ink-muted backdrop-blur">{meta.total} result{meta.total === 1 ? '' : 's'}</p> : null;
  const from = (meta.page - 1) * meta.limit + 1;
  const to = Math.min(meta.total, meta.page * meta.limit);
  return (
    <nav aria-label="Pagination" className="glass-subtle flex flex-wrap items-center justify-between gap-3 px-4 py-2.5">
      <p className="text-xs text-ink-muted">Showing {from}–{to} of {meta.total}</p>
      <div className="flex items-center gap-2">
        <Button variant="secondary" size="sm" onClick={() => onPage(meta.page - 1)} disabled={meta.page <= 1} aria-label="Previous page"><ChevronLeft className="h-4 w-4" /> Prev</Button>
        <span className="text-xs text-ink-muted">Page {meta.page} of {meta.totalPages}</span>
        <Button variant="secondary" size="sm" onClick={() => onPage(meta.page + 1)} disabled={meta.page >= meta.totalPages} aria-label="Next page">Next <ChevronRight className="h-4 w-4" /></Button>
      </div>
    </nav>
  );
}
