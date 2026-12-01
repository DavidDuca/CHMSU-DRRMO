import { FilterQuery, SortOrder } from 'mongoose';
import { HazardReportAttrs } from '../models/HazardReport';
import { escapeRegex } from '../utils/http';
import { ReportListQuery } from '../validators/report';

export const SORTS: Record<string, Record<string, SortOrder>> = {
  newest: { serverTimestamp: -1, _id: -1 },
  oldest: { serverTimestamp: 1, _id: 1 },
  severity_desc: { severityRank: -1, serverTimestamp: -1 },
  severity_asc: { severityRankAsc: 1, serverTimestamp: -1 },
  updated: { updatedAt: -1, _id: -1 },
};

const VIEW_FILTERS: Record<string, FilterQuery<HazardReportAttrs>> = {
  pending: { status: { $in: ['submitted', 'under_review'] }, reviewOutcome: { $ne: 'rejected' } },
  active: { status: { $in: ['verified', 'in_progress'] } },
  in_progress: { status: 'in_progress' },
  resolved: { status: { $in: ['resolved', 'closed'] }, reviewOutcome: { $ne: 'rejected' } },
  rejected: { reviewOutcome: 'rejected' },
};

function range(from?: Date, to?: Date) {
  if (!from && !to) return undefined;
  return { ...(from ? { $gte: from } : {}), ...(to ? { $lte: to } : {}) };
}

/** Builds a Mongo filter from validated query params. `base` carries the scope (own reports / published feed). */
export function buildReportFilter(q: ReportListQuery, base: FilterQuery<HazardReportAttrs> = {}) {
  const clauses: FilterQuery<HazardReportAttrs>[] = [base];
  if (q.view && !q.status) clauses.push(VIEW_FILTERS[q.view]);

  const eq: FilterQuery<HazardReportAttrs> = {};
  if (q.categoryId) eq.categoryId = q.categoryId;
  if (q.severity) eq.severity = q.severity;
  if (q.buildingId) eq.buildingId = q.buildingId;
  if (q.floorId) eq.floorId = q.floorId;
  if (q.roomId) eq.roomId = q.roomId;
  if (q.status) eq.status = q.status;
  if (q.reviewOutcome) eq.reviewOutcome = q.reviewOutcome;
  if (q.reporterId) eq.reporterId = q.reporterId;
  if (q.responsibleUnitId) eq.responsibleUnitId = q.responsibleUnitId;
  const submitted = range(q.submittedFrom, q.submittedTo);
  if (submitted) eq.serverTimestamp = submitted;
  const verified = range(q.verifiedFrom, q.verifiedTo);
  if (verified) eq.verifiedAt = verified;
  const updated = range(q.updatedFrom, q.updatedTo);
  if (updated) eq.updatedAt = updated;
  clauses.push(eq);

  if (q.q) {
    const rx = new RegExp(escapeRegex(q.q), 'i');
    clauses.push({ $or: [{ title: rx }, { description: rx }, { referenceNumber: rx }] });
  }
  const nonEmpty = clauses.filter((c) => Object.keys(c).length > 0);
  return nonEmpty.length === 0 ? {} : nonEmpty.length === 1 ? nonEmpty[0] : { $and: nonEmpty };
}

export const sortFor = (key?: string) => SORTS[key ?? 'newest'] ?? SORTS.newest;
