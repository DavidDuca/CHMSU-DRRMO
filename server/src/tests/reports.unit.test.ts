import { afterEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { createApp } from '../app';
import { User } from '../models/User';
import { STATUS_TRANSITIONS, REPORT_STATUSES } from '../config/constants';
import { detectImageType } from '../utils/imageValidation';
import { buildReportFilter, sortFor } from '../services/reportQuery';
import { serializePublic } from '../services/reportSerializers';
import { reportListQuerySchema, createReportSchema } from '../validators/report';
import { CSRF, JPEG_BYTES, PNG_BYTES, WEBP_BYTES, fakeUser, sessionCookie } from './helpers';

const app = createApp();
const ID = '507f1f77bcf86cd799439011';
const OID = '507f1f77bcf86cd799439012';
const asUser = (o: Record<string, unknown> = {}) => vi.spyOn(User, 'findById').mockResolvedValue(fakeUser(o) as never);
afterEach(() => vi.restoreAllMocks());

const validFields = { title: 'Broken ceiling panel', categoryId: OID, description: 'A ceiling panel is hanging loose.', buildingId: OID, floorId: OID, roomId: OID };
function submit(fields: Record<string, string>, files: { buf: Buffer; name: string; type: string }[]) {
  let r = request(app).post('/api/v1/reports').set(CSRF).set('Cookie', sessionCookie(ID));
  for (const [k, v] of Object.entries(fields)) r = r.field(k, v);
  for (const f of files) r = r.attach('photos', f.buf, { filename: f.name, contentType: f.type });
  return r;
}

describe('image validation', () => {
  it('detects real image types from magic bytes', () => {
    expect(detectImageType(PNG_BYTES)).toBe('png');
    expect(detectImageType(JPEG_BYTES)).toBe('jpeg');
    expect(detectImageType(WEBP_BYTES)).toBe('webp');
    expect(detectImageType(Buffer.from('<script>alert(1)</script>'))).toBeNull();
    expect(detectImageType(Buffer.alloc(0))).toBeNull();
  });
});

describe('report submission validation', () => {
  it('requires at least one photo', async () => {
    asUser();
    const res = await submit(validFields, []);
    expect(res.status).toBe(400);
    expect(res.body.error.message).toMatch(/at least one photo/i);
  });
  it('rejects non-image MIME types', async () => {
    asUser();
    const res = await submit(validFields, [{ buf: Buffer.from('hello'), name: 'a.txt', type: 'text/plain' }]);
    expect(res.status).toBe(400);
    expect(res.body.error.message).toMatch(/JPEG, PNG, or WebP/);
  });
  it('rejects a file that claims to be an image but is not (spoofed extension/MIME)', async () => {
    asUser();
    const res = await submit(validFields, [{ buf: Buffer.from('<?php echo 1; ?>'), name: 'evil.jpg', type: 'image/jpeg' }]);
    expect(res.status).toBe(400);
    expect(res.body.error.message).toMatch(/not a valid/i);
  });
  it('rejects more photos than the configured limit', async () => {
    asUser();
    const files = Array.from({ length: 6 }, (_, i) => ({ buf: PNG_BYTES, name: `p${i}.png`, type: 'image/png' }));
    const res = await submit(validFields, files);
    expect(res.status).toBe(400);
  });
  it('rejects missing required fields', async () => {
    asUser();
    const res = await submit({ ...validFields, title: '' }, [{ buf: PNG_BYTES, name: 'a.png', type: 'image/png' }]);
    expect(res.status).toBe(400);
    expect(res.body.error.details.fieldErrors.title).toBeTruthy();
  });
  it('rejects malformed location ids and invalid timezones', async () => {
    asUser();
    const res = await submit({ ...validFields, roomId: 'not-an-id', clientTimezone: 'Mars/Phobos' }, [{ buf: PNG_BYTES, name: 'a.png', type: 'image/png' }]);
    expect(res.status).toBe(400);
    expect(Object.keys(res.body.error.details.fieldErrors)).toEqual(expect.arrayContaining(['roomId', 'clientTimezone']));
  });
  it('uses friendly messages for missing and too-short fields (guards against schema-library upgrades silently changing them)', () => {
    const r = createReportSchema.safeParse({});
    expect(r.success).toBe(false);
    if (!r.success) {
      const f = r.error.flatten().fieldErrors;
      expect(f.title).toEqual(['Hazard title is required']);
      expect(f.description).toEqual(['Description is required']);
    }
    const short = createReportSchema.safeParse({ ...validFields, title: 'abc' });
    expect(short.success ? [] : short.error.flatten().fieldErrors.title).toEqual(['Hazard title must be at least 5 characters']);
  });
  it('strips HTML from free text', () => {
    const parsed = createReportSchema.parse({ ...validFields, title: 'Loose <b>panel</b><script>x()</script> here' });
    expect(parsed.title).not.toMatch(/[<>]/);
  });
  it('blocks unverified students from submitting', async () => {
    asUser({ verificationStatus: 'pending' });
    const res = await submit(validFields, [{ buf: PNG_BYTES, name: 'a.png', type: 'image/png' }]);
    expect(res.status).toBe(403);
  });
});

describe('permissions on report endpoints', () => {
  const call = (method: 'get' | 'post' | 'patch', url: string) => {
    const r = request(app)[method](url).set('Cookie', sessionCookie(ID));
    return method === 'get' ? r : r.set(CSRF).send({});
  };
  it('unauthenticated requests get 401', async () => {
    expect((await request(app).get('/api/v1/reports/mine')).status).toBe(401);
    expect((await request(app).get('/api/v1/hazards')).status).toBe(401);
  });
  it.each([
    ['get', '/api/v1/drrmo/reports'],
    ['get', `/api/v1/drrmo/reports/${OID}`],
    ['post', `/api/v1/drrmo/reports/${OID}/verify`],
    ['post', `/api/v1/drrmo/reports/${OID}/reject`],
    ['post', `/api/v1/drrmo/reports/${OID}/publish`],
    ['patch', `/api/v1/drrmo/reports/${OID}/status`],
    ['patch', `/api/v1/drrmo/reports/${OID}/severity`],
    ['post', `/api/v1/drrmo/reports/${OID}/response-actions`],
    ['post', `/api/v1/drrmo/reports/${OID}/close`],
  ] as const)('students cannot use %s %s', async (method, url) => {
    asUser();
    const res = await call(method, url);
    expect(res.status).toBe(403);
  });
  it.each([
    ['post', '/api/v1/admin/buildings'],
    ['post', '/api/v1/admin/categories'],
    ['post', '/api/v1/admin/units'],
  ] as const)('students cannot manage catalog via %s %s', async (method, url) => {
    asUser();
    expect((await call(method, url)).status).toBe(403);
  });
  it('DRRMO cannot manage categories or responsible units (admin-only)', async () => {
    asUser({ role: 'drrmo' });
    expect((await call('post', '/api/v1/admin/categories')).status).toBe(403);
    expect((await call('post', '/api/v1/admin/units')).status).toBe(403);
  });
  it('responsible-unit lookup is staff-only', async () => {
    asUser();
    expect((await request(app).get('/api/v1/lookups/units').set('Cookie', sessionCookie(ID))).status).toBe(403);
  });
});

describe('status workflow rules', () => {
  it('has a terminal Closed state and no shortcuts past review', () => {
    expect(STATUS_TRANSITIONS.closed).toEqual([]);
    expect(STATUS_TRANSITIONS.submitted).toEqual(['under_review']);
    expect(STATUS_TRANSITIONS.submitted).not.toContain('verified');
    expect(STATUS_TRANSITIONS.under_review).not.toContain('resolved');
    expect(STATUS_TRANSITIONS.verified).not.toContain('closed');
    for (const s of REPORT_STATUSES) expect(STATUS_TRANSITIONS[s]).toBeDefined();
  });
});

describe('search and filtering', () => {
  it('parses blank params, date ranges (inclusive end of day) and rejects bad values', () => {
    const q = reportListQuerySchema.parse({ q: '', status: '', submittedFrom: '2026-11-01', submittedTo: '2026-11-28' });
    expect(q.q).toBeUndefined();
    expect(q.status).toBeUndefined();
    expect(q.submittedFrom?.toISOString()).toBe('2026-11-01T00:00:00.000Z');
    expect(q.submittedTo?.toISOString()).toBe('2026-11-28T23:59:59.999Z');
    expect(reportListQuerySchema.safeParse({ status: 'deleted' }).success).toBe(false);
    expect(reportListQuerySchema.safeParse({ buildingId: 'xyz' }).success).toBe(false);
  });
  it('builds scoped filters and escapes regex in keyword search', () => {
    const q = reportListQuerySchema.parse({ severity: 'high', status: 'verified', q: 'a.b(c' });
    const f: any = buildReportFilter(q, { reporterId: ID });
    const flat = JSON.stringify(f);
    expect(flat).toContain('"reporterId"');
    expect(flat).toContain('"severity":"high"');
    const rx = f.$and.at(-1).$or[0].title as RegExp;
    expect(rx.test('xa.b(cx')).toBe(true);
    expect(rx.test('aXb(c')).toBe(false); // the dot is literal, not a wildcard
  });
  it('view presets map to status sets, and an explicit status overrides the view', () => {
    const viaView: any = buildReportFilter(reportListQuerySchema.parse({ view: 'pending' }));
    expect(JSON.stringify(viaView)).toContain('submitted');
    const override: any = buildReportFilter(reportListQuerySchema.parse({ view: 'pending', status: 'resolved' }));
    expect(JSON.stringify(override)).not.toContain('under_review');
  });
  it('supports all required sorts', () => {
    expect(sortFor('newest')).toMatchObject({ serverTimestamp: -1 });
    expect(sortFor('oldest')).toMatchObject({ serverTimestamp: 1 });
    expect(sortFor('severity_desc')).toMatchObject({ severityRank: -1 });
    expect(sortFor('severity_asc')).toMatchObject({ severityRankAsc: 1 });
    expect(sortFor('updated')).toMatchObject({ updatedAt: -1 });
    expect(sortFor('nonsense')).toEqual(sortFor('newest'));
  });
});

describe('Campus Hazards privacy', () => {
  it('the public serializer never exposes reporter, photos, or internal data', () => {
    const out = serializePublic({
      _id: OID, referenceNumber: 'HZ-2026-000001', title: 't', description: 'd', severity: 'high', status: 'verified',
      reporterId: { fullName: 'Secret Student', email: 's@example.com' }, photos: [{ url: 'http://x' }],
      internalNotes: 'private', responsibleUnitId: { name: 'Unit' }, reviewReason: 'private', safetyAdvisory: 'Stay away',
    });
    const json = JSON.stringify(out);
    for (const leak of ['Secret Student', 's@example.com', 'http://x', 'private', 'reporter', 'photos', 'internalNotes']) {
      expect(json).not.toContain(leak);
    }
    expect(out.safetyAdvisory).toBe('Stay away');
  });
});
