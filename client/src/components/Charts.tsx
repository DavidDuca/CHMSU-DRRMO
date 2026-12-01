import { ReactNode } from 'react';
import { Bar, BarChart, CartesianGrid, Cell, Legend, Line, LineChart, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { BRAND_HEX, SEVERITY_HEX, SEVERITY_LABEL, Severity } from '../utils/constants';

export function ChartCard({ title, subtitle, children, isEmpty, summary }: { title: string; subtitle?: string; children: ReactNode; isEmpty?: boolean; summary?: string }) {
  return (
    <section className="glass p-4 sm:p-5" aria-label={title}>
      <h3 className="text-sm font-semibold text-ink">{title}</h3>
      {subtitle && <p className="text-xs text-ink-muted">{subtitle}</p>}
      <div className="mt-3 h-64 w-full">
        {isEmpty ? <div className="flex h-full items-center justify-center text-sm text-ink-muted">No data for this period yet.</div> : children}
      </div>
      {summary && <p className="sr-only">{summary}</p>}
    </section>
  );
}

const axis = { fontSize: 11, fill: '#52625a' };
const tooltip = { contentStyle: { borderRadius: 12, border: '1px solid #e5e7eb', fontSize: 12 } };

export function CountBarChart({ data, color = BRAND_HEX.green, horizontal, colors }: { data: { name: string; count: number }[]; color?: string; horizontal?: boolean; colors?: string[] }) {
  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart data={data} layout={horizontal ? 'vertical' : 'horizontal'} margin={{ top: 4, right: 8, left: horizontal ? 8 : -16, bottom: 0 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="#0000001a" horizontal={!horizontal} vertical={!!horizontal} />
        {horizontal ? <><XAxis type="number" allowDecimals={false} tick={axis} /><YAxis type="category" dataKey="name" width={110} tick={axis} /></> : <><XAxis dataKey="name" tick={axis} interval={0} /><YAxis allowDecimals={false} tick={axis} /></>}
        <Tooltip {...tooltip} cursor={{ fill: '#0000000d' }} />
        <Bar dataKey="count" name="Reports" radius={[6, 6, 0, 0]} fill={color}>
          {colors && data.map((_, i) => <Cell key={i} fill={colors[i % colors.length]} />)}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}

export function SeverityDonut({ data }: { data: { severity: Severity | 'unrated'; count: number }[] }) {
  const rows = data.filter((d) => d.count > 0).map((d) => ({ name: d.severity === 'unrated' ? 'Unrated' : SEVERITY_LABEL[d.severity], value: d.count, key: d.severity }));
  return (
    <ResponsiveContainer width="100%" height="100%">
      <PieChart>
        <Pie data={rows} dataKey="value" nameKey="name" innerRadius="55%" outerRadius="85%" paddingAngle={2}>
          {rows.map((r) => <Cell key={r.key} fill={SEVERITY_HEX[r.key]} />)}
        </Pie>
        <Tooltip {...tooltip} />
        <Legend iconType="circle" wrapperStyle={{ fontSize: 12 }} />
      </PieChart>
    </ResponsiveContainer>
  );
}

const monthLabel = (m: string) => new Date(`${m}-15T00:00:00Z`).toLocaleDateString('en', { month: 'short', year: '2-digit', timeZone: 'UTC' });
export function MonthlyChart({ data }: { data: { month: string; count: number }[] }) {
  const rows = data.map((d) => ({ name: monthLabel(d.month), count: d.count }));
  return (
    <ResponsiveContainer width="100%" height="100%">
      <LineChart data={rows} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="#0000001a" />
        <XAxis dataKey="name" tick={axis} /><YAxis allowDecimals={false} tick={axis} />
        <Tooltip {...tooltip} />
        <Line type="monotone" dataKey="count" name="Reports" stroke={BRAND_HEX.green} strokeWidth={3} dot={{ r: 3, fill: BRAND_HEX.green }} activeDot={{ r: 5 }} />
      </LineChart>
    </ResponsiveContainer>
  );
}
