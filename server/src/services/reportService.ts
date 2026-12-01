/* eslint-disable @typescript-eslint/no-explicit-any */
import type { Request } from 'express';
import { Building, Floor, Room } from '../models/Location';
import { HazardCategory } from '../models/HazardCategory';
import { HazardReport } from '../models/HazardReport';
import { ResponseAction, SeverityHistory, StatusHistory } from '../models/History';
import { nextSequence } from '../models/Counter';
import type { UserDoc } from '../models/User';
import { ApiError } from '../utils/ApiError';
import { getStorage, uploadImages } from './storage';
import { logAudit } from './audit';
import { emitDomainEvent } from './events';
import { REPORT_POPULATE, serializeOwner, serializePublic, serializeStaff } from './reportSerializers';
import { canSubmitReport } from './auth/permissions';
import type { z } from 'zod';
import type { createReportSchema } from '../validators/report';

export type CreateReportInput = z.infer<typeof createReportSchema>;

/** Verifies building/floor/room exist, are active, and form a valid chain. */
export async function validateLocation(buildingId: string, floorId: string, roomId: string) {
  const [building, floor, room] = await Promise.all([
    Building.findById(buildingId),
    Floor.findById(floorId),
    Room.findById(roomId),
  ]);
  if (!building || !floor || !room) throw ApiError.unprocessable('Invalid location: building, floor, or room does not exist');
  if (!building.isActive || !floor.isActive || !room.isActive) {
    throw ApiError.unprocessable('Invalid location: the selected building, floor, or room is no longer available');
  }
  if (String(floor.buildingId) !== String(building._id) || String(room.floorId) !== String(floor._id)) {
    throw ApiError.unprocessable('Invalid location combination: the floor or room does not belong to the selected building');
  }
}

export async function generateReferenceNumber(now = new Date()): Promise<string> {
  const year = now.getUTCFullYear();
  const seq = await nextSequence(`report-${year}`);
  return `HZ-${year}-${String(seq).padStart(6, '0')}`;
}

export async function createReport(
  user: UserDoc,
  input: CreateReportInput,
  files: Express.Multer.File[],
  req: Request,
) {
  if (!canSubmitReport(user)) {
    throw ApiError.forbidden('Your account is not allowed to submit reports.');
  }
  const category = await HazardCategory.findById(input.categoryId);
  if (!category || !category.isActive) throw ApiError.unprocessable('Invalid or inactive hazard category');
  await validateLocation(input.buildingId, input.floorId, input.roomId);

  const now = new Date();
  const stored = await uploadImages(files, `reports/${now.getUTCFullYear()}`);

  try {
    const report = await HazardReport.create({
      referenceNumber: await generateReferenceNumber(now),
      reporterId: user._id,
      title: input.title,
      categoryId: input.categoryId,
      description: input.description,
      buildingId: input.buildingId,
      floorId: input.floorId,
      roomId: input.roomId,
      photos: stored.map((s) => ({ ...s, uploadedBy: user._id, kind: 'report' })),
      clientTimestamp: input.clientTimestamp,
      clientTimezone: input.clientTimezone,
      serverTimestamp: now,
      status: 'submitted',
    });
    await StatusHistory.create({
      reportId: report._id,
      previousStatus: null,
      newStatus: 'submitted',
      changedBy: user._id,
      remarks: 'Report submitted',
      event: 'submitted',
      changedAt: now,
    });
    await logAudit(req, { action: 'report.submitted', entityType: 'HazardReport', entityId: String(report._id), summary: `Report ${report.referenceNumber} submitted` });
    emitDomainEvent('report.submitted', String(report._id), String(user._id));
    return report;
  } catch (err) {
    // Do not leave orphaned images if the database write fails
    await getStorage().destroy(stored.map((s) => s.publicId)).catch(() => undefined);
    throw err;
  }
}

export type Audience = 'staff' | 'owner' | 'public';

export async function loadReport(id: string) {
  return HazardReport.findById(id).populate(REPORT_POPULATE).lean<any>();
}

/** Chronological timeline of status and severity changes. Staff names are hidden from students. */
export async function buildTimeline(reportId: string, audience: Audience) {
  const [statuses, severities] = await Promise.all([
    StatusHistory.find({ reportId }).populate('changedBy', 'fullName role').lean<any[]>(),
    SeverityHistory.find({ reportId }).populate('changedBy', 'fullName role').lean<any[]>(),
  ]);
  const who = (u: any) =>
    audience === 'staff' ? (u ? { id: String(u._id), name: u.fullName, role: u.role } : null) : { name: u?.role === 'student' ? 'You' : 'DRRMO' };

  const items = [
    ...statuses.map((s) => ({
      type: 'status' as const,
      at: s.changedAt,
      previousStatus: s.previousStatus ?? null,
      status: s.newStatus,
      event: s.event ?? null,
      remarks: s.remarks ?? null,
      by: who(s.changedBy),
    })),
    ...severities.map((s) => ({
      type: 'severity' as const,
      at: s.changedAt,
      previousSeverity: s.previousSeverity ?? null,
      severity: s.newSeverity,
      remarks: s.reason ?? null,
      by: who(s.changedBy),
    })),
  ];
  return items.sort((a, b) => new Date(a.at).getTime() - new Date(b.at).getTime());
}

export async function buildDetail(reportId: string, audience: Audience) {
  const r = await loadReport(reportId);
  if (!r) throw ApiError.notFound('Report not found');
  if (audience === 'public') return { report: serializePublic(r) };
  const timeline = await buildTimeline(reportId, audience);
  if (audience === 'owner') return { report: serializeOwner(r), timeline };
  const actions = await ResponseAction.find({ reportId })
    .sort({ responseDate: -1 })
    .populate('responsibleUnitId', 'name')
    .populate('recordedBy', 'fullName')
    .lean<any[]>();
  return {
    report: serializeStaff(r),
    timeline,
    responseActions: actions.map((a) => ({
      id: String(a._id),
      description: a.description,
      actionsTaken: a.actionsTaken ?? null,
      responseDate: a.responseDate,
      internalNotes: a.internalNotes ?? null,
      responsibleUnit: a.responsibleUnitId ? { id: String(a.responsibleUnitId._id), name: a.responsibleUnitId.name } : null,
      assignedPersonnel: a.assignedPersonnel ?? null,
      evidence: (a.evidence ?? []).filter((e: any) => !e.purgedAt).map((e: any) => ({ url: e.url, publicId: e.publicId })),
      recordedBy: a.recordedBy ? { id: String(a.recordedBy._id), name: a.recordedBy.fullName } : null,
      createdAt: a.createdAt,
    })),
  };
}
