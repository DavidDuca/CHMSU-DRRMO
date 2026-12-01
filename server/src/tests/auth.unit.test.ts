import { afterEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { createApp } from '../app';
import { User } from '../models/User';
import { setGoogleVerifier } from '../services/auth/googleVerifier';
import { verifySession, signSession } from '../services/auth/session';
import { canSubmitReport, hasPermission } from '../services/auth/permissions';
import { studentIdSchema } from '../validators/auth';
import { verificationDecisionSchema } from '../validators/admin';
import { CSRF, fakeUser, sessionCookie } from './helpers';

const app = createApp();
const ID = '507f1f77bcf86cd799439011';
const mockUser = (o: Record<string, unknown> = {}) =>
  vi.spyOn(User, 'findById').mockResolvedValue(fakeUser(o) as never);

afterEach(() => {
  vi.restoreAllMocks();
  setGoogleVerifier(null);
});

describe('CSRF guard', () => {
  it('rejects state-changing requests without the custom header', async () => {
    const res = await request(app).post('/api/v1/auth/logout');
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('CSRF_REJECTED');
  });
  it('allows them with the header and clears the session cookie', async () => {
    const res = await request(app).post('/api/v1/auth/logout').set(CSRF);
    expect(res.status).toBe(200);
    expect(String(res.headers['set-cookie'])).toContain('chmsu_session=;');
  });
  it('does not require the header for GET', async () => {
    expect((await request(app).get('/api/v1/health')).status).toBe(200);
  });
});

describe('session handling', () => {
  it('signs and verifies a session, and rejects a tampered token', () => {
    const t = signSession(ID);
    expect(verifySession(t).sub).toBe(ID);
    expect(() => verifySession(t.slice(0, -2) + 'xx')).toThrow();
  });
  it('401 without a cookie', async () => {
    const res = await request(app).get('/api/v1/auth/me');
    expect(res.status).toBe(401);
  });
  it('401 with a forged cookie', async () => {
    const res = await request(app).get('/api/v1/auth/me').set('Cookie', 'chmsu_session=not.a.jwt');
    expect(res.status).toBe(401);
  });
  it('403 ACCOUNT_DISABLED for suspended users', async () => {
    mockUser({ accountStatus: 'suspended' });
    const res = await request(app).get('/api/v1/auth/me').set('Cookie', sessionCookie(ID));
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('ACCOUNT_DISABLED');
  });
  it('returns the profile with server-side permissions for a valid session', async () => {
    mockUser();
    const res = await request(app).get('/api/v1/auth/me').set('Cookie', sessionCookie(ID));
    expect(res.status).toBe(200);
    expect(res.body.data.user.permissions).toEqual(['report:submit']);
  });
});

describe('Google login (token verification)', () => {
  it('400 on a missing credential', async () => {
    const res = await request(app).post('/api/v1/auth/google').set(CSRF).send({});
    expect(res.status).toBe(400);
  });
  it('401 on an invalid Google token', async () => {
    setGoogleVerifier(async () => { throw new Error('bad token'); });
    const res = await request(app).post('/api/v1/auth/google').set(CSRF).send({ credential: 'x'.repeat(40) });
    expect(res.status).toBe(401);
    expect(res.body.error.message).toMatch(/invalid google credential/i);
  });
  it('401 when the Google email is not verified', async () => {
    setGoogleVerifier(async () => ({ googleId: 'g1', email: 'a@b.com', emailVerified: false, fullName: 'A' }));
    const res = await request(app).post('/api/v1/auth/google').set(CSRF).send({ credential: 'x'.repeat(40) });
    expect(res.status).toBe(401);
  });
});

describe('authorization (RBAC)', () => {
  it('pending students are blocked from portal/admin routes', async () => {
    mockUser({ verificationStatus: 'pending' });
    const res = await request(app).get('/api/v1/admin/users').set('Cookie', sessionCookie(ID));
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('ACCOUNT_PENDING');
  });
  it('verified students cannot use admin endpoints', async () => {
    mockUser();
    const res = await request(app).get('/api/v1/admin/users').set('Cookie', sessionCookie(ID));
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('FORBIDDEN');
  });
  it('students cannot grant themselves roles', async () => {
    mockUser();
    const res = await request(app).patch(`/api/v1/admin/users/${ID}/role`).set(CSRF).set('Cookie', sessionCookie(ID)).send({ role: 'admin' });
    expect(res.status).toBe(403);
  });
  it('DRRMO cannot change roles (admin-only)', async () => {
    mockUser({ role: 'drrmo' });
    const res = await request(app).patch(`/api/v1/admin/users/${ID}/role`).set(CSRF).set('Cookie', sessionCookie(ID)).send({ role: 'admin' });
    expect(res.status).toBe(403);
  });
  it('admins cannot change their own role', async () => {
    mockUser({ role: 'admin' });
    const res = await request(app).patch(`/api/v1/admin/users/${ID}/role`).set(CSRF).set('Cookie', sessionCookie(ID)).send({ role: 'student' });
    expect(res.status).toBe(403);
    expect(res.body.error.message).toMatch(/own role/i);
  });
  it('permission matrix matches the spec', () => {
    expect(hasPermission({ role: 'student' }, 'report:view_all')).toBe(false);
    expect(hasPermission({ role: 'drrmo' }, 'report:review')).toBe(true);
    expect(hasPermission({ role: 'drrmo' }, 'user:manage')).toBe(false);
    expect(hasPermission({ role: 'drrmo' }, 'config:manage')).toBe(false);
    expect(hasPermission({ role: 'drrmo' }, 'location:manage')).toBe(true);
    expect(hasPermission({ role: 'admin' }, 'config:manage')).toBe(true);
  });
  it('report submission rules', () => {
    expect(canSubmitReport({ role: 'student', verificationStatus: 'verified', canSubmitReports: false })).toBe(true);
    expect(canSubmitReport({ role: 'student', verificationStatus: 'pending', canSubmitReports: false })).toBe(false);
    expect(canSubmitReport({ role: 'drrmo', verificationStatus: 'verified', canSubmitReports: false })).toBe(false);
    expect(canSubmitReport({ role: 'admin', verificationStatus: 'verified', canSubmitReports: true })).toBe(true);
  });
});

describe('validators', () => {
  it('normalizes and validates Student IDs', () => {
    expect(studentIdSchema.parse({ studentId: ' ab-1234 ' }).studentId).toBe('AB-1234');
    expect(studentIdSchema.safeParse({ studentId: 'ab' }).success).toBe(false);
    expect(studentIdSchema.safeParse({ studentId: '12 34; DROP' }).success).toBe(false);
  });
  it('requires a reason when rejecting a student', () => {
    expect(verificationDecisionSchema.safeParse({ action: 'reject' }).success).toBe(false);
    expect(verificationDecisionSchema.safeParse({ action: 'reject', note: 'ID does not match' }).success).toBe(true);
    expect(verificationDecisionSchema.safeParse({ action: 'approve' }).success).toBe(true);
  });
});
