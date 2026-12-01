import { useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bell, BellRing, CheckCheck } from 'lucide-react';
import { notificationApi } from '../services/endpoints';
import { useFilterParams } from '../hooks/useFilterParams';
import { Button } from './Button';
import { EmptyState, QueryBoundary } from './Feedback';
import { Pagination } from './Pagination';
import { useToast } from '../context/ToastContext';
import { toApiError } from '../services/api';
import { timeAgo, toAppPath } from '../utils/format';
import { cn } from '../utils/cn';
import type { InboxNotification } from '../types/api';

/** In-app notification inbox, shared by the student and DRRMO portals. */
export function NotificationList() {
  const nav = useNavigate();
  const qc = useQueryClient();
  const toast = useToast();
  const { filters, page, set, setPage } = useFilterParams(['unread']);
  const params = { page: String(page), limit: '15', ...(filters.unread === 'true' ? { unread: 'true' } : {}) };
  const q = useQuery({ queryKey: ['notifications', params], queryFn: () => notificationApi.list(params), placeholderData: (p) => p });

  const refresh = () => { void qc.invalidateQueries({ queryKey: ['notifications'] }); void qc.invalidateQueries({ queryKey: ['unread-count'] }); };
  const readOne = useMutation({ mutationFn: notificationApi.read, onSuccess: refresh });
  const readAll = useMutation({
    mutationFn: notificationApi.readAll,
    onSuccess: (r) => { toast.success(r.updated ? `Marked ${r.updated} notification${r.updated === 1 ? '' : 's'} as read.` : 'Everything is already read.'); refresh(); },
    onError: (e) => toast.error(toApiError(e).message),
  });

  const open = (n: InboxNotification) => {
    if (!n.read) readOne.mutate(n.id);
    const path = toAppPath(n.link);
    if (path) nav(path);
  };
  const unread = q.data?.meta.unreadCount ?? 0;

  return (
    <div className="space-y-4">
      <div className="glass flex flex-wrap items-center justify-between gap-3 p-4">
        <div className="flex gap-2" role="group" aria-label="Filter notifications">
          {[{ v: '', l: 'All' }, { v: 'true', l: `Unread${unread ? ` (${unread})` : ''}` }].map((o) => (
            <button key={o.l} type="button" aria-pressed={(filters.unread ?? '') === o.v} onClick={() => set({ unread: o.v })}
              className={cn('rounded-full px-3.5 py-1.5 text-sm font-medium transition', (filters.unread ?? '') === o.v ? 'bg-brand text-white' : 'bg-white/70 text-ink-muted hover:bg-white')}>{o.l}</button>
          ))}
        </div>
        <Button variant="secondary" size="sm" onClick={() => readAll.mutate()} loading={readAll.isPending} disabled={unread === 0}><CheckCheck className="h-4 w-4" aria-hidden /> Mark all as read</Button>
      </div>

      <QueryBoundary isLoading={q.isLoading} isError={q.isError} error={q.error} refetch={() => void q.refetch()} isEmpty={q.data?.items.length === 0}
        empty={<div className="glass"><EmptyState icon={<Bell className="h-6 w-6" />} title={filters.unread === 'true' ? 'No unread notifications' : 'No notifications yet'} description="Updates about your reports and campus hazard alerts will appear here." /></div>}>
        <ul className="space-y-2">
          {q.data?.items.map((n) => (
            <li key={n.id}>
              <button type="button" onClick={() => open(n)} className={cn('glass flex w-full items-start gap-3 p-4 text-left transition hover:bg-white/95', !n.read && 'ring-2 ring-brand/30')}>
                <span className={cn('mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full', n.read ? 'bg-ink/5 text-ink-muted' : 'bg-brand-soft text-brand')}>{n.read ? <Bell className="h-4 w-4" aria-hidden /> : <BellRing className="h-4 w-4" aria-hidden />}</span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-start justify-between gap-2"><span className={cn('text-sm text-ink', !n.read && 'font-semibold')}>{n.title}</span><span className="shrink-0 text-xs text-ink-muted">{timeAgo(n.createdAt)}</span></span>
                  <span className="mt-0.5 line-clamp-2 text-sm text-ink-muted">{n.message}</span>
                </span>
                {!n.read && <span className="mt-2 h-2.5 w-2.5 shrink-0 rounded-full bg-accent-orange" aria-label="Unread" />}
              </button>
            </li>
          ))}
        </ul>
        {q.data && <Pagination meta={q.data.meta} onPage={setPage} />}
      </QueryBoundary>
    </div>
  );
}
