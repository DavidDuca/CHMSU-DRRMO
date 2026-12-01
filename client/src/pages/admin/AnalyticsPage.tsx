import { useQuery } from '@tanstack/react-query';
import { useSearchParams } from 'react-router-dom';
import { PageHeader, Card, SectionTitle } from '../../components/Cards';
import { QueryBoundary } from '../../components/Feedback';
import { TextInput, SelectInput } from '../../components/Form';
import { Button } from '../../components/Button';
import { AnalyticsCharts, AnalyticsStats } from '../../components/AnalyticsView';
import { analyticsApi } from '../../services/endpoints';
import { formatHours } from '../../utils/format';
import { SEVERITY_LABEL, Severity } from '../../utils/constants';

export default function AnalyticsPage() {
  const [sp, setSp] = useSearchParams();
  const from = sp.get('from') ?? '';
  const to = sp.get('to') ?? '';
  const months = sp.get('months') ?? '12';
  const set = (k: string, v: string) => { const n = new URLSearchParams(sp); if (v) n.set(k, v); else n.delete(k); setSp(n, { replace: true }); };
  const params = { from, to, months };
  const q = useQuery({ queryKey: ['analytics', 'overview', params], queryFn: () => analyticsApi.overview(params), placeholderData: (p) => p });
  const r = q.data?.resolution;

  return (
    <>
      <PageHeader title="Analytics" subtitle="Trends and response performance. Filter by submission date." />
      <Card className="mb-5">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <TextInput label="Submitted from" type="date" value={from} max={to || undefined} onChange={(e) => set('from', e.target.value)} />
          <TextInput label="Submitted to" type="date" value={to} min={from || undefined} onChange={(e) => set('to', e.target.value)} />
          <SelectInput label="Monthly chart range" value={months} options={[3, 6, 12, 24, 36].map((m) => ({ value: String(m), label: `Last ${m} months` }))} onChange={(e) => set('months', e.target.value)} />
          <div className="flex items-end"><Button variant="secondary" onClick={() => setSp(new URLSearchParams(), { replace: true })} disabled={!from && !to && months === '12'}>Reset</Button></div>
        </div>
      </Card>
      <QueryBoundary isLoading={q.isLoading} isError={q.isError} error={q.error} refetch={() => void q.refetch()}>
        {q.data && r && (
          <div className="space-y-5">
            <AnalyticsStats data={q.data} />
            <AnalyticsCharts data={q.data} />
            <Card>
              <SectionTitle>Resolution time</SectionTitle>
              <p className="mb-3 text-xs text-ink-muted">Time from submission to “Resolved”, for reports that reached that status.</p>
              {r.resolvedCount === 0 ? <p className="text-sm text-ink-muted">No reports have been resolved in this period yet.</p> : (
                <div className="grid gap-4 md:grid-cols-2">
                  <dl className="grid grid-cols-2 gap-3 text-sm">
                    {[['Resolved reports', String(r.resolvedCount)], ['Average', formatHours(r.averageHours)], ['Median', formatHours(r.medianHours)], ['Fastest', formatHours(r.fastestHours)], ['Slowest', formatHours(r.slowestHours)]].map(([k, v]) => (
                      <div key={k} className="rounded-xl bg-white/70 px-3 py-2"><dt className="text-xs text-ink-muted">{k}</dt><dd className="font-semibold text-ink">{v}</dd></div>
                    ))}
                  </dl>
                  <table className="w-full text-left text-sm">
                    <caption className="sr-only">Average resolution time by severity</caption>
                    <thead className="text-xs uppercase tracking-wide text-ink-muted"><tr><th className="py-1 font-semibold">Severity</th><th className="py-1 font-semibold">Resolved</th><th className="py-1 font-semibold">Average</th></tr></thead>
                    <tbody>{r.bySeverity.filter((s) => s.count > 0).map((s) => (
                      <tr key={s.severity} className="border-t border-ink/10"><td className="py-1.5">{s.severity === 'unrated' ? 'Unrated' : SEVERITY_LABEL[s.severity as Severity]}</td><td>{s.count}</td><td>{formatHours(s.averageHours)}</td></tr>
                    ))}</tbody>
                  </table>
                </div>
              )}
            </Card>
          </div>
        )}
      </QueryBoundary>
    </>
  );
}
