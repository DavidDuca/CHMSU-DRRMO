 
/** DB-backed tests for the image retention policy. Needs MongoDB; wipes the target database. */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import { createApp } from '../app';
import { connectDb, disconnectDb } from '../config/db';
import { AuditLog, Building, Floor, HazardCategory, HazardReport, ResponseAction, Room, User } from '../models';
import { setStorage } from '../services/storage';
import { purgeExpiredImages } from '../services/retention';
import { sessionCookie } from './helpers';

const run = process.env.RUN_DB_TESTS === 'true';
const app = createApp();
const as = (u: any) => ({ Cookie: sessionCookie(String(u._id)) });
const DAY = 86_400_000;

let destroyed: string[] = [];
let failIds = new Set<string>();
setStorage({
  upload: async () => { throw new Error('unused'); },
  destroy: async (ids) => { const failed = ids.filter((i) => failIds.has(i)); destroyed.push(...ids.filter((i) => !failIds.has(i))); return { failed }; },
});

describe.skipIf(!run)('image retention (database)', () => {
  let student: any, drrmo: any, base: any;
  const photos = (prefix: string, n: number) => Array.from({ length: n }, (_, i) => ({ url: `https://img.test/${prefix}${i}.png`, publicId: `${prefix}${i}`, kind: 'report' }));
  const mk = (ref: string, over: Record<string, unknown>) => HazardReport.create({ ...base, referenceNumber: ref, title: `Report ${ref}`, reporterId: student._id, ...over });

  beforeAll(async () => { await connectDb(); });
  afterAll(async () => { await mongoose.connection.dropDatabase(); await disconnectDb(); });
  beforeEach(async () => {
    destroyed = []; failIds = new Set();
    await Promise.all([User, Building, Floor, Room, HazardCategory, HazardReport, ResponseAction, AuditLog].map((m: any) => m.deleteMany({})));
    student = await User.create({ googleId: 'g1', fullName: 'Ana', email: 'ana@example.com', role: 'student', verificationStatus: 'verified', studentId: 'ID-1' });
    drrmo = await User.create({ googleId: 'g2', fullName: 'Dora', email: 'dora@example.com', role: 'drrmo', verificationStatus: 'verified' });
    const b = await Building.create({ name: 'B' }); const f = await Floor.create({ buildingId: b._id, name: 'F' }); const r = await Room.create({ buildingId: b._id, floorId: f._id, name: 'R' }); const c = await HazardCategory.create({ name: 'C' });
    base = { categoryId: c._id, buildingId: b._id, floorId: f._id, roomId: r._id, description: 'A hazard description' };
  });

  async function scenario() {
    const old = await mk('HZ-2026-000001', { status: 'closed', closedAt: new Date(Date.now() - 400 * DAY), photos: photos('old', 2) });
    await ResponseAction.create({ reportId: old._id, description: 'Fixed it', recordedBy: drrmo._id, evidence: [{ url: 'https://img.test/ev0.png', publicId: 'ev0' }] });
    const recent = await mk('HZ-2026-000002', { status: 'closed', closedAt: new Date(Date.now() - 100 * DAY), photos: photos('recent', 1) });
    const openOld = await mk('HZ-2026-000003', { status: 'verified', serverTimestamp: new Date(Date.now() - 500 * DAY), photos: photos('open', 1) });
    const rejected = await mk('HZ-2026-000004', { status: 'closed', reviewOutcome: 'rejected', closedAt: new Date(Date.now() - 400 * DAY), photos: photos('rej', 1) });
    return { old, recent, openOld, rejected };
  }

  it('dry run reports what would be deleted and changes nothing', async () => {
    const { old } = await scenario();
    const r = await purgeExpiredImages({ olderThanDays: 365, dryRun: true });
    expect(r).toMatchObject({ reportsAffected: 2, imagesFound: 4, imagesDeleted: 0, dryRun: true });
    expect(destroyed).toEqual([]);
    expect((await HazardReport.findById(old._id))!.photos.every((p) => !p.purgedAt)).toBe(true);
  });

  it('deletes only photos of reports closed longer ago than the cutoff, never active or recent ones', async () => {
    const { old, recent, openOld, rejected } = await scenario();
    const r = await purgeExpiredImages({ olderThanDays: 365, dryRun: false });
    expect(r).toMatchObject({ reportsAffected: 2, imagesDeleted: 4, imagesFailed: 0 });
    expect(destroyed.sort()).toEqual(['ev0', 'old0', 'old1', 'rej0']);
    expect((await HazardReport.findById(old._id))!.photos.every((p) => p.purgedAt)).toBe(true);
    expect((await HazardReport.findById(rejected._id))!.photos[0].purgedAt).toBeTruthy();
    expect((await HazardReport.findById(recent._id))!.photos[0].purgedAt).toBeUndefined();
    expect((await HazardReport.findById(openOld._id))!.photos[0].purgedAt).toBeUndefined();
    expect((await ResponseAction.findOne({ reportId: old._id }))!.evidence[0].purgedAt).toBeTruthy();
    expect(await AuditLog.countDocuments({ action: 'retention.images_purged' })).toBe(2);
  });

  it('is idempotent: a second run finds nothing left to delete', async () => {
    await scenario();
    await purgeExpiredImages({ olderThanDays: 365, dryRun: false });
    destroyed = [];
    expect(await purgeExpiredImages({ olderThanDays: 365, dryRun: false })).toMatchObject({ reportsAffected: 0, imagesFound: 0 });
    expect(destroyed).toEqual([]);
  });

  it('leaves an image unmarked when its deletion fails, and retries it next time', async () => {
    const { old } = await scenario();
    failIds = new Set(['old1']);
    const first = await purgeExpiredImages({ olderThanDays: 365, dryRun: false });
    expect(first.imagesFailed).toBe(1);
    const doc = (await HazardReport.findById(old._id))!;
    expect(doc.photos.find((p) => p.publicId === 'old0')!.purgedAt).toBeTruthy();
    expect(doc.photos.find((p) => p.publicId === 'old1')!.purgedAt).toBeUndefined();
    failIds = new Set();
    const second = await purgeExpiredImages({ olderThanDays: 365, dryRun: false });
    expect(second).toMatchObject({ imagesDeleted: 1, imagesFailed: 0 });
    expect((await HazardReport.findById(old._id))!.photos.every((p) => p.purgedAt)).toBe(true);
  });

  it('hides purged photos from owners and staff and says why, while keeping the report itself', async () => {
    const { old, recent } = await scenario();
    await purgeExpiredImages({ olderThanDays: 365, dryRun: false });
    const owner = await request(app).get(`/api/v1/reports/mine/${old._id}`).set(as(student));
    expect(owner.status).toBe(200);
    expect(owner.body.data.report.photos).toEqual([]);
    expect(owner.body.data.report.photosPurged).toBe(true);
    expect(owner.body.data.report.title).toBe('Report HZ-2026-000001');
    const staff = await request(app).get(`/api/v1/drrmo/reports/${old._id}`).set(as(drrmo));
    expect(staff.body.data.report.photos).toEqual([]);
    expect(staff.body.data.responseActions[0].evidence).toEqual([]);
    const kept = await request(app).get(`/api/v1/reports/mine/${recent._id}`).set(as(student));
    expect(kept.body.data.report.photos).toHaveLength(1);
    expect(kept.body.data.report.photosPurged).toBe(false);
  });
});
