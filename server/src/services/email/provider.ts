import { createHash, randomBytes } from 'node:crypto';
import { OAuth2Client } from 'google-auth-library';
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
  /** Sends up to MAX_BATCH messages. Result order matches input order. */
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

export function isPermanentGmailApiError(status: number, reason?: string): boolean {
  if (status === 400 || status === 401) return true;
  if (status === 403) {
    return !['rateLimitExceeded', 'userRateLimitExceeded', 'dailyLimitExceeded', 'quotaExceeded'].includes(reason ?? '');
  }
  return status >= 400 && status < 500 && status !== 429;
}

interface GmailApiProviderConfig {
  clientId: string;
  clientSecret: string;
  refreshToken: string;
  senderEmail: string;
  senderName: string;
  replyTo?: string;
  ratePerSecond: number;
}

interface GmailTokenSource {
  getAccessToken(): Promise<{ token?: string | null }>;
}

interface GmailApiError {
  message?: string;
  status?: string;
  errors?: Array<{ reason?: string }>;
}

interface GmailApiResponse {
  id?: string;
  error?: GmailApiError;
}

function encodeHeader(value: string): string {
  return `=?UTF-8?B?${Buffer.from(value, 'utf8').toString('base64')}?=`;
}

function wrapBase64(value: string): string {
  return value.match(/.{1,76}/g)?.join('\r\n') ?? '';
}

function safeHeader(value: string): string {
  if (/[\r\n]/.test(value)) throw new Error('Email header contains an invalid line break');
  return value;
}

function buildGmailRaw(message: EmailMessage, config: Pick<GmailApiProviderConfig, 'senderEmail' | 'senderName' | 'replyTo'>): string {
  const boundary = `chmsu-${randomBytes(16).toString('hex')}`;
  const headers = [
    `From: ${encodeHeader(safeHeader(config.senderName))} <${safeHeader(config.senderEmail)}>`,
    `To: ${safeHeader(message.to)}`,
    `Subject: ${encodeHeader(safeHeader(message.subject))}`,
    'MIME-Version: 1.0',
    `Content-Type: multipart/alternative; boundary="${boundary}"`,
  ];
  const replyTo = message.replyTo ?? config.replyTo;
  if (replyTo) headers.splice(2, 0, `Reply-To: ${safeHeader(replyTo)}`);

  const text = wrapBase64(Buffer.from(message.text, 'utf8').toString('base64'));
  const html = wrapBase64(Buffer.from(message.html, 'utf8').toString('base64'));
  return [
    ...headers,
    '',
    `--${boundary}`,
    'Content-Type: text/plain; charset=UTF-8',
    'Content-Transfer-Encoding: base64',
    '',
    text,
    `--${boundary}`,
    'Content-Type: text/html; charset=UTF-8',
    'Content-Transfer-Encoding: base64',
    '',
    html,
    `--${boundary}--`,
    '',
  ].join('\r\n');
}

function gmailErrorMessage(error: GmailApiError | undefined, fallback: string): string {
  return (error?.message ?? fallback).replace(/[\r\n]/g, ' ').slice(0, 500);
}

export class GmailApiProvider implements EmailProvider {
  readonly name = 'gmail-api';
  private tokenSource: GmailTokenSource;
  private fetcher: typeof fetch;

  constructor(
    private config: GmailApiProviderConfig = {
      clientId: env.GMAIL_CLIENT_ID,
      clientSecret: env.GMAIL_CLIENT_SECRET,
      refreshToken: env.GMAIL_REFRESH_TOKEN,
      senderEmail: env.GMAIL_SENDER_EMAIL,
      senderName: env.GMAIL_SENDER_NAME,
      replyTo: env.EMAIL_REPLY_TO,
      ratePerSecond: env.EMAIL_RATE_PER_SECOND,
    },
    tokenSource?: GmailTokenSource,
    fetcher: typeof fetch = fetch,
  ) {
    if (!config.clientId || !config.clientSecret || !config.refreshToken) {
      throw new Error('GMAIL_CLIENT_ID, GMAIL_CLIENT_SECRET, and GMAIL_REFRESH_TOKEN are required when EMAIL_PROVIDER=gmail-api');
    }
    if (!/^[^\s@<>]+@[^\s@<>]+$/.test(config.senderEmail)) {
      throw new Error('GMAIL_SENDER_EMAIL must be the authorized Gmail sender address when EMAIL_PROVIDER=gmail-api');
    }
    if (!config.senderName || /[\r\n]/.test(config.senderName) || !Number.isFinite(config.ratePerSecond) || config.ratePerSecond <= 0) {
      throw new Error('GMAIL_SENDER_NAME and a positive EMAIL_RATE_PER_SECOND are required when EMAIL_PROVIDER=gmail-api');
    }

    if (tokenSource) {
      this.tokenSource = tokenSource;
    } else {
      const client = new OAuth2Client(config.clientId, config.clientSecret);
      client.setCredentials({ refresh_token: config.refreshToken });
      this.tokenSource = client;
    }
    this.fetcher = fetcher;
  }

  private async sendOne(message: EmailMessage): Promise<SendOutcome> {
    if ([message.to, message.subject, message.replyTo ?? this.config.replyTo ?? ''].some((value) => /[\r\n]/.test(value))) {
      return { ok: false, permanent: true, error: 'gmail-api: email header contains an invalid line break' };
    }
    try {
      const accessToken = (await this.tokenSource.getAccessToken()).token;
      if (!accessToken) throw new Error('Google OAuth did not return an access token');

      const response = await this.fetcher('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
        method: 'POST',
        headers: { authorization: `Bearer ${accessToken}`, 'content-type': 'application/json' },
        body: JSON.stringify({ raw: Buffer.from(buildGmailRaw(message, this.config), 'utf8').toString('base64url') }),
        signal: AbortSignal.timeout(30_000),
      });
      const body = await response.json() as GmailApiResponse;
      if (!response.ok) {
        const reason = body.error?.errors?.[0]?.reason ?? body.error?.status;
        return {
          ok: false,
          permanent: isPermanentGmailApiError(response.status, reason),
          error: `gmail-api (${response.status}): ${gmailErrorMessage(body.error, response.statusText)}`,
        };
      }
      if (!body.id) return { ok: false, permanent: false, error: 'gmail-api: response did not include a message id' };
      return { ok: true, id: body.id };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      const status = typeof err === 'object' && err !== null && 'response' in err
        ? (err as { response?: { status?: number } }).response?.status
        : undefined;
      return {
        ok: false,
        permanent: status === 400 || status === 401,
        error: `gmail-api: ${message.replace(/[\r\n]/g, ' ').slice(0, 500)}`,
      };
    }
  }

  send(message: EmailMessage): Promise<SendOutcome> {
    return this.sendOne(message);
  }

  async sendMany(messages: EmailMessage[]): Promise<SendOutcome[]> {
    const outcomes: SendOutcome[] = [];
    const gap = Math.ceil(1000 / this.config.ratePerSecond);
    for (let i = 0; i < messages.length; i += 1) {
      if (i > 0) await new Promise((resolve) => setTimeout(resolve, gap));
      outcomes.push(await this.sendOne(messages[i]));
    }
    return outcomes;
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
    case 'gmail-api':
      return (active = new GmailApiProvider());
    case 'console':
      return (active = new ConsoleProvider());
  }
}
/** Test seam and provider swap point. */
export function setEmailProvider(p: EmailProvider | null) {
  active = p ?? undefined;
}
