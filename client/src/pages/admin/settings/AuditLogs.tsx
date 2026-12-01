import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ScrollText } from 'lucide-react';
import { Card } from '../../../components/Cards';
import { SelectInput, TextInput } from '../../../components/Form';
import { EmptyState, QueryBoundary } from '../../../components/Feedback';
import { Pagination } from '../../../components/Pagination';
import { useDebounce } from '../../../hooks/useDebounce';
import { adminApi } from '../../../services/endpoints';
import { formatDateTime } from '../../../utils/format';

const ENTITIES = ['HazardReport', 'User', 'Building', 'Floor', 'Room', 'HazardCategory', 'ResponsibleUnit', 'Notification', 'Setting', 'AuthorizedStudent'];

export default function AuditLogs() {
  const [f, setF] = useState({ action: '', entityType: '', q: '', from: '', to: '' });
  const [page, setPage] = useState(1);
  const dAction = useDebounce(f.action);
  const dq = useDebounce(f.q);
  const params = { ...f, action: dAction.trim(), q: dq.trim(), page: String(page), limit: '25' };
  const list = useQuery({ queryKey: ['audit-logs', params], queryFn: () => adminApi.auditLogs(params), placeholderData: (p) => p });
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => { setF((x) => ({ ...x, [k]: e.target.value })); setPage(1); };

  return (
    <div className="space-y-4">
      <Card>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
          <TextInput label="Action starts with" placeholder="e.g. report." value={f.action} onChange={set('action')} />
          <SelectInput label="Record type" value={f.entityType} placeholder="All types" options={ENTITIES.map((e) => ({ value: e, label: e }))} onChange={set('entityType')} />
          <TextInput label="Search" placeholder="Actor, summary, or id" value={f.q} onChange={set('q')} />
          <TextInput label="From" type="date" value={f.from} max={f.to || undefined} onChange={set('from')} />
          <TextInput label="To" type="date" value={f.to} min={f.from || undefined} onChange={set('to')} />
        </div>
      </Card>
      <QueryBoundary isLoading={list.isLoading} isError={list.isError} error={list.error} refetch={() => void list.refetch()} isEmpty={list.data?.items.length === 0} empty={<div className="glass"><EmptyState icon={<ScrollText className="h-6 w-6" />} title="No audit entries" description="Administrative actions are recorded here." /></div>}>
        <div className="glass overflow-x-auto">
          <table className="w-full min-w-[44rem] text-left text-sm">
            <thead className="bg-ink/5 text-xs uppercase tracking-wide text-ink-muted"><tr>{['When', 'Who', 'Action', 'Details'].map((h) => <th key={h} scope="col" className="px-4 py-3 font-semibold">{h}</th>)}</tr></thead>
            <tbody className="divide-y divide-ink/10">
              {list.data?.items.map((a) => (
                <tr key={a.id} className="align-top">
                  <td className="whitespace-nowrap px-4 py-2.5 text-xs text-ink-muted">{formatDateTime(a.createdAt)}</td>
                  <td className="px-4 py-2.5 text-xs"><p className="font-medium text-ink">{a.actorEmail ?? 'System'}</p>{a.actorRole && <p className="text-ink-muted">{a.actorRole}</p>}</td>
                  <td className="px-4 py-2.5"><code className="rounded bg-ink/5 px-1.5 py-0.5 text-xs">{a.action}</code></td>
                  <td className="px-4 py-2.5 text-xs text-ink-muted">{a.summary ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {list.data && <Pagination meta={list.data.meta} onPage={setPage} />}
      </QueryBoundary>
    </div>
  );
}
