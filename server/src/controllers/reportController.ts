/* eslint-disable @typescript-eslint/no-explicit-any */
import { Request, Response } from 'express';
import { FilterQuery } from 'mongoose';
import { HazardReport, HazardReportAttrs } from '../models/HazardReport';
import { ApiError } from '../utils/ApiError';
import { getPagination, ok, parse, requireObjectId } from '../utils/http';
import { assertValidImages } from '../middleware/upload';
import { createReportSchema, provideInfoSchema, reportListQuerySchema, ReportListQuery } from '../validators/report';
import { buildReportFilter, sortFor } from '../services/reportQuery';
import { buildDetail, createReport } from '../services/reportService';
import { REPORT_POPULATE, serializeOwner, serializePublic } from '../services/reportSerializers';
import { loadOrThrow, provideInfo } from '../services/workflowService';
import { generateHazardSuggestions } from '../services/hazardAnalysis';
import { HazardCategory } from '../models/HazardCategory';
import { MIME_BY_TYPE, detectImageType } from '../utils/imageValidation';

const PUBLIC_STATUSES = ['verified', 'in_progress', 'resolved'];
const publicScope = (): FilterQuery<HazardReportAttrs> => ({ publicationStatus: 'published', status: { $in: PUBLIC_STATUSES } });

async function paginate(req: Request, base: FilterQuery<HazardReportAttrs>, q: ReportListQuery, serialize: (r: any) => unknown) {
  const { page, limit, skip } = getPagination(req.query as Record<string, unknown>, 10);
  const filter = buildReportFilter(q, base);
  const [items, total] = await Promise.all([
    HazardReport.find(filter).sort(sortFor(q.sort)).skip(skip).limit(limit).populate(REPORT_POPULATE).lean<any[]>(),
    HazardReport.countDocuments(filter),
  ]);
  return { data: items.map(serialize), meta: { page, limit, total, totalPages: Math.ceil(total / limit) } };
}

export async function submitReport(req: Request, res: Response) {
  // Cheap checks first (files, fields), database-backed checks after
  const files = assertValidImages(req.files as Express.Multer.File[] | undefined, { min: 1 });
  const input = parse(createReportSchema, req.body);
  const report = await createReport(req.user!, input, files, req);
  return ok(res, { id: String(report._id), referenceNumber: report.referenceNumber, submittedAt: report.serverTimestamp, status: report.status }, undefined, 201);
}

export async function analyzeHazardPhoto(req: Request, res: Response) {
  const file = assertValidImages(req.file ? [req.file] : undefined, { min: 1 })[0];
  const type = detectImageType(file.buffer);
  if (!type) throw ApiError.badRequest(`"${file.originalname}" is not a valid JPEG, PNG, or WebP image.`);

  const categories = await HazardCategory.find({ isActive: true }).select('_id name').lean();
  const suggestions = await generateHazardSuggestions(file.buffer, MIME_BY_TYPE[type], categories.map((c) => ({ id: String(c._id), name: c.name })));
  return ok(res, suggestions);
}

export async function listMine(req: Request, res: Response) {
  const q = parse(reportListQuerySchema, req.query);
  // Students cannot probe other reporters/units through filters
  const { data, meta } = await paginate(req, { reporterId: req.user!._id }, { ...q, reporterId: undefined, responsibleUnitId: undefined, view: undefined }, serializeOwner);
  return ok(res, data, meta);
}

export async function getMine(req: Request, res: Response) {
  const id = requireObjectId(req.params.id, 'report id');
  const owned = await HazardReport.exists({ _id: id, reporterId: req.user!._id });
  if (!owned) throw ApiError.notFound('Report not found'); // 404, not 403: do not reveal other users' reports
  return ok(res, await buildDetail(id, 'owner'));
}

export async function answerInfoRequest(req: Request, res: Response) {
  const report = await loadOrThrow(req.params.id);
  const { message } = parse(provideInfoSchema, req.body);
  const files = assertValidImages(req.files as Express.Multer.File[] | undefined, { min: 0 });
  await provideInfo(report, { actor: req.user!, req }, message, files);
  return ok(res, await buildDetail(String(report._id), 'owner'));
}

export async function studentDashboard(req: Request, res: Response) {
  const me = req.user!._id;
  const [byStatus, recent, campus] = await Promise.all([
    HazardReport.aggregate([{ $match: { reporterId: me } }, { $group: { _id: '$status', count: { $sum: 1 } } }]),
    HazardReport.find({ reporterId: me }).sort({ serverTimestamp: -1 }).limit(5).populate(REPORT_POPULATE).lean<any[]>(),
    HazardReport.aggregate([
      { $match: { publicationStatus: 'published', status: { $in: ['verified', 'in_progress'] } } },
      { $group: { _id: '$severity', count: { $sum: 1 } } },
    ]),
  ]);
  const counts = { total: 0, submitted: 0, under_review: 0, verified: 0, in_progress: 0, resolved: 0, closed: 0 } as Record<string, number>;
  for (const row of byStatus) { counts[row._id] = row.count; counts.total += row.count; }
  const bySeverity = { low: 0, moderate: 0, high: 0, critical: 0 } as Record<string, number>;
  let activeTotal = 0;
  for (const row of campus) { if (row._id) bySeverity[row._id] = row.count; activeTotal += row.count; }
  return ok(res, { counts, recentReports: recent.map(serializeOwner), campusHazards: { activeTotal, bySeverity } });
}

/* ---- Campus Hazards (published feed, read-only) ---- */
export async function listPublished(req: Request, res: Response) {
  const q = parse(reportListQuerySchema, req.query);
  const { data, meta } = await paginate(req, publicScope(), { ...q, reporterId: undefined, responsibleUnitId: undefined, reviewOutcome: undefined, view: undefined }, serializePublic);
  return ok(res, data, meta);
}

export async function getPublished(req: Request, res: Response) {
  const id = requireObjectId(req.params.id, 'hazard id');
  const exists = await HazardReport.exists({ _id: id, ...publicScope() });
  if (!exists) throw ApiError.notFound('Hazard not found');
  return ok(res, await buildDetail(id, 'public'));
}
