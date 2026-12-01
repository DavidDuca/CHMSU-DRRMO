import { createHash } from 'node:crypto';
import { Resend } from 'resend';
import { env } from '../../config/env';
import { logger } from '../../config/logger';

export interface EmailMessage {
  to: string;
  subject: string;
  html: string;
  text: string;
  replyTo?: string;
}

/** Providers never throw: every message gets an outcome so callers can retry transient failures. */
export type SendOutcome = { ok: true; id: string } | { ok: false; permanent: boolean; error: string };

export interface EmailProvider {
  readonly name: string;
  send(message: EmailMessage): Promise<SendOutcome>;
  /** Sends up to MAX_BATCH messages efficiently. Result order matches input order. */
  sendMany(messages: EmailMessage[]): Promise<SendOutcome[]>;
}

export const MAX_BATCH = 100; // Resend batch limit

/**
 * Errors that will not succeed on retry (bad address/domain/params). Everything else
 * (rate limits, 5xx, network problems, idempotency races) is treated as transient.
 */
const PERMANENT_RESEND_ERRORS = new Set([
  'validation_error',
  'invalid_parameter',
  'missing_required_field',
  'invalid_from_address',
  'invalid_access',
  'invalid_api_Key',
  'missing_api_key',
]);
export function isPermanentResendError(name: string | undefined): boolean {
  return !!name && PERMANENT_RESEND_ERRORS.has(name);
}

export class ResendProvider implements EmailProvider {
  readonly name = 'resend';
  private client: Resend;

  constructor(apiKey = env.RESEND_API_KEY, private from = env.EMAIL_FROM, private defaultReplyTo = env.EMAIL_REPLY_TO) {
    if (!apiKey) throw new Error('RESEND_API_KEY is required when EMAIL_PROVIDER=resend');
    this.client = new Resend(apiKey);
  }

  private payload(m: EmailMessage) {
    return { from: this.from, to: [m.to], subject: m.subject, html: m.html, text: m.text, replyTo: m.replyTo ?? this.defaultReplyTo };
  }

  async send(m: EmailMessage): Promise<SendOutcome> {
    try {
      const { data, error } = await this.client.emails.send(this.payload(m));
      if (error || !data) return { ok: false, permanent: isPermanentResendError(error?.name), error: `${error?.name ?? 'unknown'}: ${error?.message ?? 'empty response'}` };
      return { ok: true, id: data.id };
    } catch (err) {
      return { ok: false, permanent: false, error: `network: ${(err as Error).message}` };
    }
  }

  async sendMany(messages: EmailMessage[]): Promise<SendOutcome[]> {
    if (messages.length === 0) return [];
    if (messages.length === 1) return [await this.send(messages[0])];
    // Deterministic key: re-sending the exact same batch (e.g. after a crash) cannot duplicate emails.
    const idempotencyKey = `chmsu-${createHash('sha256').update(messages.map((m) => `${m.to}|${m.subject}`).join('\n')).digest('hex').slice(0, 40)}`;
    try {
      const { data, error } = await this.client.batch.send(messages.map((m) => this.payload(m)), { idempotencyKey });
      if (error || !data) {
        if (isPermanentResendError(error?.name)) {
          // One bad recipient fails the whole batch: isolate it by sending individually.
          logger.warn({ error }, 'Batch rejected; falling back to individual sends');
          const out: SendOutcome[] = [];
          for (const m of messages) out.push(await this.send(m));
          return out;
        }
        const failure: SendOutcome = { ok: false, permanent: false, error: `${error?.name ?? 'unknown'}: ${error?.message ?? 'empty response'}` };
        return messages.map(() => failure);
      }
      return messages.map((_, i) => (data.data[i]?.id ? { ok: true as const, id: data.data[i].id } : { ok: false as const, permanent: false, error: 'missing id in batch response' }));
    } catch (err) {
      const failure: SendOutcome = { ok: false, permanent: false, error: `network: ${(err as Error).message}` };
      return messages.map(() => failure);
    }
  }
}

/** Development provider: logs emails instead of sending them. */
export class ConsoleProvider implements EmailProvider {
  readonly name = 'console';
  private n = 0;
  async send(m: EmailMessage): Promise<SendOutcome> {
    this.n += 1;
    logger.info({ to: m.to, subject: m.subject }, '[console email provider] message not sent (development mode)');
    return { ok: true, id: `console-${this.n}` };
  }
  async sendMany(ms: EmailMessage[]) {
    return Promise.all(ms.map((m) => this.send(m)));
  }
}

let active: EmailProvider | undefined;
export function getEmailProvider(): EmailProvider {
  active ??= env.EMAIL_PROVIDER === 'resend' ? new ResendProvider() : new ConsoleProvider();
  return active;
}
/** Test seam and provider swap point. */
export function setEmailProvider(p: EmailProvider | null) {
  active = p ?? undefined;
}
