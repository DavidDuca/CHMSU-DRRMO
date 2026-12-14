 
import { afterEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { createApp } from '../app';
import { User } from '../models/User';
import { NOTIFICATION_TYPES } from '../config/constants';
import { esc, renderEmail } from '../services/email/templates';
import { buildNotification, ReportCtx } from '../services/notifications/content';
import { GmailApiProvider, NodemailerProvider, ResendProvider, isPermanentGmailApiError, isPermanentResendError, isPermanentSmtpError } from '../services/email/provider';
import { computeBackoffMs } from '../jobs/notificationWorker';
import { env } from '../config/env';
import { fakeUser, sessionCookie } from './helpers';

const app = createApp();
const ID = '507f1f77bcf86cd799439011';
afterEach(() => vi.restoreAllMocks());

const ctx: ReportCtx = {
  id: '507f1f77bcf86cd799439012', referenceNumber: 'HZ-2026-000042', title: 'Loose <b>ceiling</b> panel', description: 'Panel hanging <script>alert(1)</script> over the aisle',
  categoryName: 'Structural Damage', buildingName: 'Building One', floorName: '2nd Floor', roomName: 'Room 201', severity: 'high', safetyAdvisory: null, publishedAt: new Date('2026-11-28T02:30:00Z'), status: 'verified',
};

describe('email templates', () => {
  it('escapes HTML in every user-controlled field', () => {
    const b = buildNotification({ type: 'campus_hazard_alert', report: ctx, recipientName: '<img src=x onerror=1>' });
    const { html } = renderEmail(b.content, b.subject);
    expect(html).not.toContain('<script>');
    expect(html).not.toContain('<img src=x');
    expect(html).not.toContain('<b>ceiling</b>');
    expect(html).toContain('&lt;script&gt;');
    expect(esc(`"'<>&`)).toBe('&quot;&#39;&lt;&gt;&amp;');
  });
  it('only renders http(s) links', () => {
    const { html } = renderEmail({ heading: 'x', intro: 'y', ctaUrl: 'javascript:alert(1)', ctaLabel: 'Click' }, 's');
    expect(html).not.toContain('javascript:');
    expect(html).not.toContain('Click');
  });
  it('campus alert contains every required element', () => {
    const b = buildNotification({ type: 'campus_hazard_alert', report: ctx, recipientName: 'Ana' });
    const { html, text } = renderEmail(b.content, b.subject);
    for (const needle of ['CARLOS HILADO MEMORIAL STATE UNIVERSITY', 'HIGH SEVERITY', 'Structural Damage', 'Building One', '2nd Floor / Room 201', 'SAFETY ADVISORY', 'View hazard details', 'chmsu-logo.png', 'November 28, 2026']) {
      expect(html).toContain(needle);
    }
    expect(html).toContain('<td class="email-brand-cell" width="48" style="width:48px;padding-right:14px"><img class="email-logo" src="http://localhost:5173/assets/chmsu-logo.png" width="48" height="48" alt="CHMSU" style="display:block;border:0;width:48px;height:48px"></td>');
    expect(b.link).toBe(`http://localhost:5173/student/hazards/${ctx.id}`);
    expect(html).toContain(b.link);
    expect(text).toContain('SAFETY ADVISORY');
    expect(text).toContain(b.link);
    expect(b.subject).toMatch(/High/);
  });
  it('uses narrow-screen styles to stack report details and expand the action button', () => {
    const { html } = renderEmail({
      heading: 'Hazard report received',
      intro: 'DRRMO has received your report.',
      details: [['Reference number', 'HZ-2026-000042'], ['Building / Floor / Room', 'A long location name that should wrap on a narrow screen']],
      ctaLabel: 'Track this report',
      ctaUrl: 'https://example.com/report',
    }, 'Report received');
    expect(html).toMatch(/@media only screen and \(max-width:480px\)/);
    expect(html).toContain('.email-detail-label,.email-detail-value {display:block !important;width:100% !important;box-sizing:border-box !important}');
    expect(html).toContain('.email-cta {display:block !important;padding:13px 16px !important;text-align:center !important}');
    expect(html).toContain('class="email-detail-row"');
    expect(html).toContain('word-break:break-word');
  });
  it('formats times in the configured campus timezone (Asia/Manila is UTC+8)', () => {
    const { html } = renderEmail(buildNotification({ type: 'campus_hazard_alert', report: ctx }).content, 's');
    expect(html).toMatch(/10:30\s?(AM|am)/);
  });
  it('builds a notification for every non-account type that needs a report', () => {
    for (const type of NOTIFICATION_TYPES.filter((t) => !t.startsWith('account_'))) {
      const b = buildNotification({ type, report: ctx, reason: 'because', previousSeverity: 'low' });
      expect(b.subject).toBeTruthy(); expect(b.title).toBeTruthy(); expect(b.message).toBeTruthy(); expect(b.link).toMatch(/^http/);
    }
    for (const type of ['account_approved', 'account_rejected'] as const) expect(buildNotification({ type }).content.heading).toBeTruthy();
  });
  it('rejection and info-request emails include the documented reason', () => {
    expect(renderEmail(buildNotification({ type: 'report_rejected', report: ctx, reason: 'Duplicate report' }).content, 's').html).toContain('Duplicate report');
    expect(renderEmail(buildNotification({ type: 'info_requested', report: ctx, reason: 'Add a closer photo' }).content, 's').html).toContain('Add a closer photo');
  });
});

describe('retry backoff', () => {
  it('grows exponentially, is capped, and is jittered within +/-10%', () => {
    expect(computeBackoffMs(1, () => 0.5)).toBe(env.NOTIFICATION_RETRY_BASE_MS);
    expect(computeBackoffMs(2, () => 0.5)).toBe(env.NOTIFICATION_RETRY_BASE_MS * 2);
    expect(computeBackoffMs(3, () => 0.5)).toBe(env.NOTIFICATION_RETRY_BASE_MS * 4);
    expect(computeBackoffMs(30, () => 0.5)).toBe(6 * 60 * 60 * 1000);
    expect(computeBackoffMs(30, () => 1)).toBe(6 * 60 * 60 * 1000);
    expect(computeBackoffMs(1, () => 0)).toBe(Math.round(env.NOTIFICATION_RETRY_BASE_MS * 0.9));
    expect(computeBackoffMs(1, () => 1)).toBe(Math.round(env.NOTIFICATION_RETRY_BASE_MS * 1.1));
  });
});

describe('Resend provider error handling', () => {
  const msg = (to: string) => ({ to, subject: 's', html: '<p>h</p>', text: 't' });
  const make = (client: any) => { const p = new ResendProvider('re_test', 'CHMSU <no-reply@example.com>'); (p as any).client = client; return p; };

  it('classifies permanent vs transient errors', () => {
    for (const n of ['validation_error', 'invalid_parameter', 'invalid_from_address', 'missing_api_key']) expect(isPermanentResendError(n)).toBe(true);
    for (const n of ['rate_limit_exceeded', 'internal_server_error', 'application_error', 'concurrent_idempotent_requests', undefined]) expect(isPermanentResendError(n as any)).toBe(false);
  });
  it('maps a successful send and a thrown network error', async () => {
    const ok = make({ emails: { send: vi.fn().mockResolvedValue({ data: { id: 'abc' }, error: null }) } });
    expect(await ok.send(msg('a@b.com'))).toEqual({ ok: true, id: 'abc' });
    const down = make({ emails: { send: vi.fn().mockRejectedValue(new Error('ECONNRESET')) } });
    expect(await down.send(msg('a@b.com'))).toMatchObject({ ok: false, permanent: false });
  });
  it('treats rate limiting as transient for the whole batch', async () => {
    const p = make({ batch: { send: vi.fn().mockResolvedValue({ data: null, error: { name: 'rate_limit_exceeded', message: 'slow down' } }) }, emails: { send: vi.fn() } });
    const out = await p.sendMany([msg('a@b.com'), msg('c@d.com')]);
    expect(out.every((o) => !o.ok && !o.permanent)).toBe(true);
  });
  it('isolates a bad recipient by falling back to individual sends when a batch is rejected', async () => {
    const send = vi.fn(async (e: any) => (e.to[0] === 'bad' ? { data: null, error: { name: 'validation_error', message: 'invalid' } } : { data: { id: `id-${e.to[0]}` }, error: null }));
    const p = make({ batch: { send: vi.fn().mockResolvedValue({ data: null, error: { name: 'validation_error', message: 'invalid' } }) }, emails: { send } });
    const out = await p.sendMany([msg('good1'), msg('bad'), msg('good2')]);
    expect(out[0]).toEqual({ ok: true, id: 'id-good1' });
    expect(out[1]).toMatchObject({ ok: false, permanent: true });
    expect(out[2]).toEqual({ ok: true, id: 'id-good2' });
    expect(send).toHaveBeenCalledTimes(3);
  });
  it('sends the batch with a deterministic idempotency key and maps ids in order', async () => {
    const batchSend = vi.fn().mockResolvedValue({ data: { data: [{ id: '1' }, { id: '2' }] }, error: null });
    const p = make({ batch: { send: batchSend }, emails: { send: vi.fn() } });
    const out = await p.sendMany([msg('a@b.com'), msg('c@d.com')]);
    await p.sendMany([msg('a@b.com'), msg('c@d.com')]);
    expect(out).toEqual([{ ok: true, id: '1' }, { ok: true, id: '2' }]);
    expect(batchSend.mock.calls[0][1].idempotencyKey).toBe(batchSend.mock.calls[1][1].idempotencyKey);
  });
  it('requires an API key', () => { expect(() => new ResendProvider('')).toThrow(/RESEND_API_KEY/); });
});

describe('Nodemailer provider', () => {
  const msg = (to: string) => ({ to, subject: 's', html: '<p>h</p>', text: 't' });
  const config = { host: 'smtp.example.com', port: 587, secure: false, requireTLS: true, user: 'user', pass: 'pass', from: 'CHMSU <alerts@example.com>', replyTo: 'help@example.com' };

  it('maps successful sends and preserves the message fields', async () => {
    const sendMail = vi.fn().mockResolvedValue({ messageId: '<message-1>' });
    const provider = new NodemailerProvider(config, { sendMail });
    expect(await provider.send(msg('a@b.com'))).toEqual({ ok: true, id: '<message-1>' });
    expect(sendMail).toHaveBeenCalledWith(expect.objectContaining({
      from: config.from, to: 'a@b.com', subject: 's', html: '<p>h</p>', text: 't', replyTo: config.replyTo,
    }));
  });

  it('classifies SMTP 5xx responses as permanent and other failures as retryable', async () => {
    expect(isPermanentSmtpError(Object.assign(new Error('mailbox unavailable'), { responseCode: 550 }))).toBe(true);
    expect(isPermanentSmtpError(Object.assign(new Error('try again'), { responseCode: 451 }))).toBe(false);
    expect(isPermanentSmtpError(new Error('ECONNRESET'))).toBe(false);
    const sendMail = vi.fn().mockRejectedValue(Object.assign(new Error('try again'), { responseCode: 451 }));
    const provider = new NodemailerProvider(config, { sendMail });
    expect(await provider.send(msg('a@b.com'))).toMatchObject({ ok: false, permanent: false });
  });

  it('sends each batch message and keeps results in input order', async () => {
    const sendMail = vi.fn(async (m: { to: string }) => ({ messageId: `id-${m.to}` }));
    const provider = new NodemailerProvider(config, { sendMail });
    expect(await provider.sendMany([msg('a@b.com'), msg('c@d.com')])).toEqual([
      { ok: true, id: 'id-a@b.com' }, { ok: true, id: 'id-c@d.com' },
    ]);
  });

  it('requires a host and paired SMTP credentials', () => {
    expect(() => new NodemailerProvider({ ...config, host: '' })).toThrow(/SMTP_HOST/);
    expect(() => new NodemailerProvider({ ...config, pass: '' })).toThrow(/SMTP_USER and SMTP_PASS/);
  });
});

describe('Gmail API provider', () => {
  const msg = (to: string) => ({ to, subject: 'Report received ✓', html: '<p>h</p>', text: 't' });
  const config = {
    clientId: 'client-id',
    clientSecret: 'client-secret',
    refreshToken: 'refresh-token',
    senderEmail: 'sender@gmail.com',
    senderName: 'CHMSU DRRMO',
    replyTo: 'help@example.com',
    ratePerSecond: 1000,
  };
  const tokenSource = { getAccessToken: vi.fn().mockResolvedValue({ token: 'access-token' }) };

  it('sends an RFC 2822 MIME message through Gmail API and maps the message id', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response(JSON.stringify({ id: 'gmail-message-1' }), { status: 200 }));
    const provider = new GmailApiProvider(config, tokenSource, fetcher);

    expect(await provider.send(msg('a@b.com'))).toEqual({ ok: true, id: 'gmail-message-1' });
    expect(fetcher).toHaveBeenCalledWith(
      'https://gmail.googleapis.com/gmail/v1/users/me/messages/send',
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({ authorization: 'Bearer access-token' }),
      }),
    );
    const request = fetcher.mock.calls[0][1];
    const raw = JSON.parse(String(request?.body)).raw;
    const mime = Buffer.from(raw, 'base64url').toString('utf8');
    expect(mime).toContain(`From: =?UTF-8?B?${Buffer.from('CHMSU DRRMO').toString('base64')}?= <sender@gmail.com>`);
    expect(mime).toContain('To: a@b.com');
    expect(mime).toContain('Reply-To: help@example.com');
    expect(mime).toContain('Subject: =?UTF-8?B?');
    expect(mime).toContain('Content-Type: text/html; charset=UTF-8');
  });

  it('preserves input order for individual sends and classifies quota failures as retryable', async () => {
    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(new Response(JSON.stringify({ id: 'first' }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({
        error: { message: 'Too many requests', errors: [{ reason: 'userRateLimitExceeded' }] },
      }), { status: 403 }));
    const provider = new GmailApiProvider(config, tokenSource, fetcher);
    expect(await provider.sendMany([msg('a@b.com'), msg('c@d.com')])).toEqual([
      { ok: true, id: 'first' },
      { ok: false, permanent: false, error: 'gmail-api (403): Too many requests' },
    ]);
  });

  it('classifies invalid requests as permanent and rejects header injection without sending', async () => {
    expect(isPermanentGmailApiError(400)).toBe(true);
    expect(isPermanentGmailApiError(403, 'rateLimitExceeded')).toBe(false);
    expect(isPermanentGmailApiError(429)).toBe(false);
    const fetcher = vi.fn<typeof fetch>();
    const provider = new GmailApiProvider(config, tokenSource, fetcher);
    expect(await provider.send(msg('a@b.com\r\nBcc: victim@example.com'))).toMatchObject({ ok: false, permanent: true });
    expect(fetcher).not.toHaveBeenCalled();
  });

  it('requires sender OAuth credentials and an email sender address', () => {
    expect(() => new GmailApiProvider({ ...config, refreshToken: '' }, tokenSource)).toThrow(/GMAIL_CLIENT_ID/);
    expect(() => new GmailApiProvider({ ...config, senderEmail: 'invalid' }, tokenSource)).toThrow(/GMAIL_SENDER_EMAIL/);
  });
});

describe('permissions on notification and analytics endpoints', () => {
  const asUser = (o: Record<string, unknown> = {}) => vi.spyOn(User, 'findById').mockResolvedValue(fakeUser(o) as never);
  it('require authentication', async () => {
    expect((await request(app).get('/api/v1/notifications')).status).toBe(401);
    expect((await request(app).get('/api/v1/analytics/overview')).status).toBe(401);
  });
  it('students cannot view analytics or delivery tracking, or retry deliveries', async () => {
    asUser();
    const c = { Cookie: sessionCookie(ID) };
    for (const url of ['/api/v1/analytics/overview', '/api/v1/analytics/summary', '/api/v1/analytics/monthly', '/api/v1/drrmo/notifications', '/api/v1/drrmo/notifications/summary']) {
      expect((await request(app).get(url).set(c)).status).toBe(403);
    }
    expect((await request(app).post('/api/v1/drrmo/notifications/retry-failed').set(c).set('X-Requested-With', 'XMLHttpRequest').send({})).status).toBe(403);
  });
});
