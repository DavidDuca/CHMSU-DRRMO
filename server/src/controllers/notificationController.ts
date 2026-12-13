/* eslint-disable @typescript-eslint/no-explicit-any */
import { Request, Response } from 'express';
import { FilterQuery } from 'mongoose';
import { z } from 'zod';
import { NOTIFICATION_STATUSES, NOTIFICATION_TYPES } from '../config/constants';
import { env } from '../config/env';
import { Notification, NotificationAttrs } from '../models/Notification';
import { ApiError } from '../utils/ApiError';
import { getPagination, ok, parse, requireObjectId } from '../utils/http';
import { requeueFailed } from '../jobs/notificationWorker';
import { logAudit } from '../services/audit';

/* ---------- In-app inbox (any signed-in, approved user) ---------- */
const serializeInbox = (n: any) => ({
  id: String(n._id), type: n.type, title: n.title, message: n.message, link: n.link ?? null,
  reportId: n.reportId ? String(n.reportId) : null, read: !!n.readAt, readAt: n.readAt ?? null, createdAt: n.createdAt,
});

export async function listMine(req: Request, res: Response) {
  const me = req.user!._id;
  const { page, limit, skip } = getPagination(req.query as Record<string, unknown>, 15);
  const filter: FilterQuery<NotificationAttrs> = { recipientId: me, status: { $ne: 'cancelled' } };
  if (req.query.unread === 'true') filter.readAt = { $exists: false };
  const [items, total, unreadCount] = await Promise.all([
    Notification.find(filter).sort({ createdAt: -1, _id: -1 }).skip(skip).limit(limit).lean(),
    Notification.countDocuments(filter),
    Notification.countDocuments({ recipientId: me, status: { $ne: 'cancelled' }, readAt: { $exists: false } }),
  ]);
  return ok(res, items.map(serializeInbox), { page, limit, total, totalPages: Math.ceil(total / limit), unreadCount });
}

export async function markRead(req: Request, res: Response) {
  const id = requireObjectId(req.params.id, 'notification id');
  const n = await Notification.findOneAndUpdate({ _id: id, recipientId: req.user!._id }, { $set: { readAt: new Date() } }, { new: true });
  if (!n) throw ApiError.notFound('Notification not found');
  return ok(res, serializeInbox(n));
}

export async function markAllRead(req: Request, res: Response) {
  const r = await Notification.updateMany({ recipientId: req.user!._id, readAt: { $exists: false } }, { $set: { readAt: new Date() } });
  return ok(res, { updated: r.modifiedCount });
}

/* ---------- Delivery tracking (DRRMO / admin) ---------- */
const deliveryQuery = z.object({
  status: z.preprocess((v) => (v === '' ? undefined : v), z.enum(NOTIFICATION_STATUSES).optional()),
  type: z.preprocess((v) => (v === '' ? undefined : v), z.enum(NOTIFICATION_TYPES).optional()),
  campaignId: z.preprocess((v) => (v === '' ? undefined : v), z.string().max(200).optional()),
});

const serializeDelivery = (n: any) => ({
  id: String(n._id), type: n.type, subject: n.subject, recipientEmail: n.recipientEmail, status: n.status, attempts: n.attempts, maxAttempts: n.maxAttempts,
  lastError: n.lastError ?? null, nextAttemptAt: n.nextAttemptAt, sentAt: n.sentAt ?? null, campaignId: n.campaignId ?? null,
  reportId: n.reportId ? String(n.reportId) : null, createdAt: n.createdAt,
});

export async function listDeliveries(req: Request, res: Response) {
  const q = parse(deliveryQuery, req.query);
  const { page, limit, skip } = getPagination(req.query as Record<string, unknown>, 20);
  const filter: FilterQuery<NotificationAttrs> = {};
  if (q.status) filter.status = q.status;
  if (q.type) filter.type = q.type;
  if (q.campaignId) filter.campaignId = q.campaignId;
  const [items, total] = await Promise.all([
    Notification.find(filter).sort({ createdAt: -1, _id: -1 }).skip(skip).limit(limit).lean(),
    Notification.countDocuments(filter),
  ]);
  return ok(res, items.map(serializeDelivery), { page, limit, total, totalPages: Math.ceil(total / limit) });
}

export async function deliverySummary(_req: Request, res: Response) {
  const [byStatus, campaigns] = await Promise.all([
    Notification.aggregate([{ $group: { _id: '$status', count: { $sum: 1 } } }]),
    Notification.aggregate([
      { $match: { campaignId: { $exists: true, $ne: null } } },
      {
        $group: {
          _id: '$campaignId', type: { $first: '$type' }, reportId: { $first: '$reportId' }, createdAt: { $min: '$createdAt' }, total: { $sum: 1 },
          sent: { $sum: { $cond: [{ $eq: ['$status', 'sent'] }, 1, 0] } },
          failed: { $sum: { $cond: [{ $eq: ['$status', 'failed'] }, 1, 0] } },
          pending: { $sum: { $cond: [{ $in: ['$status', ['pending', 'processing']] }, 1, 0] } },
        },
      },
      { $sort: { createdAt: -1 } },
      { $limit: 10 },
    ]),
  ]);
  const counts: Record<string, number> = { pending: 0, processing: 0, sent: 0, failed: 0, cancelled: 0 };
  for (const r of byStatus) counts[r._id] = r.count;
  return ok(res, {
    // 'console' means emails are only written to the server log, never delivered
    emailProvider: env.EMAIL_PROVIDER,
    counts,
    campaigns: campaigns.map((c: any) => ({ campaignId: c._id, type: c.type, reportId: c.reportId ? String(c.reportId) : null, createdAt: c.createdAt, total: c.total, sent: c.sent, failed: c.failed, pending: c.pending })),
  });
}

export async function retryOne(req: Request, res: Response) {
  const id = requireObjectId(req.params.id, 'notification id');
  const n = await Notification.findById(id);
  if (!n) throw ApiError.notFound('Notification not found');
  if (n.status !== 'failed') throw ApiError.unprocessable('Only failed notifications can be retried');
  const count = await requeueFailed({ id });
  await logAudit(req, { action: 'notification.retry', entityType: 'Notification', entityId: id, summary: `Retry queued for ${n.recipientEmail}` });
  return ok(res, { requeued: count });
}

export async function retryFailed(req: Request, res: Response) {
  const body = parse(z.object({ campaignId: z.string().max(200).optional() }), req.body ?? {});
  const count = await requeueFailed({ campaignId: body.campaignId });
  await logAudit(req, { action: 'notification.retry_failed', entityType: 'Notification', summary: `Re-queued ${count} failed notifications`, metadata: { campaignId: body.campaignId } });
  return ok(res, { requeued: count });
}
