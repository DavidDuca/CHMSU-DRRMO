import { env } from '../config/env';
import { logger } from '../config/logger';
import { Notification, NotificationDoc } from '../models/Notification';
import { User } from '../models/User';
import { EmailContent, renderEmail } from '../services/email/templates';
import { EmailMessage, MAX_BATCH, SendOutcome, getEmailProvider } from '../services/email/provider';

/** A job stuck in "processing" longer than this is assumed to belong to a crashed worker and is re-claimed. */
export const LOCK_TIMEOUT_MS = 10 * 60 * 1000;
const MAX_BACKOFF_MS = 6 * 60 * 60 * 1000;

/** Exponential backoff: 15s, 30s, 1m ... capped at 6h, with +/-10% jitter so retries do not synchronize. */
export function computeBackoffMs(attempt: number, random: () => number = Math.random): number {
  const base = Math.min(MAX_BACKOFF_MS, env.NOTIFICATION_RETRY_BASE_MS * 2 ** Math.max(0, attempt - 1));
  return Math.min(MAX_BACKOFF_MS, Math.round(base * (0.9 + random() * 0.2)));
}

export interface RunSummary {
  claimed: number;
  sent: number;
  retried: number;
  failed: number;
  cancelled: number;
}
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Atomically claims due jobs. Safe with any number of concurrent workers: each job is claimed exactly once. */
export async function claimBatch(limit: number): Promise<NotificationDoc[]> {
  const claimed: NotificationDoc[] = [];
  for (let i = 0; i < limit; i++) {
    const now = new Date();
    const doc = await Notification.findOneAndUpdate(
      {
        channel: 'email',
        $or: [
          { status: 'pending', nextAttemptAt: { $lte: now } },
          { status: 'processing', lockedAt: { $lt: new Date(now.getTime() - LOCK_TIMEOUT_MS) } },
        ],
      },
      { $set: { status: 'processing', lockedAt: now }, $inc: { attempts: 1 } },
      { sort: { nextAttemptAt: 1 }, new: true },
    );
    if (!doc) break;
    claimed.push(doc);
  }
  return claimed;
}

async function markSent(n: NotificationDoc, id: string) {
  await Notification.updateOne({ _id: n._id, status: 'processing' }, { $set: { status: 'sent', sentAt: new Date(), providerMessageId: id }, $unset: { lockedAt: '', lastError: '' } });
}

async function markFailure(n: NotificationDoc, out: Extract<SendOutcome, { ok: false }>): Promise<'failed' | 'retry'> {
  const exhausted = n.attempts >= n.maxAttempts;
  if (out.permanent || exhausted) {
    await Notification.updateOne({ _id: n._id, status: 'processing' }, { $set: { status: 'failed', lastError: out.error.slice(0, 500) }, $unset: { lockedAt: '' } });
    return 'failed';
  }
  await Notification.updateOne(
    { _id: n._id, status: 'processing' },
    { $set: { status: 'pending', lastError: out.error.slice(0, 500), nextAttemptAt: new Date(Date.now() + computeBackoffMs(n.attempts)) }, $unset: { lockedAt: '' } },
  );
  return 'retry';
}

function toMessage(n: NotificationDoc): EmailMessage {
  const content = (n.payload as { content?: EmailContent } | undefined)?.content ?? { heading: n.title, intro: n.message, ctaUrl: n.link ?? undefined };
  const r = renderEmail(content, n.subject);
  return { to: n.recipientEmail, subject: r.subject, html: r.html, text: r.text };
}

/** Processes one batch of due notifications. Returns what happened (used by tests and logging). */
export async function runWorkerOnce(limit = env.NOTIFICATION_BATCH_SIZE): Promise<RunSummary> {
  const summary: RunSummary = { claimed: 0, sent: 0, retried: 0, failed: 0, cancelled: 0 };
  const jobs = await claimBatch(limit);
  summary.claimed = jobs.length;
  if (jobs.length === 0) return summary;

  // Do not email accounts that were suspended/deactivated after the notification was queued
  const users = await User.find({ _id: { $in: jobs.map((j) => j.recipientId) } }).select('accountStatus').lean();
  const active = new Set(users.filter((u) => u.accountStatus === 'active').map((u) => String(u._id)));

  const sendable: NotificationDoc[] = [];
  for (const j of jobs) {
    if (!active.has(String(j.recipientId))) {
      await Notification.updateOne({ _id: j._id, status: 'processing' }, { $set: { status: 'cancelled', lastError: 'Recipient account is not active' }, $unset: { lockedAt: '' } });
      summary.cancelled += 1;
    } else if (j.attempts > j.maxAttempts) {
      await markFailure(j, { ok: false, permanent: true, error: 'Exceeded maximum attempts (worker was interrupted)' });
      summary.failed += 1;
    } else {
      sendable.push(j);
    }
  }

  const provider = getEmailProvider();
  const gap = Math.ceil(1000 / env.EMAIL_RATE_PER_SECOND);
  for (let i = 0; i < sendable.length; i += MAX_BATCH) {
    const chunk = sendable.slice(i, i + MAX_BATCH);
    if (i > 0) await sleep(gap); // respect the provider's requests-per-second limit
    let outcomes: SendOutcome[];
    try {
      outcomes = await provider.sendMany(chunk.map(toMessage));
    } catch (err) {
      outcomes = chunk.map(() => ({ ok: false as const, permanent: false, error: `provider: ${(err as Error).message}` }));
    }
    for (let k = 0; k < chunk.length; k++) {
      const out = outcomes[k] ?? { ok: false as const, permanent: false, error: 'no outcome returned by provider' };
      if (out.ok) {
        await markSent(chunk[k], out.id);
        summary.sent += 1;
      } else if ((await markFailure(chunk[k], out)) === 'failed') summary.failed += 1;
      else summary.retried += 1;
    }
  }
  logger.info(summary, 'Notification batch processed');
  return summary;
}

/** Re-queues failed notifications (all, or one campaign / one id) for another round of attempts. */
export async function requeueFailed(filter: { id?: string; campaignId?: string } = {}) {
  const q: Record<string, unknown> = { status: 'failed' };
  if (filter.id) q._id = filter.id;
  if (filter.campaignId) q.campaignId = filter.campaignId;
  const res = await Notification.updateMany(q, { $set: { status: 'pending', attempts: 0, nextAttemptAt: new Date() }, $unset: { lastError: '', lockedAt: '' } });
  return res.modifiedCount;
}

/** Polling loop used by the web process (RUN_WORKER_IN_PROCESS) and by the dedicated worker entry. */
export function startWorker() {
  let stopped = false;
  let current: Promise<void> = Promise.resolve();
  const loop = async () => {
    while (!stopped) {
      try {
        const s = await runWorkerOnce();
        if (s.claimed > 0) continue; // more work may be waiting: no idle sleep
      } catch (err) {
        logger.error({ err }, 'Notification worker iteration failed');
      }
      await sleep(env.NOTIFICATION_POLL_INTERVAL_MS);
    }
  };
  current = loop();
  logger.info('Notification worker started');
  return {
    async stop() {
      stopped = true;
      await current;
    },
  };
}
