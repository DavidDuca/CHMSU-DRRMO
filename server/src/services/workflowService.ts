import type { Request } from 'express';
import {
  ReportStatus,
  SAFETY_ADVISORY_DEFAULTS,
  SEVERITY_RANK,
  STATUS_TRANSITIONS,
  Severity,
} from '../config/constants';
import { HazardReport, HazardReportDoc } from '../models/HazardReport';
import { ResponseAction, SeverityHistory, StatusHistory } from '../models/History';
import { ResponsibleUnit } from '../models/ResponsibleUnit';
import type { UserDoc } from '../models/User';
import { ApiError } from '../utils/ApiError';
import { requireObjectId } from '../utils/http';
import { logAudit } from './audit';
import { emitDomainEvent } from './events';
import { getStorage, uploadImages } from './storage';

export interface Ctx {
  actor: UserDoc;
  req: Request;
}

export async function loadOrThrow(rawId: unknown): Promise<HazardReportDoc> {
  const report = await HazardReport.findById(requireObjectId(rawId, 'report id'));
  if (!report) throw ApiError.notFound('Report not found');
  return report;
}

const auditReport = (ctx: Ctx, r: HazardReportDoc, action: string, summary: string, metadata?: Record<string, unknown>) =>
  logAudit(ctx.req, { action, entityType: 'HazardReport', entityId: String(r._id), summary: `${r.referenceNumber}: ${summary}`, metadata });

/**
 * Core status transition. Validates against the backend transition map, applies the change atomically
 * (conditional on the previous status, so concurrent edits cannot both win), and records history.
 */
async function transition(
  report: HazardReportDoc,
  to: ReportStatus,
  ctx: Ctx,
  opts: { remarks?: string; event?: string; set?: Record<string, unknown>; unset?: Record<string, ''> } = {},
): Promise<HazardReportDoc> {
  const from = report.status as ReportStatus;
  if (!STATUS_TRANSITIONS[from].includes(to)) {
    throw ApiError.unprocessable(`Cannot change status from "${from}" to "${to}"`);
  }
  const now = new Date();
  const set: Record<string, unknown> = { status: to, ...(opts.set ?? {}) };
  const unset: Record<string, ''> = { ...(opts.unset ?? {}) };
  switch (to) {
    case 'under_review': set.underReviewAt = now; break;
    case 'verified': set.verifiedAt = now; set.verifiedBy = ctx.actor._id; break;
    case 'in_progress': set.inProgressAt = now; unset.resolvedAt = ''; break;
    case 'resolved': set.resolvedAt = now; break;
    case 'closed': set.closedAt = now; break;
    case 'submitted': unset.underReviewAt = ''; break;
  }
  const updated = await HazardReport.findOneAndUpdate(
    { _id: report._id, status: from },
    { $set: set, ...(Object.keys(unset).length ? { $unset: unset } : {}) },
    { new: true },
  );
  if (!updated) throw ApiError.conflict('This report was just updated by someone else. Please refresh and try again.');
  await StatusHistory.create({
    reportId: report._id,
    previousStatus: from,
    newStatus: to,
    changedBy: ctx.actor._id,
    remarks: opts.remarks,
    event: opts.event ?? to,
    changedAt: now,
  });
  return updated;
}

export async function startReview(report: HazardReportDoc, ctx: Ctx, remarks?: string) {
  if (report.status !== 'submitted') throw ApiError.unprocessable('Only submitted reports can be placed under review');
  const updated = await transition(report, 'under_review', ctx, { remarks: remarks ?? 'Report is now under review' });
  await auditReport(ctx, updated, 'report.under_review', 'placed under review');
  emitDomainEvent('report.under_review', String(updated._id), String(ctx.actor._id));
  return updated;
}

export async function verifyReport(report: HazardReportDoc, ctx: Ctx, remarks?: string) {
  if (report.status !== 'under_review') throw ApiError.unprocessable('Only reports under review can be verified');
  const updated = await transition(report, 'verified', ctx, {
    remarks: remarks ?? 'Report verified as a valid hazard',
    set: { reviewOutcome: 'none' },
    unset: { reviewReason: '' },
  });
  await auditReport(ctx, updated, 'report.verified', 'verified');
  emitDomainEvent('report.verified', String(updated._id), String(ctx.actor._id));
  return updated;
}

/**
 * Rejection is a documented outcome, not a seventh status: the report is closed with reviewOutcome="rejected"
 * and the reason is stored and shown to the reporter. Reports are never deleted.
 */
export async function rejectReport(report: HazardReportDoc, ctx: Ctx, reason: string) {
  if (report.status !== 'submitted' && report.status !== 'under_review') {
    throw ApiError.unprocessable('Only submitted or under-review reports can be rejected');
  }
  const from = report.status;
  const now = new Date();
  const updated = await HazardReport.findOneAndUpdate(
    { _id: report._id, status: from },
    { $set: { status: 'closed', closedAt: now, reviewOutcome: 'rejected', reviewReason: reason, publicationStatus: 'unpublished' } },
    { new: true },
  );
  if (!updated) throw ApiError.conflict('This report was just updated by someone else. Please refresh and try again.');
  await StatusHistory.create({
    reportId: report._id, previousStatus: from, newStatus: 'closed', changedBy: ctx.actor._id, remarks: reason, event: 'rejected', changedAt: now,
  });
  await auditReport(ctx, updated, 'report.rejected', 'rejected', { reason });
  emitDomainEvent('report.rejected', String(updated._id), String(ctx.actor._id), { reason });
  return updated;
}

export async function requestInfo(report: HazardReportDoc, ctx: Ctx, reason: string) {
  if (report.status !== 'under_review') throw ApiError.unprocessable('Additional information can only be requested while a report is under review');
  const updated = await HazardReport.findOneAndUpdate(
    { _id: report._id, status: 'under_review' },
    { $set: { reviewOutcome: 'info_requested', reviewReason: reason } },
    { new: true },
  );
  if (!updated) throw ApiError.conflict('This report was just updated by someone else. Please refresh and try again.');
  await StatusHistory.create({
    reportId: report._id, previousStatus: 'under_review', newStatus: 'under_review', changedBy: ctx.actor._id, remarks: reason, event: 'info_requested',
  });
  await auditReport(ctx, updated, 'report.info_requested', 'additional information requested', { reason });
  emitDomainEvent('report.info_requested', String(updated._id), String(ctx.actor._id), { reason });
  return updated;
}

/** Reporter answers an information request (text plus optional extra photos). */
export async function provideInfo(report: HazardReportDoc, ctx: Ctx, message: string, files: Express.Multer.File[]) {
  if (String(report.reporterId) !== String(ctx.actor._id)) throw ApiError.notFound('Report not found');
  if (report.reviewOutcome !== 'info_requested') throw ApiError.unprocessable('DRRMO has not requested additional information for this report');
  const stored = files.length ? await uploadImages(files, `reports/${new Date().getUTCFullYear()}`) : [];
  try {
    const updated = await HazardReport.findOneAndUpdate(
      { _id: report._id, reviewOutcome: 'info_requested' },
      {
        $set: { reviewOutcome: 'none' },
        $unset: { reviewReason: '' },
        ...(stored.length ? { $push: { photos: { $each: stored.map((s) => ({ ...s, uploadedBy: ctx.actor._id, kind: 'info_update' })) } } } : {}),
      },
      { new: true },
    );
    if (!updated) throw ApiError.conflict('This request was already answered.');
    await StatusHistory.create({
      reportId: report._id, previousStatus: updated.status, newStatus: updated.status, changedBy: ctx.actor._id, remarks: message, event: 'info_provided',
    });
    await auditReport(ctx, updated, 'report.info_provided', 'reporter provided additional information');
    emitDomainEvent('report.info_provided', String(updated._id), String(ctx.actor._id));
    return updated;
  } catch (err) {
    await getStorage().destroy(stored.map((s) => s.publicId)).catch(() => undefined);
    throw err;
  }
}

export async function setSeverity(report: HazardReportDoc, ctx: Ctx, severity: Severity, reason?: string) {
  if (report.status === 'submitted') throw ApiError.unprocessable('Place the report under review before assigning severity');
  if (report.status === 'closed') throw ApiError.unprocessable('Severity cannot be changed on a closed report');
  const previous = (report.severity as Severity | undefined) ?? null;
  if (previous === severity) throw ApiError.unprocessable('The report already has this severity');
  if (previous && (!reason || reason.length < 3)) throw ApiError.badRequest('A reason is required when reclassifying severity');

  const updated = await HazardReport.findOneAndUpdate(
    { _id: report._id, status: report.status, severity: previous ?? { $exists: false } },
    { $set: { severity, severityRank: SEVERITY_RANK[severity], severityRankAsc: SEVERITY_RANK[severity] } },
    { new: true },
  );
  if (!updated) throw ApiError.conflict('This report was just updated by someone else. Please refresh and try again.');
  await SeverityHistory.create({
    reportId: report._id, previousSeverity: previous, newSeverity: severity, changedBy: ctx.actor._id, reason,
  });
  const escalated = previous ? SEVERITY_RANK[severity] > SEVERITY_RANK[previous] : false;
  await auditReport(ctx, updated, previous ? 'report.severity_reclassified' : 'report.severity_assigned', `severity ${previous ?? 'unrated'} -> ${severity}`, { reason });
  emitDomainEvent('report.severity_changed', String(updated._id), String(ctx.actor._id), {
    previous, severity, escalated, reclassified: previous !== null, published: updated.publicationStatus === 'published',
  });
  return updated;
}

export async function assignUnit(report: HazardReportDoc, ctx: Ctx, unitId: string, personnel?: string) {
  if (report.status === 'closed') throw ApiError.unprocessable('Cannot assign a unit on a closed report');
  const unit = await ResponsibleUnit.findById(unitId);
  if (!unit || !unit.isActive) throw ApiError.unprocessable('Invalid or inactive responsible unit');
  report.responsibleUnitId = unit._id;
  if (personnel !== undefined) report.assignedPersonnel = personnel || undefined;
  await report.save();
  await auditReport(ctx, report, 'report.unit_assigned', `assigned to ${unit.name}`, { personnel });
  return report;
}

export async function recordResponse(
  report: HazardReportDoc,
  ctx: Ctx,
  input: { description: string; actionsTaken?: string; responseDate?: Date; internalNotes?: string; responsibleUnitId?: string; assignedPersonnel?: string },
  files: Express.Multer.File[],
) {
  if (!['verified', 'in_progress', 'resolved'].includes(report.status)) {
    throw ApiError.unprocessable('Response actions can only be recorded for verified hazards');
  }
  if (input.responsibleUnitId) {
    const unit = await ResponsibleUnit.findById(input.responsibleUnitId);
    if (!unit || !unit.isActive) throw ApiError.unprocessable('Invalid or inactive responsible unit');
  }
  const stored = files.length ? await uploadImages(files, `responses/${new Date().getUTCFullYear()}`) : [];
  try {
    const action = await ResponseAction.create({
      reportId: report._id,
      responsibleUnitId: input.responsibleUnitId ?? report.responsibleUnitId,
      assignedPersonnel: input.assignedPersonnel ?? report.assignedPersonnel,
      description: input.description,
      actionsTaken: input.actionsTaken,
      responseDate: input.responseDate ?? new Date(),
      internalNotes: input.internalNotes,
      evidence: stored.map((s) => ({ url: s.url, publicId: s.publicId })),
      recordedBy: ctx.actor._id,
    });
    if (input.responsibleUnitId) {
      report.responsibleUnitId = input.responsibleUnitId as unknown as typeof report.responsibleUnitId;
      if (input.assignedPersonnel !== undefined) report.assignedPersonnel = input.assignedPersonnel || undefined;
      await report.save();
    }
    await auditReport(ctx, report, 'report.response_recorded', 'response action recorded', { actionId: String(action._id) });
    return action;
  } catch (err) {
    await getStorage().destroy(stored.map((s) => s.publicId)).catch(() => undefined);
    throw err;
  }
}

/** Generic status update (in progress / resolved / closed / etc.), validated against the transition map. */
export async function changeStatus(report: HazardReportDoc, ctx: Ctx, to: ReportStatus, remarks?: string) {
  if (to === 'under_review' && report.status === 'submitted') return startReview(report, ctx, remarks);
  if (to === 'verified') return verifyReport(report, ctx, remarks);
  if (to === 'resolved' && (!remarks || remarks.length < 3)) {
    throw ApiError.badRequest('Resolution remarks are required to mark a hazard as resolved');
  }
  const from = report.status;
  const updated = await transition(report, to, ctx, { remarks });
  await auditReport(ctx, updated, 'report.status_changed', `status ${from} -> ${to}`, { remarks });
  emitDomainEvent('report.status_changed', String(updated._id), String(ctx.actor._id), { previous: from, status: to });
  return updated;
}

export async function publishHazard(report: HazardReportDoc, ctx: Ctx, advisory?: string) {
  if (report.publicationStatus === 'published') throw ApiError.conflict('This hazard is already published');
  if (!['verified', 'in_progress'].includes(report.status)) {
    throw ApiError.unprocessable('Only verified, active hazards can be published');
  }
  if (!report.severity) throw ApiError.unprocessable('Assign a severity before publishing');
  const severity = report.severity as Severity;
  const now = new Date();
  const updated = await HazardReport.findOneAndUpdate(
    { _id: report._id, publicationStatus: { $ne: 'published' }, status: { $in: ['verified', 'in_progress'] } },
    { $set: { publicationStatus: 'published', publishedAt: now, publishedBy: ctx.actor._id, safetyAdvisory: advisory || report.safetyAdvisory || SAFETY_ADVISORY_DEFAULTS[severity] } },
    { new: true },
  );
  if (!updated) throw ApiError.conflict('This report was just updated by someone else. Please refresh and try again.');
  await StatusHistory.create({
    reportId: report._id, previousStatus: updated.status, newStatus: updated.status, changedBy: ctx.actor._id, remarks: 'Hazard published to the campus feed', event: 'published', changedAt: now,
  });
  await auditReport(ctx, updated, 'hazard.published', 'published to campus feed');
  emitDomainEvent('hazard.published', String(updated._id), String(ctx.actor._id));
  return updated;
}

export async function withdrawHazard(report: HazardReportDoc, ctx: Ctx, reason: string) {
  if (report.publicationStatus !== 'published') throw ApiError.unprocessable('Only published hazards can be withdrawn');
  const updated = await HazardReport.findOneAndUpdate(
    { _id: report._id, publicationStatus: 'published' },
    { $set: { publicationStatus: 'withdrawn' } },
    { new: true },
  );
  if (!updated) throw ApiError.conflict('This report was just updated by someone else. Please refresh and try again.');
  await StatusHistory.create({
    reportId: report._id, previousStatus: updated.status, newStatus: updated.status, changedBy: ctx.actor._id, remarks: reason, event: 'withdrawn',
  });
  await auditReport(ctx, updated, 'hazard.withdrawn', 'withdrawn from campus feed', { reason });
  emitDomainEvent('hazard.withdrawn', String(updated._id), String(ctx.actor._id), { reason });
  return updated;
}

export async function updateNotes(report: HazardReportDoc, ctx: Ctx, notes: string) {
  report.internalNotes = notes || undefined;
  await report.save();
  await auditReport(ctx, report, 'report.notes_updated', 'internal notes updated');
  return report;
}
