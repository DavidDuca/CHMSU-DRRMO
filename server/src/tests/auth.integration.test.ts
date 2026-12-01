/**
 * DB-backed auth tests. They need a real MongoDB (local mongod or an Atlas TEST database).
 *   RUN_DB_TESTS=true MONGODB_URI=mongodb://127.0.0.1:27017/chmsu_test npm test --workspace server
 * WARNING: this wipes the target database. Never point it at production data.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import { createApp } from '../app';
import { connectDb, disconnectDb } from '../config/db';
import { User } from '../models/User';
import { AuthorizedStudent } from '../models/AuthorizedStudent';
import { AuditLog } from '../models/AuditLog';
import { setGoogleVerifier } from '../services/auth/googleVerifier';
import { CSRF, sessionCookie } from './helpers';

const run = process.env.RUN_DB_TESTS === 'true';
const app = createApp();
const as = (id: unknown) => ({ Cookie: sessionCookie(String(id)) });

const identity = (n: number, extra = {}) => ({
  googleId: `google-${n}`, email: `user${n}@example.com`, emailVerified: true, fullName: `User ${n}`, ...extra,
});
const login = (n: number) => {
  setGoogleVerifier(async () => identity(n));
  return request(app).post('/api/v1/auth/google').set(CSRF).send({ credential: 'x'.repeat(40) });
};

describe.skipIf(!run)('auth flow (database)', () => {
  beforeAll(async () => { await connectDb(); });
  afterAll(async () => { setGoogleVerifier(null); await mongoose.connection.dropDatabase(); await disconnectDb(); });
  beforeEach(async () => {
    await Promise.all([User.deleteMany({}), AuthorizedStudent.deleteMany({}), AuditLog.deleteMany({})]);
    await User.init();
  });

  it('first Google login creates a pending student, sets an httpOnly cookie, and asks for a Student ID', async () => {
    const res = await login(1);
    expect(res.status).toBe(201);
    expect(res.body.data.needsStudentId).toBe(true);
    expect(res.body.data.user.verificationStatus).toBe('pending');
    expect(String(res.headers['set-cookie'])).toMatch(/HttpOnly/i);
    expect(await AuditLog.countDocuments({ action: 'auth.register' })).toBe(1);
  });

  it('later logins reuse the same account (no duplicates)', async () => {
    await login(1);
    const res = await login(1);
    expect(res.status).toBe(200);
    expect(await User.countDocuments()).toBe(1);
  });

  it('rejects a different Google identity that reuses an existing email', async () => {
    await login(1);
    setGoogleVerifier(async () => identity(2, { email: 'user1@example.com' }));
    const res = await request(app).post('/api/v1/auth/google').set(CSRF).send({ credential: 'x'.repeat(40) });
    expect(res.status).toBe(409);
  });

  it('Student ID without a roster stays pending; duplicate IDs are refused', async () => {
    await login(1); await login(2);
    const [u1, u2] = await Promise.all([User.findOne({ googleId: 'google-1' }), User.findOne({ googleId: 'google-2' })]);
    const r1 = await request(app).post('/api/v1/auth/student-id').set(CSRF).set(as(u1!._id)).send({ studentId: 'ab-1001' });
    expect(r1.status).toBe(200);
    expect(r1.body.data.autoVerified).toBe(false);
    expect(r1.body.data.user.studentId).toBe('AB-1001');
    const r2 = await request(app).post('/api/v1/auth/student-id').set(CSRF).set(as(u2!._id)).send({ studentId: 'AB-1001' });
    expect(r2.status).toBe(409);
  });

  it('auto-verifies when the roster matches (and email, if listed, matches)', async () => {
    await AuthorizedStudent.create([{ studentId: 'AB-2001', email: 'user1@example.com' }, { studentId: 'AB-2002', email: 'someone-else@example.com' }]);
    await login(1);
    const u1 = (await User.findOne({ googleId: 'google-1' }))!;
    const ok = await request(app).post('/api/v1/auth/student-id').set(CSRF).set(as(u1._id)).send({ studentId: 'AB-2001' });
    expect(ok.body.data.autoVerified).toBe(true);
    expect(ok.body.data.user.verificationStatus).toBe('verified');

    await login(2);
    const u2 = (await User.findOne({ googleId: 'google-2' }))!;
    const mismatch = await request(app).post('/api/v1/auth/student-id').set(CSRF).set(as(u2._id)).send({ studentId: 'AB-2002' });
    expect(mismatch.body.data.autoVerified).toBe(false);
    expect(mismatch.body.data.user.verificationStatus).toBe('pending');
  });

  it('admin/DRRMO approve pending students; rejection needs a reason; DRRMO sees students only', async () => {
    await login(1);
    const student = (await User.findOne({ googleId: 'google-1' }))!;
    await request(app).post('/api/v1/auth/student-id').set(CSRF).set(as(student._id)).send({ studentId: 'AB-3001' });
    const admin = await User.create({ googleId: 'ga', fullName: 'Admin', email: 'admin@example.com', role: 'admin', verificationStatus: 'verified' });
    const drrmo = await User.create({ googleId: 'gd', fullName: 'Drrmo', email: 'drrmo@example.com', role: 'drrmo', verificationStatus: 'verified' });

    const list = await request(app).get('/api/v1/admin/users').set(as(drrmo._id));
    expect(list.status).toBe(200);
    expect(list.body.data.every((u: { role: string }) => u.role === 'student')).toBe(true);

    const noReason = await request(app).patch(`/api/v1/admin/users/${student._id}/verification`).set(CSRF).set(as(drrmo._id)).send({ action: 'reject' });
    expect(noReason.status).toBe(400);
    const approve = await request(app).patch(`/api/v1/admin/users/${student._id}/verification`).set(CSRF).set(as(drrmo._id)).send({ action: 'approve' });
    expect(approve.status).toBe(200);
    expect(approve.body.data.verificationStatus).toBe('verified');
    expect(await AuditLog.countDocuments({ action: 'student.approved' })).toBe(1);

    const promote = await request(app).patch(`/api/v1/admin/users/${student._id}/role`).set(CSRF).set(as(admin._id)).send({ role: 'drrmo' });
    expect(promote.body.data.role).toBe('drrmo');
  });

  it('admins cannot suspend themselves, and demoted admins lose access', async () => {
    const admin = await User.create({ googleId: 'ga', fullName: 'Admin', email: 'admin@example.com', role: 'admin', verificationStatus: 'verified' });
    const other = await User.create({ googleId: 'gb', fullName: 'Admin2', email: 'admin2@example.com', role: 'admin', verificationStatus: 'verified' });
    const self = await request(app).patch(`/api/v1/admin/users/${admin._id}/status`).set(CSRF).set(as(admin._id)).send({ accountStatus: 'suspended' });
    expect(self.status).toBe(403);
    const demote = await request(app).patch(`/api/v1/admin/users/${other._id}/role`).set(CSRF).set(as(admin._id)).send({ role: 'student' });
    expect(demote.status).toBe(200);
    const denied = await request(app).get('/api/v1/admin/users').set(as(other._id));
    expect(denied.status).toBe(403);
  });
});
