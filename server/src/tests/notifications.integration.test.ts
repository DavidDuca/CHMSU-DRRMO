 
/**
 * DB-backed notification, worker, and analytics tests (real MongoDB, fake email provider, fake image storage).
 *   RUN_DB_TESTS=true MONGODB_URI=mongodb://127.0.0.1:27017/chmsu_test npm test --workspace server
 * WARNING: wipes the target database.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import { createApp } from '../app';
import { connectDb, disconnectDb } from '../config/db';
import { AuditLog, Building, Counter, Floor, HazardCategory, HazardReport, Notification, ResponseAction, ResponsibleUnit, Room, SeverityHistory, Setting, StatusHistory, User } from '../models';
import { setStorage } from '../services/storage';
import { EmailMessage, EmailProvider, SendOutcome, setEmailProvider } from '../services/email/provider';
import { drainDomainEvents } from '../services/events';
import { registerNotificationSubscribers } from '../services/notifications/subscribers';
import { enqueueNotifications } from '../services/notifications/service';
import { buildNotification } from '../services/notifications/content';
import { LOCK_TIMEOUT_MS, requeueFailed, runWorkerOnce } from '../jobs/notificationWorker';
import { env } from '../config/env';
import { CSRF, PNG_BYTES, sessionCookie } from './helpers';

const run = process.env.RUN_DB_TESTS === 'true';
const app = createApp();
const as = (u: { _id: unknown }) => ({ Cookie: sessionCookie(String(u._id)) });

setStorage({
  upload: async (_b, { folder }) => ({ url: `https://img.test/${folder}/${Math.random()}.png`, publicId: `${folder}/${Math.random()}`, width: 1, height: 1, format: 'png', bytes: 68 }),
  destroy: async () => undefined,
});

class FakeProvider implements EmailProvider {
  name = 'fake';
  chunks: EmailMessage[][] = [];
  /** recipient email -> how many more times to fail (Infinity = always) and whether the failure is permanent */
  failures = new Map<string, { times: number; permanent: boolean }>();
  get all() { return this.chunks.flat(); }
  async send(m: EmailMessage) { return (await this.sendMany([m]))[0]; }
  async sendMany(ms: EmailMessage[]): Promise<SendOutcome[]> {
    this.chunks.push(ms);
    return ms.map((m, i) => {
      const f = this.failures.get(m.to);
      if (f && f.times > 0) { f.times -= 1; return { ok: false as const, permanent: f.permanent, error: f.permanent ? 'validation_error: bad address' : 'rate_limit_exceeded: slow down' }; }
      return { ok: true as const, id: `msg-${this.chunks.length}-${i}` };
    });
  }
}
let provider: FakeProvider;

async function mkUser(n: string, role: 'student' | 'drrmo' | 'admin' = 'student', over: Record<string, unknown> = {}) {
  return User.create({ googleId: `g-${n}`, fullName: n, email: `${n}@example.com`, role, verificationStatus: 'verified', studentId: role === 'student' ? `ID-${n.toUpperCase()}` : undefined, ...over });
}
async function fixtures() {
  const [studentA, studentB, drrmo, admin] = await Promise.all([mkUser('alice'), mkUser('bob'), mkUser('drrmo', 'drrmo'), mkUser('admin', 'admin')]);
  const building = await Building.create({ name: 'Building One', code: 'B1' });
  const floor = await Floor.create({ buildingId: building._id, name: '2nd Floor', level: 1 });
  const room = await Room.create({ buildingId: building._id, floorId: floor._id, name: 'Room 201' });
  const building2 = await Building.create({ name: 'Building Two', code: 'B2' });
  const category = await HazardCategory.create({ name: 'Electrical' });
  const category2 = await HazardCategory.create({ name: 'Fire Hazard' });
  const unit = await ResponsibleUnit.create({ name: 'Maintenance' });
  return { studentA, studentB, drrmo, admin, building, floor, room, building2, category, category2, unit };
}
type Fx = Awaited<ReturnType<typeof fixtures>>;
let fx: Fx;

const post = (u: any, url: string, body: object = {}) => request(app).post(url).set(CSRF).set(as(u)).send(body);
const patch = (u: any, url: string, body: object = {}) => request(app).patch(url).set(CSRF).set(as(u)).send(body);
const get = (u: any, url: string) => request(app).get(url).set(as(u));
const submit = (user: any) => request(app).post('/api/v1/reports').set(CSRF).set(as(user))
  .field('title', 'Exposed wiring near door').field('categoryId', String(fx.category._id)).field('description', 'Wires are exposed beside the door frame.')
  .field('buildingId', String(fx.building._id)).field('floorId', String(fx.floor._id)).field('roomId', String(fx.room._id))
  .attach('photos', PNG_BYTES, { filename: 'a.png', contentType: 'image/png' });
const settle = () => drainDomainEvents();
const typesFor = async (userId: unknown) => (await Notification.find({ recipientId: userId }).sort({ createdAt: 1 })).map((n) => n.type);

async function publishedHazard(severity: 'low' | 'high' = 'high') {
  const id = (await submit(fx.studentA)).body.data.id;
  const base = `/api/v1/drrmo/reports/${id}`;
  await post(fx.drrmo, `${base}/review`); await post(fx.drrmo, `${base}/verify`);
  await patch(fx.drrmo, `${base}/severity`, { severity });
  await post(fx.drrmo, `${base}/publish`, { safetyAdvisory: 'Keep clear of the door area.' });
  await settle();
  return { id, base };
}

describe.skipIf(!run)('notifications, worker and analytics (database)', () => {
  beforeAll(async () => { await connectDb(); registerNotificationSubscribers(); });
  afterAll(async () => { setEmailProvider(null); await mongoose.connection.dropDatabase(); await disconnectDb(); });
  beforeEach(async () => {
    provider = new FakeProvider(); setEmailProvider(provider);
    const models = [User, Building, Floor, Room, HazardCategory, ResponsibleUnit, HazardReport, Counter, StatusHistory, SeverityHistory, ResponseAction, AuditLog, Notification, Setting] as unknown as { deleteMany: (f: object) => Promise<unknown> }[];
    await Promise.all(models.map((m) => m.deleteMany({})));
    await Notification.init();
    fx = await fixtures();
  });

  describe('queueing rules', () => {
    it('queues a confirmation for the reporter and an alert for DRRMO (not for admins while DRRMO staff exist)', async () => {
      await submit(fx.studentA); await settle();
      expect(await typesFor(fx.studentA._id)).toEqual(['report_submitted']);
      expect(await typesFor(fx.drrmo._id)).toEqual(['drrmo_new_report']);
      expect(await typesFor(fx.admin._id)).toEqual([]);
      const n = await Notification.findOne({ recipientId: fx.studentA._id });
      expect(n!.message).toMatch(/HZ-\d{4}-\d{6}/);
      expect(n!.link).toMatch(/\/student\/reports\//);
    });
    it('falls back to administrators when there is no DRRMO account', async () => {
      await User.deleteOne({ _id: fx.drrmo._id });
      await submit(fx.studentA); await settle();
      expect(await typesFor(fx.admin._id)).toEqual(['drrmo_new_report']);
    });
    it('prevents duplicates: the same dedupe key is stored once, even concurrently', async () => {
      const built = buildNotification({ type: 'account_approved', recipientName: 'Alice' });
      const item = { recipient: { id: String(fx.studentA._id), email: 'alice@example.com' }, type: 'account_approved' as const, dedupeKey: 'dup-test', built };
      const results = await Promise.all([enqueueNotifications([item]), enqueueNotifications([item]), enqueueNotifications([item, item])]);
      expect(results.reduce((a, r) => a + r.created, 0)).toBe(1);
      expect(await Notification.countDocuments({ dedupeKey: 'dup-test' })).toBe(1);
    });
    it('notifies the reporter at every individual step and DRRMO when information is provided', async () => {
      const id = (await submit(fx.studentA)).body.data.id; const base = `/api/v1/drrmo/reports/${id}`;
      await post(fx.drrmo, `${base}/review`);
      await post(fx.drrmo, `${base}/request-info`, { reason: 'Please add a closer photo' });
      await request(app).post(`/api/v1/reports/mine/${id}/info`).set(CSRF).set(as(fx.studentA)).field('message', 'Done, added details');
      await post(fx.drrmo, `${base}/verify`);
      await patch(fx.drrmo, `${base}/severity`, { severity: 'high' });
      await patch(fx.drrmo, `${base}/severity`, { severity: 'critical', reason: 'Sparks seen' });
      await patch(fx.drrmo, `${base}/status`, { status: 'in_progress', remarks: 'Crew dispatched' });
      await post(fx.drrmo, `${base}/resolve`, { remarks: 'Rewired' });
      await post(fx.drrmo, `${base}/close`);
      await settle();
      expect(await typesFor(fx.studentA._id)).toEqual(expect.arrayContaining(['report_submitted', 'report_under_review', 'info_requested', 'report_verified', 'severity_assigned', 'severity_reclassified', 'status_in_progress', 'status_resolved', 'report_closed']));
      expect(await typesFor(fx.drrmo._id)).toEqual(expect.arrayContaining(['drrmo_new_report', 'drrmo_info_provided']));
      expect((await Notification.findOne({ type: 'info_requested' }))!.message).toContain('closer photo');
    });
    it('notifies the reporter of a rejection with the documented reason', async () => {
      const id = (await submit(fx.studentA)).body.data.id;
      await post(fx.drrmo, `/api/v1/drrmo/reports/${id}/reject`, { reason: 'Duplicate of HZ-2026-000001' }); await settle();
      const n = await Notification.findOne({ type: 'report_rejected' });
      expect(n!.message).toContain('Duplicate of HZ-2026-000001');
      expect(String((n!.payload as any).content.body)).toContain('Duplicate');
    });
    it('does not send campus alerts for unverified or unpublished reports', async () => {
      const id = (await submit(fx.studentA)).body.data.id; const base = `/api/v1/drrmo/reports/${id}`;
      await post(fx.drrmo, `${base}/review`); await post(fx.drrmo, `${base}/verify`); await patch(fx.drrmo, `${base}/severity`, { severity: 'high' }); await settle();
      expect(await Notification.countDocuments({ type: { $regex: /^campus_/ } })).toBe(0);
    });
    it('account approval and rejection emails are queued', async () => {
      const pending = await mkUser('carol', 'student', { verificationStatus: 'pending' });
      await patch(fx.admin, `/api/v1/admin/users/${pending._id}/verification`, { action: 'approve' });
      expect(await typesFor(pending._id)).toEqual(['account_approved']);
      const pending2 = await mkUser('dave', 'student', { verificationStatus: 'pending' });
      await patch(fx.drrmo, `/api/v1/admin/users/${pending2._id}/verification`, { action: 'reject', note: 'ID photo mismatch' });
      expect((await Notification.findOne({ recipientId: pending2._id }))!.message).toContain('ID photo mismatch');
    });
  });

  describe('campus-wide alerts', () => {
    it('go to every active, approved student exactly once, and to nobody else', async () => {
      await mkUser('eve'); await mkUser('frank');
      await mkUser('pending', 'student', { verificationStatus: 'pending' });
      await mkUser('suspended', 'student', { accountStatus: 'suspended' });
      const { id, base } = await publishedHazard();
      const alerts = await Notification.find({ type: 'campus_hazard_alert' });
      expect(alerts.map((a) => a.recipientEmail).sort()).toEqual(['alice@example.com', 'bob@example.com', 'eve@example.com', 'frank@example.com']);
      expect(new Set(alerts.map((a) => a.campaignId)).size).toBe(1);
      const content = (alerts[0].payload as any).content;
      expect(content.severity).toBe('high'); expect(content.advisory).toBe('Keep clear of the door area.');
      expect(content.details.flat().join(' ')).toMatch(/Building One/);
      expect(alerts[0].link).toBe(`http://localhost:5173/student/hazards/${id}`);
      // withdraw + publish again must not re-send
      await post(fx.drrmo, `${base}/withdraw`, { reason: 'Re-checking details' }); await post(fx.drrmo, `${base}/publish`); await settle();
      expect(await Notification.countDocuments({ type: 'campus_hazard_alert' })).toBe(4);
    });
    it('escalation alerts only fire for published hazards and only when severity increases', async () => {
      const { base } = await publishedHazard('low');
      await patch(fx.drrmo, `${base}/severity`, { severity: 'critical', reason: 'Spreading' }); await settle();
      expect(await Notification.countDocuments({ type: 'campus_severity_escalation' })).toBe(2); // alice + bob
      await patch(fx.drrmo, `${base}/severity`, { severity: 'moderate', reason: 'Contained' }); await settle();
      expect(await Notification.countDocuments({ type: 'campus_severity_escalation' })).toBe(2); // no de-escalation email
    });
    it('can also announce de-escalations when the admin turns escalation-only off', async () => {
      await Setting.create({ key: 'alerts.escalationOnly', value: false });
      const { base } = await publishedHazard('high');
      await patch(fx.drrmo, `${base}/severity`, { severity: 'low', reason: 'Fixed temporarily' }); await settle();
      expect(await Notification.countDocuments({ type: 'campus_severity_escalation' })).toBe(2);
    });
    it('unpublished severity changes never reach the campus', async () => {
      const id = (await submit(fx.studentA)).body.data.id; const base = `/api/v1/drrmo/reports/${id}`;
      await post(fx.drrmo, `${base}/review`); await post(fx.drrmo, `${base}/verify`);
      await patch(fx.drrmo, `${base}/severity`, { severity: 'low' }); await patch(fx.drrmo, `${base}/severity`, { severity: 'critical', reason: 'worse' }); await settle();
      expect(await Notification.countDocuments({ type: 'campus_severity_escalation' })).toBe(0);
    });
    it('resolving a published hazard notifies the campus once', async () => {
      const { base } = await publishedHazard();
      await post(fx.drrmo, `${base}/resolve`, { remarks: 'Fixed' }); await settle();
      expect(await Notification.countDocuments({ type: 'campus_hazard_resolved' })).toBe(2);
    });
  });

  describe('worker', () => {
    it('sends queued emails in batches of at most 100 and records delivery', async () => {
      const users = await User.insertMany(Array.from({ length: 250 }, (_, i) => ({ googleId: `bulk-${i}`, fullName: `Bulk ${i}`, email: `bulk${i}@example.com`, role: 'student', verificationStatus: 'verified' })));
      await enqueueNotifications(users.map((u) => ({ recipient: { id: String(u._id), email: u.email, name: u.fullName }, type: 'account_approved' as const, dedupeKey: `bulk:${u._id}`, campaignId: 'bulk', built: buildNotification({ type: 'account_approved', recipientName: u.fullName }) })));
      let sent = 0; for (let i = 0; i < 5; i++) sent += (await runWorkerOnce(100)).sent;
      expect(sent).toBe(250);
      expect(provider.chunks.every((c) => c.length <= 100)).toBe(true);
      expect(provider.all).toHaveLength(250);
      expect(await Notification.countDocuments({ status: 'sent', providerMessageId: { $exists: true }, sentAt: { $exists: true } })).toBe(250);
      const msg = provider.all[0];
      expect(msg.html).toContain('CHMSU'); expect(msg.text).toBeTruthy(); expect(msg.subject).toBe('Your account is approved');
    });
    it('retries transient failures with backoff and succeeds later', async () => {
      await patch(fx.admin, `/api/v1/admin/users/${(await mkUser('gina', 'student', { verificationStatus: 'pending' }))._id}/verification`, { action: 'approve' });
      provider.failures.set('gina@example.com', { times: 1, permanent: false });
      const first = await runWorkerOnce();
      expect(first).toMatchObject({ claimed: 1, retried: 1, sent: 0 });
      const n = (await Notification.findOne({ recipientEmail: 'gina@example.com' }))!;
      expect(n.status).toBe('pending'); expect(n.attempts).toBe(1); expect(n.lastError).toMatch(/rate_limit/); expect(n.nextAttemptAt.getTime()).toBeGreaterThan(Date.now() + env.NOTIFICATION_RETRY_BASE_MS * 0.9 - 1000);
      expect((await runWorkerOnce()).claimed).toBe(0); // not due yet
      await Notification.updateOne({ _id: n._id }, { nextAttemptAt: new Date() });
      expect((await runWorkerOnce()).sent).toBe(1);
      expect((await Notification.findById(n._id))!.status).toBe('sent');
    });
    it('marks a notification failed after the maximum number of attempts, and failed ones can be re-queued', async () => {
      await patch(fx.admin, `/api/v1/admin/users/${(await mkUser('hank', 'student', { verificationStatus: 'pending' }))._id}/verification`, { action: 'approve' });
      provider.failures.set('hank@example.com', { times: Infinity, permanent: false });
      for (let i = 0; i < 3; i++) { await Notification.updateMany({ status: 'pending' }, { nextAttemptAt: new Date() }); await runWorkerOnce(); }
      const n = (await Notification.findOne({ recipientEmail: 'hank@example.com' }))!;
      expect(n.status).toBe('failed'); expect(n.attempts).toBe(3);
      provider.failures.clear();
      // via the API: students are refused, DRRMO may retry
      expect((await post(fx.studentA, `/api/v1/drrmo/notifications/${n._id}/retry`)).status).toBe(403);
      const retry = await post(fx.drrmo, `/api/v1/drrmo/notifications/${n._id}/retry`);
      expect(retry.body.data.requeued).toBe(1);
      expect((await Notification.findById(n._id))).toMatchObject({ status: 'pending', attempts: 0 });
      expect((await runWorkerOnce()).sent).toBe(1);
    });
    it('does not retry permanent failures (bad address) and reports them', async () => {
      await patch(fx.admin, `/api/v1/admin/users/${(await mkUser('ivy', 'student', { verificationStatus: 'pending' }))._id}/verification`, { action: 'approve' });
      provider.failures.set('ivy@example.com', { times: 5, permanent: true });
      expect(await runWorkerOnce()).toMatchObject({ failed: 1, retried: 0 });
      const n = (await Notification.findOne({ recipientEmail: 'ivy@example.com' }))!;
      expect(n).toMatchObject({ status: 'failed', attempts: 1 });
      expect(n.lastError).toMatch(/validation_error/);
    });
    it('isolates failures: one bad recipient does not block the others in the same batch', async () => {
      for (const name of ['jo', 'kim', 'lee']) await patch(fx.admin, `/api/v1/admin/users/${(await mkUser(name, 'student', { verificationStatus: 'pending' }))._id}/verification`, { action: 'approve' });
      provider.failures.set('kim@example.com', { times: 1, permanent: true });
      expect(await runWorkerOnce()).toMatchObject({ claimed: 3, sent: 2, failed: 1 });
    });
    it('cancels emails for accounts suspended after queuing', async () => {
      await publishedHazard();
      await User.updateOne({ _id: fx.studentB._id }, { accountStatus: 'suspended' });
      await runWorkerOnce(500);
      expect(provider.all.some((m) => m.to === 'bob@example.com')).toBe(false);
      expect(await Notification.countDocuments({ recipientId: fx.studentB._id, status: 'cancelled' })).toBeGreaterThan(0);
    });
    it('two workers running at once never send the same notification twice', async () => {
      const users = await User.insertMany(Array.from({ length: 60 }, (_, i) => ({ googleId: `cw-${i}`, fullName: `C ${i}`, email: `cw${i}@example.com`, role: 'student', verificationStatus: 'verified' })));
      await enqueueNotifications(users.map((u) => ({ recipient: { id: String(u._id), email: u.email }, type: 'account_approved' as const, dedupeKey: `cw:${u._id}`, built: buildNotification({ type: 'account_approved' }) })));
      await Promise.all([runWorkerOnce(30), runWorkerOnce(30), runWorkerOnce(30)]);
      await runWorkerOnce(30);
      const to = provider.all.map((m) => m.to);
      expect(to).toHaveLength(60); expect(new Set(to).size).toBe(60);
    });
    it('recovers jobs abandoned by a crashed worker, but leaves fresh locks alone', async () => {
      const mk = async (key: string, lockedAgoMs: number) => {
        await enqueueNotifications([{ recipient: { id: String(fx.studentA._id), email: 'alice@example.com' }, type: 'account_approved', dedupeKey: key, built: buildNotification({ type: 'account_approved' }) }]);
        await Notification.updateOne({ dedupeKey: key }, { status: 'processing', lockedAt: new Date(Date.now() - lockedAgoMs), attempts: 1 });
      };
      await mk('stale', LOCK_TIMEOUT_MS + 60_000); await mk('fresh', 30_000);
      expect((await runWorkerOnce()).sent).toBe(1);
      expect((await Notification.findOne({ dedupeKey: 'stale' }))).toMatchObject({ status: 'sent', attempts: 2 });
      expect((await Notification.findOne({ dedupeKey: 'fresh' }))!.status).toBe('processing');
    });
    it('requeueFailed can target a single campaign', async () => {
      await Notification.create([
        { recipientId: fx.studentA._id, recipientEmail: 'a@x.com', type: 'account_approved', subject: 's', title: 't', message: 'm', dedupeKey: 'k1', status: 'failed', attempts: 3, campaignId: 'c1' },
        { recipientId: fx.studentA._id, recipientEmail: 'b@x.com', type: 'account_approved', subject: 's', title: 't', message: 'm', dedupeKey: 'k2', status: 'failed', attempts: 3, campaignId: 'c2' },
      ]);
      expect(await requeueFailed({ campaignId: 'c1' })).toBe(1);
      expect(await Notification.countDocuments({ status: 'failed' })).toBe(1);
    });
  });

  describe('in-app inbox and delivery dashboard', () => {
    it('shows only the user\'s own notifications, tracks unread, and supports mark-read', async () => {
      await publishedHazard();
      const mine = await get(fx.studentB, '/api/v1/notifications');
      expect(mine.body.data.every((n: any) => n.title)).toBe(true);
      expect(mine.body.meta.unreadCount).toBe(mine.body.meta.total);
      const first = mine.body.data[0];
      expect((await patch(fx.studentA, `/api/v1/notifications/${first.id}/read`)).status).toBe(404); // someone else's
      expect((await patch(fx.studentB, `/api/v1/notifications/${first.id}/read`)).body.data.read).toBe(true);
      expect((await get(fx.studentB, '/api/v1/notifications')).body.meta.unreadCount).toBe(mine.body.meta.total - 1);
      expect((await post(fx.studentB, '/api/v1/notifications/read-all')).body.data.updated).toBe(mine.body.meta.total - 1);
      expect((await get(fx.studentB, '/api/v1/notifications?unread=true')).body.data).toHaveLength(0);
    });
    it('gives DRRMO a delivery log, filters, and campaign summary with failures visible', async () => {
      await publishedHazard();
      provider.failures.set('bob@example.com', { times: 99, permanent: true });
      await runWorkerOnce(100);
      expect((await get(fx.studentA, '/api/v1/drrmo/notifications')).status).toBe(403);
      const failed = await get(fx.drrmo, '/api/v1/drrmo/notifications?status=failed');
      expect(failed.body.data.map((n: any) => n.recipientEmail)).toEqual(['bob@example.com']);
      expect(failed.body.data[0].lastError).toMatch(/validation_error/);
      const summary = (await get(fx.drrmo, '/api/v1/drrmo/notifications/summary')).body.data;
      expect(summary.counts.failed).toBe(1); expect(summary.counts.sent).toBeGreaterThan(0);
      const campus = summary.campaigns.find((c: any) => c.type === 'campus_hazard_alert');
      expect(campus).toMatchObject({ total: 2, sent: 1, failed: 1 });
      provider.failures.clear();
      expect((await post(fx.drrmo, '/api/v1/drrmo/notifications/retry-failed', { campaignId: campus.campaignId })).body.data.requeued).toBe(1);
      await runWorkerOnce();
      expect((await get(fx.drrmo, '/api/v1/drrmo/notifications?status=failed')).body.data).toHaveLength(0);
    });
  });

  describe('analytics', () => {
    const mk = (n: number, over: Record<string, unknown>) => HazardReport.create({
      referenceNumber: `HZ-2026-8${String(n).padStart(5, '0')}`, reporterId: fx.studentA._id, title: `Report ${n}`, categoryId: fx.category._id, description: `Description ${n}`,
      buildingId: fx.building._id, floorId: fx.floor._id, roomId: fx.room._id, status: 'submitted', serverTimestamp: new Date(), ...over });
    const H = 3_600_000;

    it('computes real statistics, distributions, monthly counts and resolution times', async () => {
      const now = Date.now();
      await mk(1, { status: 'submitted' });
      await mk(2, { status: 'under_review' });
      await mk(3, { status: 'verified', severity: 'critical', severityRank: 4, publicationStatus: 'published' });
      await mk(4, { status: 'in_progress', severity: 'high', severityRank: 3, publicationStatus: 'published', categoryId: fx.category2._id, buildingId: fx.building2._id });
      for (const [i, hours] of [2, 30, 100].entries()) {
        await mk(10 + i, { status: i === 2 ? 'closed' : 'resolved', severity: 'low', severityRank: 1, serverTimestamp: new Date(now - 10 * 24 * H), resolvedAt: new Date(now - 10 * 24 * H + hours * H) });
      }
      await mk(20, { status: 'verified', severity: 'moderate', severityRank: 2, serverTimestamp: new Date(now - 70 * 24 * H) });

      const o = (await get(fx.drrmo, '/api/v1/analytics/overview')).body.data;
      expect(o.summary).toMatchObject({ total: 8, submitted: 1, underReview: 1, verified: 2, inProgress: 1, resolved: 2, closed: 1, critical: 1, high: 1, activePublishedHazards: 2 });
      expect(o.byStatus.find((s: any) => s.status === 'resolved').count).toBe(2);
      expect(o.bySeverity.find((s: any) => s.severity === 'unrated').count).toBe(2);
      expect(o.byCategory[0]).toMatchObject({ name: 'Electrical', count: 7 }); expect(o.byCategory[1]).toMatchObject({ name: 'Fire Hazard', count: 1 });
      expect(o.byBuilding[0]).toMatchObject({ code: 'B1', name: 'Building One', count: 7 }); expect(o.byBuilding[1]).toMatchObject({ code: 'B2', name: 'Building Two', count: 1 });
      expect(o.monthly).toHaveLength(12);
      expect(o.monthly.reduce((a: number, m: any) => a + m.count, 0)).toBe(8);
      expect(o.monthly.filter((m: any) => m.count === 0).length).toBeGreaterThan(6); // zero-filled
      expect(o.resolution).toMatchObject({ resolvedCount: 3, averageHours: 44, medianHours: 30, fastestHours: 2, slowestHours: 100 });
      expect(o.resolution.buckets.map((b: any) => b.count)).toEqual([1, 1, 1, 0]);
    });
    it('supports date-range filtering and the individual endpoints', async () => {
      const now = Date.now();
      await mk(1, { serverTimestamp: new Date(now - 40 * 24 * H) }); await mk(2, { serverTimestamp: new Date(now) });
      const from = new Date(now - 5 * 24 * H).toISOString();
      expect((await get(fx.admin, `/api/v1/analytics/summary?from=${from}`)).body.data.total).toBe(1);
      expect((await get(fx.admin, '/api/v1/analytics/summary')).body.data.total).toBe(2);
      for (const p of ['severity', 'categories', 'buildings', 'status', 'resolution']) expect((await get(fx.admin, `/api/v1/analytics/${p}`)).status).toBe(200);
      expect((await get(fx.admin, '/api/v1/analytics/monthly?months=3')).body.data).toHaveLength(3);
      expect((await get(fx.admin, '/api/v1/analytics/monthly?months=99')).status).toBe(400);
      expect((await get(fx.studentA, '/api/v1/analytics/summary')).status).toBe(403);
    });
    it('returns zeros (not errors) when there is no data', async () => {
      const o = (await get(fx.drrmo, '/api/v1/analytics/overview')).body.data;
      expect(o.summary.total).toBe(0); expect(o.resolution).toMatchObject({ resolvedCount: 0, averageHours: null });
    });
  });
});
