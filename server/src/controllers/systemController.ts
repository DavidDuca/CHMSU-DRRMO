/* eslint-disable @typescript-eslint/no-explicit-any */
import { Request, Response } from 'express';
import { FilterQuery } from 'mongoose';
import { z } from 'zod';
import { env } from '../config/env';
import { AuditLog } from '../models/AuditLog';
import { Setting } from '../models/Setting';
import { escapeRegex, getPagination, ok, parse } from '../utils/http';
import { ALLOWED_MIME_TYPES } from '../utils/imageValidation';
import { logAudit } from '../services/audit';

/** Upload limits for the submit form (single source of truth: the server's environment). */
export async function uploadConfig(_req: Request, res: Response) {
  return ok(res, {
    maxImages: env.MAX_IMAGES_PER_REPORT,
    maxImageSizeMb: env.MAX_IMAGE_SIZE_MB,
    allowedTypes: ALLOWED_MIME_TYPES,
    aiAnalysisEnabled: Boolean(env.GEMINI_API_KEY),
  });
}

const blank = (v: unknown) => (v === '' || v === null ? undefined : v);
const date = (end: boolean) =>
  z.preprocess((v) => {
    v = blank(v);
    if (typeof v !== 'string') return v;
    return /^\d{4}-\d{2}-\d{2}$/.test(v) ? new Date(`${v}T${end ? '23:59:59.999' : '00:00:00.000'}Z`) : new Date(v);
  }, z.date().optional());

const auditQuery = z.object({
  action: z.preprocess(blank, z.string().trim().max(100).optional()),
  entityType: z.preprocess(blank, z.string().trim().max(100).optional()),
  q: z.preprocess(blank, z.string().trim().max(100).optional()),
  from: date(false),
  to: date(true),
});

export async function listAuditLogs(req: Request, res: Response) {
  const q = parse(auditQuery, req.query);
  const { page, limit, skip } = getPagination(req.query as Record<string, unknown>, 25);
  const filter: FilterQuery<any> = {};
  if (q.action) filter.action = new RegExp(`^${escapeRegex(q.action)}`, 'i');
  if (q.entityType) filter.entityType = q.entityType;
  if (q.q) {
    const rx = new RegExp(escapeRegex(q.q), 'i');
    filter.$or = [{ actorEmail: rx }, { summary: rx }, { entityId: rx }];
  }
  if (q.from || q.to) filter.createdAt = { ...(q.from ? { $gte: q.from } : {}), ...(q.to ? { $lte: q.to } : {}) };
  const [items, total] = await Promise.all([
    AuditLog.find(filter).sort({ createdAt: -1, _id: -1 }).skip(skip).limit(limit).lean<any[]>(),
    AuditLog.countDocuments(filter),
  ]);
  return ok(
    res,
    items.map((a) => ({ id: String(a._id), action: a.action, entityType: a.entityType, entityId: a.entityId ?? null, summary: a.summary ?? null, actorEmail: a.actorEmail ?? null, actorRole: a.actorRole ?? null, ip: a.ip ?? null, createdAt: a.createdAt })),
    { page, limit, total, totalPages: Math.ceil(total / limit) },
  );
}

const KEY = 'alerts.escalationOnly';
export async function getSettings(_req: Request, res: Response) {
  const s = await Setting.findOne({ key: KEY }).lean();
  return ok(res, { escalationOnly: s ? s.value !== false : true });
}

export async function updateSettings(req: Request, res: Response) {
  const { escalationOnly } = parse(z.object({ escalationOnly: z.boolean() }), req.body);
  await Setting.updateOne(
    { key: KEY },
    { $set: { value: escalationOnly, updatedBy: req.user!._id, description: 'Only email the campus on severity escalation (not de-escalation)' } },
    { upsert: true },
  );
  await logAudit(req, { action: 'settings.updated', entityType: 'Setting', entityId: KEY, summary: `Campus escalation emails: ${escalationOnly ? 'escalations only' : 'all severity changes'}` });
  return ok(res, { escalationOnly });
}
