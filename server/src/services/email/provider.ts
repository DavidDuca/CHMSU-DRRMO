import { createHash } from 'node:crypto';
import nodemailer from 'nodemailer';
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

export const MAX_BATCH = 100; // Resend batch limit; SMTP uses a bounded connection pool.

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

export function isPermanentSmtpError(err: unknown): boolean {
  if (!(err instanceof Error) || !('responseCode' in err)) return false;
  const code = err.responseCode;
  return typeof code === 'number' && code >= 500 && code < 600;
}

interface NodemailerProviderConfig {
  host: string;
  port: number;
  secure: boolean;
  requireTLS: boolean;
  user: string;
  pass: string;
  from: string;
  replyTo?: string;
}

interface SmtpMailOptions {
  from: string;
  to: string;
  subject: string;
  html: string;
  text: string;
  replyTo?: string;
}

type MailTransport = {
  sendMail(options: SmtpMailOptions): Promise<{ messageId: string }>;
};

export class NodemailerProvider implements EmailProvider {
  readonly name = 'nodemailer';
  private transporter: MailTransport;

  constructor(
    private config: NodemailerProviderConfig = {
      host: env.SMTP_HOST,
      port: env.SMTP_PORT,
      secure: env.SMTP_SECURE ?? env.SMTP_PORT === 465,
      requireTLS: env.SMTP_REQUIRE_TLS ?? true,
      user: env.SMTP_USER,
      pass: env.SMTP_PASS,
      from: env.EMAIL_FROM,
      replyTo: env.EMAIL_REPLY_TO,
    },
    transporter?: MailTransport,
  ) {
    if (!config.host) throw new Error('SMTP_HOST is required when EMAIL_PROVIDER=nodemailer');
    if (Boolean(config.user) !== Boolean(config.pass)) {
      throw new Error('SMTP_USER and SMTP_PASS must both be set when SMTP authentication is used');
    }

    this.transporter = transporter ?? nodemailer.createTransport({
      host: config.host,
      port: config.port,
      secure: config.secure,
      requireTLS: config.requireTLS && !config.secure,
      pool: true,
      maxConnections: 5,
      connectionTimeout: 20_000,
      greetingTimeout: 15_000,
      socketTimeout: 60_000,
      ...(config.user ? { auth: { user: config.user, pass: config.pass } } : {}),
    });
  }

  async send(m: EmailMessage): Promise<SendOutcome> {
    try {
      const info = await this.transporter.sendMail({
        from: this.config.from,
        to: m.to,
        subject: m.subject,
        html: m.html,
        text: m.text,
        ...(m.replyTo ?? this.config.replyTo ? { replyTo: m.replyTo ?? this.config.replyTo } : {}),
      });
      return { ok: true, id: info.messageId };
    } catch (err) {
      return {
        ok: false,
        permanent: isPermanentSmtpError(err),
        error: `smtp: ${err instanceof Error ? err.message : String(err)}`,
      };
    }
  }

  async sendMany(messages: EmailMessage[]): Promise<SendOutcome[]> {
    return Promise.all(messages.map((message) => this.send(message)));
  }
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
  if (active) return active;
  switch (env.EMAIL_PROVIDER) {
    case 'resend':
      return (active = new ResendProvider());
    case 'nodemailer':
      return (active = new NodemailerProvider());
    case 'console':
      return (active = new ConsoleProvider());
  }
}
/** Test seam and provider swap point. */
export function setEmailProvider(p: EmailProvider | null) {
  active = p ?? undefined;
}
