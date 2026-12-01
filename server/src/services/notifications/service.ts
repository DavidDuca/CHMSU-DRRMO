/* eslint-disable @typescript-eslint/no-explicit-any */
import { Types } from 'mongoose';
import { env } from '../../config/env';
import { logger } from '../../config/logger';
import type { NotificationType, Severity } from '../../config/constants';
import { HazardReport } from '../../models/HazardReport';
import { Notification } from '../../models/Notification';
import { User, UserDoc } from '../../models/User';
import { BuildArgs, Built, ReportCtx, buildNotification } from './content';

export interface Recipient {
  id: string;
  email: string;
  name?: string;
}

export interface NewNotification {
  recipient: Recipient;
  type: NotificationType;
  reportId?: string;
  dedupeKey: string;
  built: Built;
  campaignId?: string;
}

/**
 * Inserts notifications, silently skipping any whose dedupeKey already exists (duplicate prevention
 * that also holds under concurrency, because dedupeKey carries a unique index).
 */
export async function enqueueNotifications(items: NewNotification[]): Promise<{ created: number; skipped: number }> {
  if (items.length === 0) return { created: 0, skipped: 0 };
  const now = new Date();
  const res = await Notification.bulkWrite(
    items.map((n) => ({
      updateOne: {
        filter: { dedupeKey: n.dedupeKey },
        update: {
          $setOnInsert: {
            recipientId: new Types.ObjectId(n.recipient.id),
            recipientEmail: n.recipient.email.toLowerCase(),
            type: n.type,
            reportId: n.reportId ? new Types.ObjectId(n.reportId) : undefined,
            subject: n.built.subject,
            title: n.built.title,
            message: n.built.message,
            link: n.built.link,
            payload: { content: n.built.content },
            channel: 'email',
            dedupeKey: n.dedupeKey,
            status: 'pending',
            attempts: 0,
            maxAttempts: env.NOTIFICATION_MAX_ATTEMPTS,
            nextAttemptAt: now,
            campaignId: n.campaignId,
          },
        },
        upsert: true,
      },
    })),
    { ordered: false },
  );
  const created = res.upsertedCount;
  return { created, skipped: items.length - created };
}

export const toRecipient = (u: Pick<UserDoc, '_id' | 'email' | 'fullName'>): Recipient => ({ id: String(u._id), email: u.email, name: u.fullName });

export async function loadReportCtx(reportId: string): Promise<{ ctx: ReportCtx; reporter: Recipient } | null> {
  const r: any = await HazardReport.findById(reportId)
    .populate('categoryId', 'name')
    .populate('buildingId', 'name')
    .populate('floorId', 'name')
    .populate('roomId', 'name')
    .populate('reporterId', 'email fullName')
    .lean();
  if (!r || !r.reporterId) return null;
  return {
    ctx: {
      id: String(r._id),
      referenceNumber: r.referenceNumber,
      title: r.title,
      description: r.description,
      categoryName: r.categoryId?.name ?? 'Uncategorized',
      buildingName: r.buildingId?.name ?? 'Unknown building',
      floorName: r.floorId?.name ?? 'Unknown floor',
      roomName: r.roomId?.name ?? 'Unknown room',
      severity: (r.severity as Severity | undefined) ?? null,
      safetyAdvisory: r.safetyAdvisory ?? null,
      publishedAt: r.publishedAt ?? null,
      status: r.status,
    },
    reporter: { id: String(r.reporterId._id), email: r.reporterId.email, name: r.reporterId.fullName },
  };
}

/** Active DRRMO personnel. If none exist yet, administrators receive these so alerts are never silently lost. */
export async function getStaffRecipients(): Promise<Recipient[]> {
  let staff = await User.find({ role: 'drrmo', accountStatus: 'active' }).select('email fullName').lean();
  if (staff.length === 0) staff = await User.find({ role: 'admin', accountStatus: 'active' }).select('email fullName').lean();
  return staff.map((u) => toRecipient(u as any));
}

/** Every active, approved student account (cursor-based so very large campuses do not load into memory at once). */
export async function* campusRecipientChunks(chunkSize = 500): AsyncGenerator<Recipient[]> {
  const cursor = User.find({ role: 'student', verificationStatus: 'verified', accountStatus: 'active' }).select('email fullName').lean().cursor();
  let buf: Recipient[] = [];
  for await (const u of cursor) {
    buf.push(toRecipient(u as any));
    if (buf.length >= chunkSize) {
      yield buf;
      buf = [];
    }
  }
  if (buf.length) yield buf;
}

/** Queues one campus-wide alert (a personalized notification per student). Returns totals. */
export async function enqueueCampusAlert(args: { type: NotificationType; ctx: ReportCtx; keyPrefix: string; campaignId: string; previousSeverity?: Severity | null }) {
  let created = 0;
  let skipped = 0;
  for await (const chunk of campusRecipientChunks()) {
    const items: NewNotification[] = chunk.map((rcpt) => ({
      recipient: rcpt,
      type: args.type,
      reportId: args.ctx.id,
      dedupeKey: `${args.keyPrefix}:${rcpt.id}`,
      campaignId: args.campaignId,
      built: buildNotification({ type: args.type, report: args.ctx, recipientName: rcpt.name, previousSeverity: args.previousSeverity } satisfies BuildArgs),
    }));
    const r = await enqueueNotifications(items);
    created += r.created;
    skipped += r.skipped;
  }
  logger.info({ campaign: args.campaignId, created, skipped }, 'Campus alert queued');
  return { created, skipped };
}

/** Account decision emails (approved/rejected by staff). */
export async function notifyAccountDecision(user: Pick<UserDoc, '_id' | 'email' | 'fullName'>, decision: 'approved' | 'rejected', note?: string) {
  const type: NotificationType = decision === 'approved' ? 'account_approved' : 'account_rejected';
  await enqueueNotifications([
    {
      recipient: toRecipient(user),
      type,
      dedupeKey: `account:${decision}:${String(user._id)}:${Date.now()}`,
      built: buildNotification({ type, recipientName: user.fullName, accountNote: note }),
    },
  ]);
}
