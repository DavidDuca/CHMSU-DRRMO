/**
 * DB-backed report workflow tests (student submission -> DRRMO resolution). Cloudinary is replaced by a fake provider.
 *   RUN_DB_TESTS=true MONGODB_URI=mongodb://127.0.0.1:27017/chmsu_test npm test --workspace server
 * WARNING: wipes the target database.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import { createApp } from '../app';
import { connectDb, disconnectDb } from '../config/db';
import { Building, Floor, Room, HazardCategory, ResponsibleUnit, User, HazardReport, Counter, StatusHistory, SeverityHistory, ResponseAction, AuditLog } from '../models';
import { setStorage } from '../services/storage';
import { CSRF, PNG_BYTES, sessionCookie } from './helpers';

const run = process.env.RUN_DB_TESTS === 'true';
const app = createApp();
const as = (u: { _id: unknown }) => ({ Cookie: sessionCookie(String(u._id)) });

let uploaded: string[] = [];
let destroyed: string[] = [];
setStorage({
  upload: async (_b, { folder }) => {
    const id = `${folder}/img-${uploaded.length + 1}`;
    uploaded.push(id);
    return { url: `https://img.test/${id}.png`, publicId: id, width: 1, height: 1, format: 'png', bytes: PNG_BYTES.length };
  },
  destroy: async (ids) => { destroyed.push(...ids); },
});

type Fx = Awaited<ReturnType<typeof makeFixtures>>;
async function makeFixtures() {
  const mk = (n: string, role: 'student' | 'drrmo' | 'admin' = 'student') =>
    User.create({ googleId: `g-${n}`, fullName: n, email: `${n}@example.com`, role, verificationStatus: 'verified', studentId: role === 'student' ? `ID-${n.toUpperCase()}1` : undefined });
  const [studentA, studentB, drrmo, admin] = await Promise.all([mk('alice'), mk('bob'), mk('drrmo', 'drrmo'), mk('admin', 'admin')]);
  const building = await Building.create({ name: 'Building One' });
  const floor = await Floor.create({ buildingId: building._id, name: 'Ground', level: 0 });
  const room = await Room.create({ buildingId: building._id, floorId: floor._id, name: 'Room 101' });
  const building2 = await Building.create({ name: 'Building Two' });
  const floor2 = await Floor.create({ buildingId: building2._id, name: 'Ground', level: 0 });
  const room2 = await Room.create({ buildingId: building2._id, floorId: floor2._id, name: 'Room 201' });
  const category = await HazardCategory.create({ name: 'Electrical' });
  const unit = await ResponsibleUnit.create({ name: 'Maintenance' });
  return { studentA, studentB, drrmo, admin, building, floor, room, building2, floor2, room2, category, unit };
}

function submit(fx: Fx, user: { _id: unknown }, over: Record<string, string> = {}, photos = 2) {
  const fields: Record<string, string> = {
    title: 'Exposed wiring near door', categoryId: String(fx.category._id), description: 'Wires are exposed beside the door frame.',
    buildingId: String(fx.building._id), floorId: String(fx.floor._id), roomId: String(fx.room._id),
    clientTimestamp: new Date().toISOString(), clientTimezone: 'Asia/Manila', ...over,
  };
  let r = request(app).post('/api/v1/reports').set(CSRF).set(as(user));
  for (const [k, v] of Object.entries(fields)) r = r.field(k, v);
  for (let i = 0; i < photos; i++) r = r.attach('photos', PNG_BYTES, { filename: `p${i}.png`, contentType: 'image/png' });
  return r;
}
const post = (u: { _id: unknown }, url: string, body: object = {}) => request(app).post(url).set(CSRF).set(as(u)).send(body);
const patch = (u: { _id: unknown }, url: string, body: object = {}) => request(app).patch(url).set(CSRF).set(as(u)).send(body);
const get = (u: { _id: unknown }, url: string) => request(app).get(url).set(as(u));

describe.skipIf(!run)('report workflow (database)', () => {
  let fx: Fx;
  beforeAll(async () => { await connectDb(); });
  afterAll(async () => { await mongoose.connection.dropDatabase(); await disconnectDb(); });
  beforeEach(async () => {
    uploaded = []; destroyed = [];
    const models = [User, Building, Floor, Room, HazardCategory, ResponsibleUnit, HazardReport, Counter, StatusHistory, SeverityHistory, ResponseAction, AuditLog] as unknown as { deleteMany: (f: object) => Promise<unknown> }[];
    await Promise.all(models.map((m) => m.deleteMany({})));
    await HazardReport.init();
    fx = await makeFixtures();
  });

  it('serves dependent dropdown lookups and hides inactive locations', async () => {
    const b = await get(fx.studentA, '/api/v1/lookups/buildings');
    expect(b.body.data.map((x: { name: string }) => x.name)).toEqual(['Building One', 'Building Two']);
    const f = await get(fx.studentA, `/api/v1/lookups/buildings/${fx.building._id}/floors`);
    expect(f.body.data).toHaveLength(1);
    const r = await get(fx.studentA, `/api/v1/lookups/floors/${fx.floor._id}/rooms`);
    expect(r.body.data[0].name).toBe('Room 101');
    await Building.updateOne({ _id: fx.building._id }, { isActive: false });
    expect((await get(fx.studentA, `/api/v1/lookups/buildings/${fx.building._id}/floors`)).body.data).toEqual([]);
  });

  it('submits a report with photos, both timestamps, timezone, and unique reference numbers', async () => {
    const a = await submit(fx, fx.studentA);
    expect(a.status).toBe(201);
    expect(a.body.data.referenceNumber).toMatch(/^HZ-\d{4}-\d{6}$/);
    const b = await submit(fx, fx.studentB);
    expect(b.body.data.referenceNumber).not.toBe(a.body.data.referenceNumber);
    const doc = await HazardReport.findById(a.body.data.id);
    expect(doc!.photos).toHaveLength(2);
    expect(doc!.photos[0].url).toMatch(/^https:\/\/img\.test\//);
    expect(doc!.clientTimezone).toBe('Asia/Manila');
    expect(doc!.clientTimestamp).toBeTruthy();
    expect(Math.abs(doc!.serverTimestamp.getTime() - Date.now())).toBeLessThan(60_000);
    expect(String(doc!.reporterId)).toBe(String(fx.studentA._id));
    expect(await StatusHistory.countDocuments({ reportId: doc!._id, event: 'submitted' })).toBe(1);
  });

  it('rejects invalid location combinations before uploading anything', async () => {
    const res = await submit(fx, fx.studentA, { roomId: String(fx.room2._id) });
    expect(res.status).toBe(422);
    expect(uploaded).toHaveLength(0);
    expect(await HazardReport.countDocuments()).toBe(0);
  });

  it("keeps a student's reports private and out of the campus feed until published", async () => {
    const a = await submit(fx, fx.studentA);
    const id = a.body.data.id;
    expect((await get(fx.studentB, `/api/v1/reports/mine/${id}`)).status).toBe(404);
    expect((await get(fx.studentA, '/api/v1/reports/mine')).body.data).toHaveLength(1);
    expect((await get(fx.studentB, '/api/v1/reports/mine')).body.data).toHaveLength(0);
    expect((await get(fx.studentB, '/api/v1/hazards')).body.data).toHaveLength(0);
    expect((await get(fx.studentB, `/api/v1/hazards/${id}`)).status).toBe(404);
    const detail = await get(fx.studentA, `/api/v1/reports/mine/${id}`);
    expect(detail.body.data.report.internalNotes).toBeUndefined();
    expect(detail.body.data.responseActions).toBeUndefined();
  });

  it('runs the full lifecycle: review -> info request -> verify -> severity -> publish -> respond -> resolve -> close', async () => {
    const id = (await submit(fx, fx.studentA)).body.data.id;
    const base = `/api/v1/drrmo/reports/${id}`;

    expect((await post(fx.drrmo, `${base}/verify`)).status).toBe(422); // cannot skip review
    expect((await post(fx.drrmo, `${base}/review`)).body.data.report.status).toBe('under_review');
    expect((await post(fx.drrmo, `${base}/request-info`, { reason: 'Please add a closer photo' })).body.data.report.reviewOutcome).toBe('info_requested');

    const answered = await request(app).post(`/api/v1/reports/mine/${id}/info`).set(CSRF).set(as(fx.studentA)).field('message', 'Added a closer photo').attach('photos', PNG_BYTES, { filename: 'c.png', contentType: 'image/png' });
    expect(answered.status).toBe(200);
    expect(answered.body.data.report.reviewOutcome).toBe('none');
    expect(answered.body.data.report.photos).toHaveLength(3);

    expect((await post(fx.drrmo, `${base}/verify`)).body.data.report.status).toBe('verified');
    expect((await post(fx.drrmo, `${base}/publish`)).status).toBe(422); // severity required first
    expect((await patch(fx.drrmo, `${base}/severity`, { severity: 'high' })).body.data.report.severity).toBe('high');
    expect((await patch(fx.drrmo, `${base}/severity`, { severity: 'critical' })).status).toBe(400); // reason required
    expect((await patch(fx.drrmo, `${base}/severity`, { severity: 'critical', reason: 'Spark observed' })).status).toBe(200);
    expect(await SeverityHistory.countDocuments({ reportId: id })).toBe(2);

    const published = await post(fx.drrmo, `${base}/publish`);
    expect(published.body.data.report.publicationStatus).toBe('published');
    expect(published.body.data.report.safetyAdvisory).toBeTruthy();
    expect((await post(fx.drrmo, `${base}/publish`)).status).toBe(409);

    const feed = await get(fx.studentB, '/api/v1/hazards');
    expect(feed.body.data).toHaveLength(1);
    expect(JSON.stringify(feed.body)).not.toContain('alice');
    expect((await get(fx.studentB, `/api/v1/hazards/${id}`)).status).toBe(200);

    const resp = await request(app).post(`${base}/response-actions`).set(CSRF).set(as(fx.drrmo)).field('description', 'Isolated the circuit').field('responsibleUnitId', String(fx.unit._id)).attach('photos', PNG_BYTES, { filename: 'e.png', contentType: 'image/png' });
    expect(resp.status).toBe(201);
    expect(resp.body.data.responseActions).toHaveLength(1);

    expect((await patch(fx.drrmo, `${base}/status`, { status: 'in_progress', remarks: 'Crew dispatched' })).body.data.report.status).toBe('in_progress');
    expect((await post(fx.drrmo, `${base}/resolve`, {})).status).toBe(400); // remarks required
    expect((await post(fx.drrmo, `${base}/resolve`, { remarks: 'Wiring replaced and tested' })).body.data.report.status).toBe('resolved');
    expect((await get(fx.studentB, '/api/v1/hazards')).body.data[0].status).toBe('resolved');
    expect((await post(fx.drrmo, `${base}/close`)).body.data.report.status).toBe('closed');
    expect((await get(fx.studentB, '/api/v1/hazards')).body.data).toHaveLength(0);
    expect((await patch(fx.drrmo, `${base}/status`, { status: 'in_progress' })).status).toBe(422);

    const mine = await get(fx.studentA, `/api/v1/reports/mine/${id}`);
    const events = mine.body.data.timeline.map((t: { event?: string }) => t.event).filter(Boolean);
    expect(events).toEqual(expect.arrayContaining(['submitted', 'under_review', 'info_requested', 'info_provided', 'verified', 'published', 'in_progress', 'resolved', 'closed']));
    expect(JSON.stringify(mine.body.data.timeline)).not.toContain('drrmo@example.com');
    expect((await patch(fx.studentA, `${base}/status`, { status: 'closed' })).status).toBe(403);
  });

  it('rejects reports with a documented reason and keeps them (never deleted)', async () => {
    const id = (await submit(fx, fx.studentA)).body.data.id;
    const url = `/api/v1/drrmo/reports/${id}/reject`;
    expect((await post(fx.drrmo, url, {})).status).toBe(400);
    const res = await post(fx.drrmo, url, { reason: 'Duplicate of an existing report' });
    expect(res.body.data.report.status).toBe('closed');
    expect(res.body.data.report.reviewOutcome).toBe('rejected');
    const mine = await get(fx.studentA, `/api/v1/reports/mine/${id}`);
    expect(mine.body.data.report.reviewReason).toMatch(/Duplicate/);
    expect((await post(fx.drrmo, `/api/v1/drrmo/reports/${id}/verify`)).status).toBe(422);
    expect(await HazardReport.countDocuments()).toBe(1);
  });

  it('only one of two simultaneous verifications wins', async () => {
    const id = (await submit(fx, fx.studentA)).body.data.id;
    await post(fx.drrmo, `/api/v1/drrmo/reports/${id}/review`);
    const results = await Promise.all([post(fx.drrmo, `/api/v1/drrmo/reports/${id}/verify`), post(fx.admin, `/api/v1/drrmo/reports/${id}/verify`)]);
    const codes = results.map((r) => r.status).sort();
    expect(codes[0]).toBe(200);
    expect([409, 422]).toContain(codes[1]);
    expect(await StatusHistory.countDocuments({ reportId: id, event: 'verified' })).toBe(1);
  });

  it('filters, sorts, searches, and paginates (student and DRRMO views)', async () => {
    const mk = (title: string, severity: 'low' | 'high' | 'critical' | undefined, status: string, n: number) =>
      HazardReport.create({
        referenceNumber: `HZ-2026-9000${n}`, reporterId: n % 2 ? fx.studentA._id : fx.studentB._id, title, categoryId: fx.category._id, description: `${title} description`,
        buildingId: fx.building._id, floorId: fx.floor._id, roomId: fx.room._id, status, severity,
        severityRank: severity ? { low: 1, high: 3, critical: 4 }[severity] : 0, severityRankAsc: severity ? { low: 1, high: 3, critical: 4 }[severity] : 5,
        serverTimestamp: new Date(Date.now() - n * 3600_000),
      });
    await Promise.all([mk('Leaking pipe', 'low', 'submitted', 1), mk('Cracked wall', 'high', 'verified', 2), mk('Fallen tree', 'critical', 'in_progress', 3), mk('Wet floor', undefined, 'under_review', 4)]);

    const all = await get(fx.drrmo, '/api/v1/drrmo/reports?limit=2&page=2');
    expect(all.body.meta).toMatchObject({ page: 2, limit: 2, total: 4, totalPages: 2 });
    const bySeverity = await get(fx.drrmo, '/api/v1/drrmo/reports?sort=severity_desc');
    expect(bySeverity.body.data.map((r: { title: string }) => r.title).slice(0, 2)).toEqual(['Fallen tree', 'Cracked wall']);
    const lowest = await get(fx.drrmo, '/api/v1/drrmo/reports?sort=severity_asc');
    expect(lowest.body.data.at(-1).title).toBe('Wet floor'); // unrated sorts last
    expect((await get(fx.drrmo, '/api/v1/drrmo/reports?view=pending')).body.meta.total).toBe(2);
    expect((await get(fx.drrmo, '/api/v1/drrmo/reports?q=pipe')).body.data).toHaveLength(1);
    expect((await get(fx.drrmo, `/api/v1/drrmo/reports?reporterId=${fx.studentA._id}`)).body.meta.total).toBe(2);
    expect((await get(fx.drrmo, '/api/v1/drrmo/reports?severity=high&status=verified')).body.data).toHaveLength(1);
    expect((await get(fx.drrmo, `/api/v1/drrmo/reports?submittedFrom=${new Date(Date.now() - 2.5 * 3600_000).toISOString()}`)).body.meta.total).toBe(2);

    const mine = await get(fx.studentA, `/api/v1/reports/mine?reporterId=${fx.studentB._id}`); // cannot probe others via filters
    expect(mine.body.data.every((r: { title: string }) => ['Leaking pipe', 'Fallen tree'].includes(r.title))).toBe(true);
  });

  it('provides student dashboard statistics from real records', async () => {
    await submit(fx, fx.studentA); await submit(fx, fx.studentA);
    const res = await get(fx.studentA, '/api/v1/reports/dashboard');
    expect(res.body.data.counts).toMatchObject({ total: 2, submitted: 2, resolved: 0 });
    expect(res.body.data.recentReports).toHaveLength(2);
  });

  it('manages locations: DRRMO can, deletions are blocked when referenced, rooms inherit the floor building', async () => {
    const created = await post(fx.drrmo, '/api/v1/admin/rooms', { floorId: String(fx.floor._id), name: 'Room 102' });
    expect(created.status).toBe(201);
    expect(String(created.body.data.buildingId)).toBe(String(fx.building._id));
    await submit(fx, fx.studentA);
    const del = await request(app).delete(`/api/v1/admin/rooms/${fx.room._id}`).set(CSRF).set(as(fx.drrmo));
    expect(del.status).toBe(409);
    expect((await post(fx.admin, '/api/v1/admin/categories', { name: 'Fire' })).status).toBe(201);
  });
});
