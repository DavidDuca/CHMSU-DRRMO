import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, CheckCircle2, Clock, MailX, RefreshCw } from 'lucide-react';
import { Card, PageHeader, SectionTitle, StatCard } from '../../components/Cards';
import { Button } from '../../components/Button';
import { ConfirmDialog } from '../../components/Modal';
import { Alert, EmptyState, QueryBoundary } from '../../components/Feedback';
import { Pagination } from '../../components/Pagination';
import { SelectInput } from '../../components/Form';
import { NotificationList } from '../../components/NotificationList';
import { EmailModeWarning } from '../../components/EmailModeWarning';
import { useFilterParams } from '../../hooks/useFilterParams';
import { useToast } from '../../context/ToastContext';
import { staffApi } from '../../services/endpoints';
import { toApiError } from '../../services/api';
import { formatDateTime, timeAgo } from '../../utils/format';
import { cn } from '../../utils/cn';
import type { DeliveryItem } from '../../types/api';

const TYPE_LABEL: Record<string, string> = {
  campus_hazard_alert: 'Campus hazard alert', campus_severity_escalation: 'Severity escalation alert', campus_hazard_resolved: 'Hazard resolved alert',
  drrmo_new_report: 'New report (DRRMO)', drrmo_info_provided: 'Info provided (DRRMO)', report_submitted: 'Report received', report_under_review: 'Under review', report_verified: 'Verified',
  report_rejected: 'Rejected', info_requested: 'Info requested', severity_assigned: 'Severity assigned', severity_reclassified: 'Severity reclassified', status_in_progress: 'In progress',
  status_resolved: 'Resolved', report_closed: 'Closed', account_approved: 'Account approved', account_rejected: 'Account declined',
};
const STATUS_STYLE: Record<DeliveryItem['status'], string> = {
  sent: 'bg-emerald-100 text-emerald-800', pending: 'bg-amber-100 text-amber-900', processing: 'bg-blue-100 text-blue-800', failed: 'bg-red-100 text-red-700', cancelled: 'bg-slate-200 text-slate-700',
};

function Delivery() {
  const qc = useQueryClient();
  const toast = useToast();
  const { filters, page, set, setPage } = useFilterParams(['status', 'campaignId']);
  const [confirmAll, setConfirmAll] = useState(false);
  const params = { ...filters, page: String(page), limit: '15' };
  const summary = useQuery({ queryKey: ['delivery-summary'], queryFn: staffApi.deliverySummary, refetchInterval: 15_000 });
  const list = useQuery({ queryKey: ['deliveries', params], queryFn: () => staffApi.deliveries(params), placeholderData: (p) => p, refetchInterval: 15_000 });

  const refresh = () => { void qc.invalidateQueries({ queryKey: ['delivery-summary'] }); void qc.invalidateQueries({ queryKey: ['deliveries'] }); };
  const retryOne = useMutation({ mutationFn: staffApi.retryDelivery, onSuccess: () => { toast.success('Queued for another attempt.'); refresh(); }, onError: (e) => toast.error(toApiError(e).message) });
  const retryAll = useMutation({
    mutationFn: (campaignId?: string) => staffApi.retryFailed(campaignId),
    onSuccess: (r) => { toast.success(`${r.requeued} failed email${r.requeued === 1 ? '' : 's'} queued for retry.`); setConfirmAll(false); refresh(); },
    onError: (e) => toast.error(toApiError(e).message),
  });
  const c = summary.data?.counts;

  return (
    <div className="space-y-5">
      <EmailModeWarning />
      <QueryBoundary isLoading={summary.isLoading} isError={summary.isError} error={summary.error} refetch={() => void summary.refetch()}>
        {summary.data && c && (
          <>
            <section className="grid grid-cols-2 gap-3 md:grid-cols-4" aria-label="Delivery statistics">
              <StatCard label="Sent" value={c.sent} icon={<CheckCircle2 className="h-5 w-5" />} tone="green" />
              <StatCard label="Waiting / sending" value={c.pending + c.processing} icon={<Clock className="h-5 w-5" />} tone="orange" />
              <StatCard label="Failed" value={c.failed} icon={<MailX className="h-5 w-5" />} tone="red" />
              <StatCard label="Cancelled" value={c.cancelled} icon={<AlertTriangle className="h-5 w-5" />} tone="slate" hint="Recipient no longer active" />
            </section>
            {c.failed > 0 && (
              <Alert kind="error" title={`${c.failed} email${c.failed === 1 ? '' : 's'} could not be delivered`}>
                <div className="flex flex-wrap items-center justify-between gap-3"><span>Temporary failures retry automatically. Permanent ones (such as an invalid address) need a look. You can re-queue all failed emails.</span><Button size="sm" variant="danger" onClick={() => setConfirmAll(true)}><RefreshCw className="h-3.5 w-3.5" aria-hidden /> Retry all failed</Button></div>
              </Alert>
            )}
            <Card>
              <SectionTitle>Recent alert campaigns</SectionTitle>
              {summary.data.campaigns.length === 0 ? <p className="text-sm text-ink-muted">No campaigns yet. They appear when a hazard is published.</p> : (
                <ul className="space-y-3">
                  {summary.data.campaigns.map((cp) => {
                    const pct = cp.total ? Math.round((cp.sent / cp.total) * 100) : 0;
                    return (
                      <li key={cp.campaignId} className="rounded-2xl bg-white/70 p-3 ring-1 ring-black/5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div><p className="text-sm font-semibold text-ink">{TYPE_LABEL[cp.type] ?? cp.type}</p><p className="text-xs text-ink-muted">Started {formatDateTime(cp.createdAt)} · {cp.total} recipient{cp.total === 1 ? '' : 's'}</p></div>
                          <div className="flex items-center gap-2 text-xs"><span className="font-semibold text-emerald-700">{cp.sent} sent</span>{cp.pending > 0 && <span className="font-semibold text-amber-700">{cp.pending} waiting</span>}{cp.failed > 0 && <span className="font-semibold text-red-700">{cp.failed} failed</span>}
                            <Button size="sm" variant="secondary" onClick={() => set({ campaignId: cp.campaignId, status: '' })}>View</Button>
                            {cp.failed > 0 && <Button size="sm" variant="danger" onClick={() => retryAll.mutate(cp.campaignId)} loading={retryAll.isPending}>Retry failed</Button>}</div>
                        </div>
                        <div className="mt-2 h-2 overflow-hidden rounded-full bg-ink/10" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={`${pct}% delivered`}><div className="h-full rounded-full bg-brand" style={{ width: `${pct}%` }} /></div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </Card>
          </>
        )}
      </QueryBoundary>

      <Card>
        <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
          <SectionTitle>Email log</SectionTitle>
          <div className="flex flex-wrap items-end gap-2">
            {filters.campaignId && <Button size="sm" variant="secondary" onClick={() => set({ campaignId: '' })}>Clear campaign filter</Button>}
            <SelectInput label="Status" value={filters.status} placeholder="All statuses" wrapperClassName="w-44" options={['pending', 'processing', 'sent', 'failed', 'cancelled'].map((s) => ({ value: s, label: s[0].toUpperCase() + s.slice(1) }))} onChange={(e) => set({ status: e.target.value })} />
          </div>
        </div>
        <QueryBoundary isLoading={list.isLoading} isError={list.isError} error={list.error} refetch={() => void list.refetch()} isEmpty={list.data?.items.length === 0} empty={<EmptyState title="No emails match" description="Emails appear here as the system queues them." />}>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[40rem] text-left text-sm">
              <thead className="text-xs uppercase tracking-wide text-ink-muted"><tr>{['Recipient', 'Type', 'Status', 'Attempts', 'When', ''].map((h) => <th key={h} scope="col" className="px-3 py-2 font-semibold">{h}</th>)}</tr></thead>
              <tbody className="divide-y divide-ink/10">
                {list.data?.items.map((n) => (
                  <tr key={n.id} className="align-top">
                    <td className="px-3 py-2.5"><p className="font-medium text-ink">{n.recipientEmail}</p>{n.lastError && <p className="mt-0.5 max-w-xs truncate text-xs text-red-700" title={n.lastError}>{n.lastError}</p>}</td>
                    <td className="px-3 py-2.5 text-xs text-ink-muted">{TYPE_LABEL[n.type] ?? n.type}</td>
                    <td className="px-3 py-2.5"><span className={cn('rounded-full px-2.5 py-1 text-xs font-semibold capitalize', STATUS_STYLE[n.status])}>{n.status}</span></td>
                    <td className="px-3 py-2.5 text-xs text-ink-muted">{n.attempts}/{n.maxAttempts}</td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-xs text-ink-muted">{n.sentAt ? `Sent ${timeAgo(n.sentAt)}` : n.status === 'pending' ? `Next try ${timeAgo(n.nextAttemptAt)}`.replace('Next try just now', 'Due now') : timeAgo(n.createdAt)}</td>
                    <td className="px-3 py-2.5 text-right">{n.status === 'failed' && <Button size="sm" variant="secondary" onClick={() => retryOne.mutate(n.id)} loading={retryOne.isPending && retryOne.variables === n.id}>Retry</Button>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {list.data && <div className="mt-3"><Pagination meta={list.data.meta} onPage={setPage} /></div>}
        </QueryBoundary>
      </Card>

      <ConfirmDialog open={confirmAll} onClose={() => setConfirmAll(false)} onConfirm={() => retryAll.mutate(undefined)} loading={retryAll.isPending} title="Retry all failed emails?" message="Every failed email is queued again and will be sent by the background worker." confirmLabel="Retry all" variant="danger" />
    </div>
  );
}

export default function AdminNotificationsPage() {
  const { filters, set } = useFilterParams(['tab']);
  const tab = filters.tab === 'delivery' ? 'delivery' : 'mine';
  return (
    <>
      <PageHeader title="Notifications" subtitle="Your in-app notifications and the delivery status of emails sent by the system." />
      <div className="mb-4 inline-flex rounded-2xl bg-white/70 p-1 backdrop-blur" role="tablist" aria-label="Notification views">
        {[{ k: 'mine', l: 'My notifications' }, { k: 'delivery', l: 'Email delivery' }].map((t) => (
          <button key={t.k} role="tab" aria-selected={tab === t.k} onClick={() => set({ tab: t.k === 'mine' ? '' : t.k, status: '', campaignId: '' })}
            className={cn('rounded-xl px-4 py-2 text-sm font-semibold transition', tab === t.k ? 'bg-brand text-white shadow-sm' : 'text-ink-muted hover:text-ink')}>{t.l}</button>
        ))}
      </div>
      {tab === 'mine' ? <NotificationList /> : <Delivery />}
    </>
  );
}
