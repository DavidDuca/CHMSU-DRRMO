import { AlertOctagon, CheckCircle2, ClipboardList, FileCheck2, FileSearch, FileText, Lock, ShieldAlert, Wrench } from 'lucide-react';
import { ChartCard, CountBarChart, MonthlyChart, SeverityDonut } from './Charts';
import { StatCard } from './Cards';
import type { AnalyticsOverview } from '../types/api';
import { BRAND_HEX, SEVERITY_HEX, STATUS_LABEL } from '../utils/constants';
import { formatHours } from '../utils/format';

export function AnalyticsStats({ data }: { data: AnalyticsOverview }) {
  const s = data.summary;
  return (
    <section aria-label="Report statistics" className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
      <StatCard label="Total reports" value={s.total} icon={<ClipboardList className="h-5 w-5" />} tone="green" />
      <StatCard label="Submitted" value={s.submitted} icon={<FileText className="h-5 w-5" />} tone="slate" />
      <StatCard label="Under review" value={s.underReview} icon={<FileSearch className="h-5 w-5" />} tone="blue" />
      <StatCard label="Verified hazards" value={s.verified} icon={<FileCheck2 className="h-5 w-5" />} tone="green" />
      <StatCard label="Critical hazards" value={s.critical} icon={<AlertOctagon className="h-5 w-5" />} tone="red" />
      <StatCard label="High-severity hazards" value={s.high} icon={<ShieldAlert className="h-5 w-5" />} tone="orange" />
      <StatCard label="In progress" value={s.inProgress} icon={<Wrench className="h-5 w-5" />} tone="orange" />
      <StatCard label="Resolved" value={s.resolved} icon={<CheckCircle2 className="h-5 w-5" />} tone="green" />
      <StatCard label="Closed" value={s.closed} icon={<Lock className="h-5 w-5" />} tone="slate" />
      <StatCard label="Active published hazards" value={s.activePublishedHazards} icon={<ShieldAlert className="h-5 w-5" />} tone="blue" hint="Visible to students now" />
    </section>
  );
}

export function AnalyticsCharts({ data }: { data: AnalyticsOverview }) {
  const total = data.summary.total;
  const none = total === 0;
  // Only categories that actually have reports: nine empty rows would just be noise
  const catData = data.byCategory.filter((c) => c.count > 0).map((c) => ({ name: c.name, count: c.count }));
  const bldData = data.byBuilding.map((b) => ({ name: b.code ?? 'No code', count: b.count }));
  const statusData = data.byStatus.map((s) => ({ name: STATUS_LABEL[s.status], count: s.count }));
  const r = data.resolution;
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <ChartCard title="Reports by category" isEmpty={none} summary={catData.map((c) => `${c.name}: ${c.count}`).join(', ')}><CountBarChart data={catData} horizontal color={BRAND_HEX.green} /></ChartCard>
      <ChartCard title="Reports by severity" subtitle="Unrated = not yet classified" isEmpty={none} summary={data.bySeverity.map((s) => `${s.severity}: ${s.count}`).join(', ')}><SeverityDonut data={data.bySeverity} /></ChartCard>
      <ChartCard title="Reports by building" isEmpty={none} summary={bldData.map((b) => `${b.name}: ${b.count}`).join(', ')}><CountBarChart data={bldData} color={BRAND_HEX.blue} /></ChartCard>
      <ChartCard title="Reports by status" isEmpty={none} summary={statusData.map((s) => `${s.name}: ${s.count}`).join(', ')}><CountBarChart data={statusData} color={BRAND_HEX.orange} /></ChartCard>
      <ChartCard title="Monthly submissions" subtitle="Last 12 months" isEmpty={data.monthly.every((m) => m.count === 0)} summary={data.monthly.map((m) => `${m.month}: ${m.count}`).join(', ')}><MonthlyChart data={data.monthly} /></ChartCard>
      <ChartCard title="Hazard resolution time" subtitle={r.resolvedCount ? `Average ${formatHours(r.averageHours)} · median ${formatHours(r.medianHours)} · ${r.resolvedCount} resolved` : undefined} isEmpty={r.resolvedCount === 0}
        summary={r.buckets.map((b) => `${b.label}: ${b.count}`).join(', ')}>
        <CountBarChart data={r.buckets.map((b) => ({ name: b.label, count: b.count }))} color={SEVERITY_HEX.low} />
      </ChartCard>
    </div>
  );
}
