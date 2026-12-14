/* eslint-disable @typescript-eslint/no-explicit-any */
import { PipelineStage } from 'mongoose';
import { REPORT_STATUSES, SEVERITIES } from '../config/constants';
import { env } from '../config/env';
import { HazardCategory } from '../models/HazardCategory';
import { HazardReport } from '../models/HazardReport';
import { Building } from '../models/Location';

export interface Range { from?: Date; to?: Date }

const match = (r: Range): PipelineStage[] =>
  r.from || r.to ? [{ $match: { serverTimestamp: { ...(r.from ? { $gte: r.from } : {}), ...(r.to ? { $lte: r.to } : {}) } } }] : [];

const countBy = async (field: string, r: Range) =>
  HazardReport.aggregate<{ _id: any; count: number }>([...match(r), { $group: { _id: `$${field}`, count: { $sum: 1 } } }]);

export async function summary(r: Range) {
  const [byStatus, bySeverity, published] = await Promise.all([
    countBy('status', r),
    countBy('severity', r),
    HazardReport.countDocuments({ publicationStatus: 'published', status: { $in: ['verified', 'in_progress'] } }),
  ]);
  const status = Object.fromEntries(REPORT_STATUSES.map((s) => [s, 0])) as Record<string, number>;
  let total = 0;
  for (const row of byStatus) { status[row._id] = row.count; total += row.count; }
  const sev = Object.fromEntries(SEVERITIES.map((s) => [s, 0])) as Record<string, number>;
  for (const row of bySeverity) if (row._id) sev[row._id] = row.count;
  return {
    total,
    submitted: status.submitted,
    underReview: status.under_review,
    verified: status.verified,
    inProgress: status.in_progress,
    resolved: status.resolved,
    closed: status.closed,
    critical: sev.critical,
    high: sev.high,
    activePublishedHazards: published,
  };
}

export async function severityDistribution(r: Range) {
  const rows = await countBy('severity', r);
  const m = new Map(rows.map((x) => [x._id ?? 'unrated', x.count]));
  return [...SEVERITIES, 'unrated' as const].map((s) => ({ severity: s, count: m.get(s) ?? 0 }));
}

export async function statusDistribution(r: Range) {
  const rows = await countBy('status', r);
  const m = new Map(rows.map((x) => [x._id, x.count]));
  return REPORT_STATUSES.map((s) => ({ status: s, count: m.get(s) ?? 0 }));
}

export async function categoryDistribution(r: Range) {
  const [rows, cats] = await Promise.all([countBy('categoryId', r), HazardCategory.find().lean()]);
  const m = new Map(rows.map((x) => [String(x._id), x.count]));
  return cats.map((c) => ({ categoryId: String(c._id), name: c.name, count: m.get(String(c._id)) ?? 0 })).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
}

export async function buildingDistribution(r: Range) {
  const [rows, buildings] = await Promise.all([countBy('buildingId', r), Building.find().lean()]);
  const m = new Map(rows.map((x) => [String(x._id), x.count]));
  return buildings.map((b) => ({ buildingId: String(b._id), code: b.code?.trim() || null, name: b.name, count: m.get(String(b._id)) ?? 0 })).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
}

/** Monthly submissions for the last N months (zero-filled), grouped in the configured timezone. */
export async function monthly(months: number, now = new Date()) {
  const keyOf = (d: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: env.APP_TIMEZONE, year: 'numeric', month: '2-digit' }).format(d).slice(0, 7);
  const keys: string[] = [];
  // Walk back month by month from the middle of the current month to avoid end-of-month overflow
  const anchor = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 15));
  for (let i = months - 1; i >= 0; i--) keys.push(keyOf(new Date(Date.UTC(anchor.getUTCFullYear(), anchor.getUTCMonth() - i, 15))));
  const start = new Date(Date.UTC(anchor.getUTCFullYear(), anchor.getUTCMonth() - months, 1)); // one extra month of slack, filtered by key below
  const rows = await HazardReport.aggregate<{ _id: string; count: number }>([
    { $match: { serverTimestamp: { $gte: start } } },
    { $group: { _id: { $dateToString: { format: '%Y-%m', date: '$serverTimestamp', timezone: env.APP_TIMEZONE } }, count: { $sum: 1 } } },
  ]);
  const m = new Map(rows.map((x) => [x._id, x.count]));
  return keys.map((k) => ({ month: k, count: m.get(k) ?? 0 }));
}

const median = (xs: number[]) => {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
};
const round1 = (n: number | null) => (n === null ? null : Math.round(n * 10) / 10);

/** Resolution time = hours from submission to the Resolved status, for reports that reached it. */
export async function resolution(r: Range) {
  const docs = await HazardReport.find({ resolvedAt: { $exists: true }, ...(r.from || r.to ? { serverTimestamp: { ...(r.from ? { $gte: r.from } : {}), ...(r.to ? { $lte: r.to } : {}) } } : {}) })
    .select('serverTimestamp resolvedAt severity')
    .limit(10000)
    .lean();
  const hours = docs.map((d) => ({ h: (d.resolvedAt!.getTime() - d.serverTimestamp.getTime()) / 3_600_000, severity: d.severity ?? 'unrated' }));
  const all = hours.map((x) => Math.max(0, x.h));
  const avg = all.length ? all.reduce((a, b) => a + b, 0) / all.length : null;
  const buckets = [
    { label: 'Under 24 hours', count: all.filter((h) => h < 24).length },
    { label: '1 to 3 days', count: all.filter((h) => h >= 24 && h < 72).length },
    { label: '3 to 7 days', count: all.filter((h) => h >= 72 && h < 168).length },
    { label: 'Over 7 days', count: all.filter((h) => h >= 168).length },
  ];
  const bySeverity = [...SEVERITIES, 'unrated'].map((s) => {
    const xs = hours.filter((x) => x.severity === s).map((x) => Math.max(0, x.h));
    return { severity: s, count: xs.length, averageHours: round1(xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null) };
  });
  return { resolvedCount: all.length, averageHours: round1(avg), medianHours: round1(median(all)), fastestHours: round1(all.length ? Math.min(...all) : null), slowestHours: round1(all.length ? Math.max(...all) : null), buckets, bySeverity };
}

export async function overview(r: Range, months: number) {
  const [s, sev, cat, bld, st, mon, res] = await Promise.all([summary(r), severityDistribution(r), categoryDistribution(r), buildingDistribution(r), statusDistribution(r), monthly(months), resolution(r)]);
  return { summary: s, bySeverity: sev, byCategory: cat, byBuilding: bld, byStatus: st, monthly: mon, resolution: res };
}
