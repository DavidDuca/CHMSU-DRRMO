/* eslint-disable @typescript-eslint/no-explicit-any */
import { Request, Response } from 'express';
import { HazardReport } from '../models/HazardReport';
import { User } from '../models/User';
import { escapeRegex, getPagination, ok, parse } from '../utils/http';
import { assertValidImages } from '../middleware/upload';
import * as v from '../validators/report';
import { buildReportFilter, sortFor } from '../services/reportQuery';
import { buildDetail } from '../services/reportService';
import { REPORT_POPULATE, serializeStaff } from '../services/reportSerializers';
import * as wf from '../services/workflowService';

const ctx = (req: Request): wf.Ctx => ({ actor: req.user!, req });
const detail = async (res: Response, id: unknown) => ok(res, await buildDetail(String(id), 'staff'));

export async function listAll(req: Request, res: Response) {
  const q = parse(v.reportListQuerySchema, req.query);
  const { page, limit, skip } = getPagination(req.query as Record<string, unknown>, 10);
  let reporterIds: unknown[] | undefined;
  if (q.reporterQ) {
    // "Reporter" filter: match by name, email, or Student ID
    const rx = new RegExp(escapeRegex(q.reporterQ), 'i');
    reporterIds = (await User.find({ $or: [{ fullName: rx }, { email: rx }, { studentId: rx }] }).select('_id').limit(200).lean()).map((u) => u._id);
  }
  const filter = buildReportFilter(q, reporterIds ? { reporterId: { $in: reporterIds } } : {});
  const [items, total] = await Promise.all([
    HazardReport.find(filter).sort(sortFor(q.sort)).skip(skip).limit(limit).populate(REPORT_POPULATE).lean<any[]>(),
    HazardReport.countDocuments(filter),
  ]);
  return ok(res, items.map(serializeStaff), { page, limit, total, totalPages: Math.ceil(total / limit) });
}

export async function getOne(req: Request, res: Response) {
  const report = await wf.loadOrThrow(req.params.id);
  return detail(res, report._id);
}

export async function review(req: Request, res: Response) {
  const { remarks } = parse(v.remarksSchema, req.body ?? {});
  return detail(res, (await wf.startReview(await wf.loadOrThrow(req.params.id), ctx(req), remarks))._id);
}
export async function verify(req: Request, res: Response) {
  const { remarks } = parse(v.remarksSchema, req.body ?? {});
  return detail(res, (await wf.verifyReport(await wf.loadOrThrow(req.params.id), ctx(req), remarks))._id);
}
export async function reject(req: Request, res: Response) {
  const { reason } = parse(v.reasonSchema, req.body);
  return detail(res, (await wf.rejectReport(await wf.loadOrThrow(req.params.id), ctx(req), reason))._id);
}
export async function requestInfo(req: Request, res: Response) {
  const { reason } = parse(v.reasonSchema, req.body);
  return detail(res, (await wf.requestInfo(await wf.loadOrThrow(req.params.id), ctx(req), reason))._id);
}
export async function severity(req: Request, res: Response) {
  const { severity: sev, reason } = parse(v.severitySchema, req.body);
  return detail(res, (await wf.setSeverity(await wf.loadOrThrow(req.params.id), ctx(req), sev, reason))._id);
}
export async function assignUnit(req: Request, res: Response) {
  const { responsibleUnitId, assignedPersonnel } = parse(v.assignUnitSchema, req.body);
  return detail(res, (await wf.assignUnit(await wf.loadOrThrow(req.params.id), ctx(req), responsibleUnitId, assignedPersonnel))._id);
}
export async function recordResponse(req: Request, res: Response) {
  const report = await wf.loadOrThrow(req.params.id);
  const input = parse(v.responseActionSchema, req.body);
  const files = assertValidImages(req.files as Express.Multer.File[] | undefined, { min: 0 });
  await wf.recordResponse(report, ctx(req), input, files);
  return ok(res, await buildDetail(String(report._id), 'staff'), undefined, 201);
}
export async function changeStatus(req: Request, res: Response) {
  const { status, remarks } = parse(v.statusChangeSchema, req.body);
  return detail(res, (await wf.changeStatus(await wf.loadOrThrow(req.params.id), ctx(req), status, remarks))._id);
}
export async function resolve(req: Request, res: Response) {
  const { remarks } = parse(v.resolveSchema, req.body);
  return detail(res, (await wf.changeStatus(await wf.loadOrThrow(req.params.id), ctx(req), 'resolved', remarks))._id);
}
export async function close(req: Request, res: Response) {
  const { remarks } = parse(v.remarksSchema, req.body ?? {});
  return detail(res, (await wf.changeStatus(await wf.loadOrThrow(req.params.id), ctx(req), 'closed', remarks))._id);
}
export async function publish(req: Request, res: Response) {
  const { safetyAdvisory } = parse(v.publishSchema, req.body ?? {});
  return detail(res, (await wf.publishHazard(await wf.loadOrThrow(req.params.id), ctx(req), safetyAdvisory))._id);
}
export async function withdraw(req: Request, res: Response) {
  const { reason } = parse(v.reasonSchema, req.body);
  return detail(res, (await wf.withdrawHazard(await wf.loadOrThrow(req.params.id), ctx(req), reason))._id);
}
export async function notes(req: Request, res: Response) {
  const { internalNotes } = parse(v.notesSchema, req.body);
  return detail(res, (await wf.updateNotes(await wf.loadOrThrow(req.params.id), ctx(req), internalNotes))._id);
}
