 
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import { createApp } from '../app';
import { connectDb, disconnectDb } from '../config/db';
import { AuditLog, Building, Floor, HazardCategory, HazardReport, Room, Setting, User } from '../models';
import { CSRF, sessionCookie } from './helpers';

const run = process.env.RUN_DB_TESTS === 'true';
const app = createApp();
const as = (u: any) => ({ Cookie: sessionCookie(String(u._id)) });
const mk = (n: string, role: 'student' | 'drrmo' | 'admin') => User.create({ googleId: `g-${n}`, fullName: `${n} Person`, email: `${n}@example.com`, role, verificationStatus: 'verified', studentId: role === 'student' ? `ID-${n}`.toUpperCase() : undefined });

describe.skipIf(!run)('system endpoints (database)', () => {
  let student: any, drrmo: any, admin: any;
  beforeAll(async () => { await connectDb(); });
  afterAll(async () => { await mongoose.connection.dropDatabase(); await disconnectDb(); });
  beforeEach(async () => {
    await Promise.all([User, AuditLog, Setting, HazardReport, Building, Floor, Room, HazardCategory].map((m: any) => m.deleteMany({})));
    [student, drrmo, admin] = await Promise.all([mk('alice', 'student'), mk('dora', 'drrmo'), mk('ada', 'admin')]);
  });

  it('exposes upload limits to approved users', async () => {
    const res = await request(app).get('/api/v1/lookups/config').set(as(student));
    expect(res.body.data).toMatchObject({ maxImages: 5, maxImageSizeMb: 5 });
    expect(res.body.data.allowedTypes).toContain('image/webp');
    expect(typeof res.body.data.aiAnalysisEnabled).toBe('boolean');
    expect((await request(app).get('/api/v1/lookups/config')).status).toBe(401);
  });

  it('lists audit logs for admins only, with filters and pagination', async () => {
    await AuditLog.create([
      { action: 'report.verified', entityType: 'HazardReport', actorEmail: 'dora@example.com', summary: 'HZ-1 verified' },
      { action: 'report.rejected', entityType: 'HazardReport', actorEmail: 'dora@example.com', summary: 'HZ-2 rejected' },
      { action: 'user.role_changed', entityType: 'User', actorEmail: 'ada@example.com', summary: 'role change' },
    ]);
    expect((await request(app).get('/api/v1/admin/audit-logs').set(as(student))).status).toBe(403);
    expect((await request(app).get('/api/v1/admin/audit-logs').set(as(drrmo))).status).toBe(403);
    const all = await request(app).get('/api/v1/admin/audit-logs?limit=2').set(as(admin));
    expect(all.body.meta).toMatchObject({ total: 3, totalPages: 2 });
    expect((await request(app).get('/api/v1/admin/audit-logs?action=report.').set(as(admin))).body.meta.total).toBe(2);
    expect((await request(app).get('/api/v1/admin/audit-logs?entityType=User').set(as(admin))).body.meta.total).toBe(1);
    expect((await request(app).get('/api/v1/admin/audit-logs?q=ada@').set(as(admin))).body.meta.total).toBe(1);
    expect((await request(app).get('/api/v1/admin/audit-logs?action=.*').set(as(admin))).body.meta.total).toBe(0); // regex is escaped
  });

  it('reads and updates alert settings (admin only) and audits the change', async () => {
    expect((await request(app).get('/api/v1/admin/settings').set(as(drrmo))).status).toBe(403);
    expect((await request(app).get('/api/v1/admin/settings').set(as(admin))).body.data.escalationOnly).toBe(true);
    const upd = await request(app).patch('/api/v1/admin/settings').set(CSRF).set(as(admin)).send({ escalationOnly: false });
    expect(upd.body.data.escalationOnly).toBe(false);
    expect((await request(app).get('/api/v1/admin/settings').set(as(admin))).body.data.escalationOnly).toBe(false);
    expect((await request(app).patch('/api/v1/admin/settings').set(CSRF).set(as(admin)).send({ escalationOnly: 'yes' })).status).toBe(400);
    expect(await AuditLog.countDocuments({ action: 'settings.updated' })).toBe(1);
  });

  it('filters the DRRMO report list by reporter name, email, or Student ID', async () => {
    const bob = await mk('bob', 'student');
    const b = await Building.create({ name: 'B' }); const f = await Floor.create({ buildingId: b._id, name: 'F' }); const r = await Room.create({ buildingId: b._id, floorId: f._id, name: 'R' }); const c = await HazardCategory.create({ name: 'C' });
    const base = { categoryId: c._id, buildingId: b._id, floorId: f._id, roomId: r._id, description: 'desc desc desc' };
    await HazardReport.create([{ ...base, referenceNumber: 'HZ-2026-000001', title: 'From Alice', reporterId: student._id }, { ...base, referenceNumber: 'HZ-2026-000002', title: 'From Bob', reporterId: bob._id }]);
    const byName = await request(app).get('/api/v1/drrmo/reports?reporterQ=alice').set(as(drrmo));
    expect(byName.body.data.map((x: any) => x.title)).toEqual(['From Alice']);
    expect((await request(app).get('/api/v1/drrmo/reports?reporterQ=ID-BOB').set(as(drrmo))).body.data).toHaveLength(1);
    expect((await request(app).get('/api/v1/drrmo/reports?reporterQ=nobody').set(as(drrmo))).body.data).toHaveLength(0);
  });
});
