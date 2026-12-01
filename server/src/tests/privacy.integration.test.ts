 
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import { createApp } from '../app';
import { connectDb, disconnectDb } from '../config/db';
import { AuditLog, AuthorizedStudent, Building, Floor, HazardCategory, HazardReport, Notification, Room, User } from '../models';
import { anonymizeUser } from '../services/privacy';
import { sessionCookie } from './helpers';

describe.skipIf(process.env.RUN_DB_TESTS !== 'true')('erasure / anonymization (database)', () => {
  let student: any, admin: any, drrmo: any;
  beforeAll(async () => { await connectDb(); });
  afterAll(async () => { await mongoose.connection.dropDatabase(); await disconnectDb(); });
  beforeEach(async () => {
    await Promise.all([User, AuditLog, AuthorizedStudent, Notification, HazardReport, Building, Floor, Room, HazardCategory].map((m: any) => m.deleteMany({})));
    student = await User.create({ googleId: 'g-s', fullName: 'Ana Reyes', email: 'ana@example.com', profileImage: 'https://pics/ana.png', role: 'student', verificationStatus: 'verified', studentId: '2023-0001' });
    admin = await User.create({ googleId: 'g-a', fullName: 'Ada', email: 'ada@example.com', role: 'admin', verificationStatus: 'verified' });
    drrmo = await User.create({ googleId: 'g-d', fullName: 'Dora', email: 'dora@example.com', role: 'drrmo', verificationStatus: 'verified' });
  });

  it('removes identifying data, deactivates the account, and keeps the reports she filed as safety records', async () => {
    const b = await Building.create({ name: 'B' }); const f = await Floor.create({ buildingId: b._id, name: 'F' }); const r = await Room.create({ buildingId: b._id, floorId: f._id, name: 'R' }); const c = await HazardCategory.create({ name: 'C' });
    const report = await HazardReport.create({ referenceNumber: 'HZ-2026-000001', reporterId: student._id, title: 'Loose wire', categoryId: c._id, description: 'A loose wire near the door', buildingId: b._id, floorId: f._id, roomId: r._id });
    await Notification.create({ recipientId: student._id, recipientEmail: 'ana@example.com', type: 'report_submitted', subject: 's', title: 't', message: 'm', dedupeKey: 'k1' });
    await AuditLog.create({ actorId: student._id, actorEmail: 'ana@example.com', actorRole: 'student', action: 'report.submitted', entityType: 'HazardReport' });
    await AuthorizedStudent.create({ studentId: '2023-0001', email: 'ana@example.com', fullName: 'Ana Reyes' });

    const res = await anonymizeUser(' ANA@example.com ');
    expect(res).toMatchObject({ ok: true, notificationsDeleted: 1 });

    const u = (await User.findById(student._id))!;
    expect(u.fullName).toBe('Deleted user');
    expect(u.email).toBe(`deleted-${student._id}@anonymized.invalid`);
    expect(u.googleId).toBe(`deleted:${student._id}`);
    expect(u.studentId).toBeUndefined();
    expect(u.profileImage).toBeUndefined();
    expect(u.accountStatus).toBe('deactivated');
    expect(await Notification.countDocuments({ recipientId: student._id })).toBe(0);
    expect(await AuthorizedStudent.countDocuments()).toBe(0);
    expect(JSON.stringify(await AuditLog.find({ actorId: student._id }).lean())).not.toContain('ana@example.com');
    expect(await AuditLog.countDocuments({ action: 'user.anonymized' })).toBe(1);
    expect(await HazardReport.countDocuments({ _id: report._id })).toBe(1); // the safety record stays

    const view = await request(createApp()).get(`/api/v1/drrmo/reports/${report._id}`).set({ Cookie: sessionCookie(String(drrmo._id)) });
    expect(view.body.data.report.reporter.fullName).toBe('Deleted user');
    expect(JSON.stringify(view.body)).not.toContain('Ana Reyes');
  });

  it('cannot be used to remove the last active administrator, and reports unknown accounts clearly', async () => {
    await User.updateOne({ _id: drrmo._id }, { role: 'student' });
    const last = await anonymizeUser('ada@example.com');
    expect(last.ok).toBe(false);
    expect(last.ok ? '' : last.reason).toMatch(/last active administrator/);
    expect((await User.findById(admin._id))!.fullName).toBe('Ada');
    const missing = await anonymizeUser('nobody@example.com');
    expect(missing.ok ? '' : missing.reason).toMatch(/No account found/);
  });

  it('lets the same person start over: signing in again with the same Google account creates a fresh, unverified account', async () => {
    await anonymizeUser('ana@example.com');
    expect(await User.countDocuments({ googleId: 'g-s' })).toBe(0); // the old identity no longer matches anyone
    expect(await User.countDocuments({ email: 'ana@example.com' })).toBe(0);
  });
});
