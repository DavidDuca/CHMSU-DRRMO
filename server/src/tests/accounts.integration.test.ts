/** DB-backed tests for the admin account lifecycle: approve/decline rules, delete, and registering again. */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import { createApp } from '../app';
import { connectDb, disconnectDb } from '../config/db';
import { AuditLog, Notification, User } from '../models';
import { setGoogleVerifier } from '../services/auth/googleVerifier';
import { anonymizeUser } from '../services/privacy';
import { CSRF, sessionCookie } from './helpers';

const app = createApp();
const as = (u: any) => ({ Cookie: sessionCookie(String(u._id)) });
const patch = (u: any, url: string, body: object = {}) => request(app).patch(url).set(CSRF).set(as(u)).send(body);
const del = (u: any, url: string) => request(app).delete(url).set(CSRF).set(as(u));
const get = (u: any, url: string) => request(app).get(url).set(as(u));

describe.skipIf(process.env.RUN_DB_TESTS !== 'true')('account lifecycle (database)', () => {
  let admin: any, drrmo: any, student: any;
  const mkStudent = (n: string, over: Record<string, unknown> = {}) =>
    User.create({ googleId: `g-${n}`, fullName: `Student ${n}`, email: `${n}@example.com`, role: 'student', studentId: `ID-${n.toUpperCase()}`, verificationStatus: 'pending', ...over });

  beforeAll(async () => { await connectDb(); });
  afterAll(async () => { setGoogleVerifier(null); await mongoose.connection.dropDatabase(); await disconnectDb(); });
  beforeEach(async () => {
    await Promise.all([User, AuditLog, Notification].map((m: any) => m.deleteMany({})));
    await User.init();
    admin = await User.create({ googleId: 'g-a', fullName: 'Ada', email: 'ada@example.com', role: 'admin', verificationStatus: 'verified' });
    drrmo = await User.create({ googleId: 'g-d', fullName: 'Dora', email: 'dora@example.com', role: 'drrmo', verificationStatus: 'verified' });
    student = await mkStudent('alice');
  });

  describe('approve and decline only apply to pending students', () => {
    it('lets a pending student be approved once, and refuses a second decision', async () => {
      expect((await patch(drrmo, `/api/v1/admin/users/${student._id}/verification`, { action: 'approve' })).status).toBe(200);
      const again = await patch(drrmo, `/api/v1/admin/users/${student._id}/verification`, { action: 'approve' });
      expect(again.status).toBe(422);
      expect(again.body.error.message).toMatch(/already approved/i);
      expect((await patch(drrmo, `/api/v1/admin/users/${student._id}/verification`, { action: 'reject', note: 'changed my mind' })).status).toBe(422);
    });

    it('refuses to approve (or decline again) a student who was already declined', async () => {
      expect((await patch(drrmo, `/api/v1/admin/users/${student._id}/verification`, { action: 'reject', note: 'ID does not match' })).status).toBe(200);
      const approve = await patch(drrmo, `/api/v1/admin/users/${student._id}/verification`, { action: 'approve' });
      expect(approve.status).toBe(422);
      expect(approve.body.error.message).toMatch(/already declined/i);
      expect((await patch(drrmo, `/api/v1/admin/users/${student._id}/verification`, { action: 'reject', note: 'again' })).status).toBe(422);
      expect((await User.findById(student._id))!.verificationStatus).toBe('rejected');
    });

    it('a declined student becomes pending again by submitting their Student ID, and can then be decided', async () => {
      await patch(drrmo, `/api/v1/admin/users/${student._id}/verification`, { action: 'reject', note: 'typo in ID' });
      const resubmit = await request(app).post('/api/v1/auth/student-id').set(CSRF).set(as(student)).send({ studentId: 'ID-ALICE2' });
      expect(resubmit.status).toBe(200);
      expect(resubmit.body.data.user.verificationStatus).toBe('pending');
      expect((await patch(drrmo, `/api/v1/admin/users/${student._id}/verification`, { action: 'approve' })).status).toBe(200);
    });
  });

  describe('deleting an account', () => {
    beforeEach(async () => { await User.updateOne({ _id: student._id }, { verificationStatus: 'verified' }); });

    it('only administrators can delete; students and DRRMO get 403; nobody can delete themselves', async () => {
      expect((await del(drrmo, `/api/v1/admin/users/${student._id}`)).status).toBe(403);
      expect((await del(student, `/api/v1/admin/users/${student._id}`)).status).toBe(403);
      expect((await del(admin, `/api/v1/admin/users/${admin._id}`)).status).toBe(403);
      expect((await User.findById(student._id))!.accountStatus).toBe('active');
    });

    it('marks the account Deleted, keeps a record of who it was, and releases the email and Student ID', async () => {
      const res = await del(admin, `/api/v1/admin/users/${student._id}`);
      expect(res.status).toBe(200);
      expect(res.body.data.accountStatus).toBe('deleted');
      expect(res.body.data.deletedInfo).toMatchObject({ email: 'alice@example.com', studentId: 'ID-ALICE' });
      const u = (await User.findById(student._id))!;
      expect(u.email).toBe(`deleted-${student._id}@deleted.invalid`);
      expect(u.studentId).toBeUndefined();
      expect(u.googleId).toBe(`deleted:${student._id}`);
      expect(await AuditLog.countDocuments({ action: 'user.deleted' })).toBe(1);
      const list = await get(admin, '/api/v1/admin/users?accountStatus=deleted');
      expect(list.body.data.map((x: any) => x.id)).toEqual([String(student._id)]);
    });

    it('a deleted account cannot sign in with its old session, be edited, or be deleted twice', async () => {
      await del(admin, `/api/v1/admin/users/${student._id}`);
      const old = await get(student, '/api/v1/auth/me');
      expect(old.status).toBe(403);
      expect(old.body.error.code).toBe('ACCOUNT_DISABLED');
      expect((await patch(admin, `/api/v1/admin/users/${student._id}/role`, { role: 'drrmo' })).status).toBe(422);
      expect((await patch(admin, `/api/v1/admin/users/${student._id}/status`, { accountStatus: 'active' })).status).toBe(422);
      expect((await del(admin, `/api/v1/admin/users/${student._id}`)).status).toBe(409);
      const other = await mkStudent('bob', { verificationStatus: 'verified' });
      expect((await patch(admin, `/api/v1/admin/users/${other._id}/status`, { accountStatus: 'deleted' })).status).toBe(400); // only the delete endpoint can do this
    });

    it('cancels emails that were still queued for the deleted account', async () => {
      await Notification.create({ recipientId: student._id, recipientEmail: 'alice@example.com', type: 'account_approved', subject: 's', title: 't', message: 'm', dedupeKey: 'k-q', status: 'pending' });
      await del(admin, `/api/v1/admin/users/${student._id}`);
      expect(await Notification.findOne({ dedupeKey: 'k-q' })).toMatchObject({ status: 'cancelled' });
    });

    it('the same person can register again with the same Google account, email and Student ID: a fresh PENDING account', async () => {
      await del(admin, `/api/v1/admin/users/${student._id}`);
      setGoogleVerifier(async () => ({ googleId: 'g-alice', email: 'alice@example.com', emailVerified: true, fullName: 'Student alice' }));
      const agent = request.agent(app);
      const login = await agent.post('/api/v1/auth/google').set(CSRF).send({ credential: 'x'.repeat(40) });
      expect(login.status).toBe(201);
      expect(login.body.data.isNewAccount).toBe(true);
      expect(login.body.data.user.verificationStatus).toBe('pending');
      expect(login.body.data.user.id).not.toBe(String(student._id));

      const sid = await agent.post('/api/v1/auth/student-id').set(CSRF).send({ studentId: 'id-alice' });
      expect(sid.status).toBe(200); // the Student ID is free again
      expect(sid.body.data.user).toMatchObject({ studentId: 'ID-ALICE', verificationStatus: 'pending', accountStatus: 'active' });

      // the admin list now shows both: the old one Deleted, the new one waiting
      const all = (await get(admin, '/api/v1/admin/users?q=alice')).body.data;
      expect(all.map((x: any) => `${x.accountStatus}/${x.verificationStatus}`).sort()).toEqual(['active/pending', 'deleted/verified']);
    });

    it('anonymizing an already-deleted account removes the kept record and leaves it Deleted', async () => {
      await del(admin, `/api/v1/admin/users/${student._id}`);
      expect(await anonymizeUser('alice@example.com')).toMatchObject({ ok: true });
      const u = (await User.findById(student._id))!;
      expect(u.accountStatus).toBe('deleted');
      expect(u.deletedSnapshot).toBeUndefined();
      expect(u.fullName).toBe('Deleted user');
    });
  });

  it('the delivery summary says whether emails are really being sent', async () => {
    const res = await get(drrmo, '/api/v1/drrmo/notifications/summary');
    expect(res.body.data.emailProvider).toBe('console'); // the test environment uses the log-only provider
  });
});
