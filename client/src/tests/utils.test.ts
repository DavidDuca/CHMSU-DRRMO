import { describe, expect, it } from 'vitest';
import { parseRoster } from '../utils/roster';
import { formatBytes, formatHours, locationText, timeAgo, toAppPath } from '../utils/format';
import { validateImages } from '../components/ImageUploader';
import { describe as describeTimeline } from '../components/Timeline';
import { ApiClientError, toApiError, clean } from '../services/api';

const rules = { maxFiles: 3, maxSizeMb: 1, allowedTypes: ['image/jpeg', 'image/png', 'image/webp'] };
const file = (name: string, type: string, size = 100, lastModified = 1) => new File([new Uint8Array(size)], name, { type, lastModified });

describe('image validation', () => {
  it('accepts allowed images', () => {
    const r = validateImages([], [file('a.png', 'image/png'), file('b.jpg', 'image/jpeg')], rules);
    expect(r.accepted).toHaveLength(2);
    expect(r.errors).toEqual([]);
  });
  it('rejects wrong types, oversize files, and duplicates with clear messages', () => {
    const a = file('a.png', 'image/png');
    const r = validateImages([a], [file('doc.pdf', 'application/pdf'), file('big.png', 'image/png', 2 * 1024 * 1024), file('a.png', 'image/png')], rules);
    expect(r.accepted).toHaveLength(0);
    expect(r.errors.join(' ')).toMatch(/not a supported image/);
    expect(r.errors.join(' ')).toMatch(/limit is 1 MB/);
    expect(r.errors.join(' ')).toMatch(/already added/);
  });
  it('enforces the maximum number of photos', () => {
    const existing = [file('1.png', 'image/png', 10, 1), file('2.png', 'image/png', 10, 2)];
    const r = validateImages(existing, [file('3.png', 'image/png', 10, 3), file('4.png', 'image/png', 10, 4)], rules);
    expect(r.accepted).toHaveLength(1);
    expect(r.errors).toEqual(['You can attach at most 3 photos.']);
  });
});

describe('roster parsing', () => {
  it('parses ids, optional email and name, skips a header, and normalizes case', () => {
    const r = parseRoster('studentId,email,name\n2023-0001, juan@example.com, Juan Dela Cruz\nab-1002\n\n');
    expect(r.errors).toEqual([]);
    expect(r.rows).toEqual([{ studentId: '2023-0001', email: 'juan@example.com', fullName: 'Juan Dela Cruz' }, { studentId: 'AB-1002' }]);
  });
  it('reports bad ids, bad emails, and duplicates instead of dropping them silently', () => {
    const r = parseRoster('12\n2023-0001,not-an-email\n2023-0002\n2023-0002');
    expect(r.rows).toEqual([{ studentId: '2023-0002' }]);
    expect(r.errors).toHaveLength(3);
    expect(r.errors[0]).toMatch(/Line 1/);
    expect(r.errors[2]).toMatch(/duplicate/);
  });
});

describe('formatting helpers', () => {
  it('converts absolute notification links to in-app paths', () => {
    expect(toAppPath('https://app.example.edu/student/reports/abc?x=1')).toBe('/student/reports/abc?x=1');
    expect(toAppPath(null)).toBeNull();
  });
  it('formats hours, bytes, locations and relative time', () => {
    expect(formatHours(0.5)).toBe('30 min');
    expect(formatHours(30)).toBe('30.0 hr');
    expect(formatHours(72)).toBe('3.0 days');
    expect(formatHours(null)).toBe('—');
    expect(formatBytes(2048)).toBe('2 KB');
    expect(formatBytes(3 * 1024 * 1024)).toBe('3.0 MB');
    expect(locationText({ building: { name: 'B1' }, floor: { name: '2F' }, room: null })).toBe('B1 › 2F');
    expect(timeAgo(new Date())).toBe('just now');
  });
});

describe('timeline wording', () => {
  it('describes status events and severity changes in plain language', () => {
    expect(describeTimeline({ type: 'status', at: '', event: 'info_requested', remarks: null, by: null }).title).toBe('More information requested');
    expect(describeTimeline({ type: 'status', at: '', status: 'closed', remarks: null, by: null }).title).toBe('Closed');
    expect(describeTimeline({ type: 'severity', at: '', severity: 'critical', previousSeverity: 'low', remarks: null, by: null }).title).toBe('Severity changed from Low to Critical');
    expect(describeTimeline({ type: 'severity', at: '', severity: 'high', previousSeverity: null, remarks: null, by: null }).title).toBe('Severity set to High');
  });
});

describe('API error normalization', () => {
  const axiosErr = (response?: object, code?: string) => ({ isAxiosError: true, code, response });
  it('maps server error envelopes', () => {
    const e = toApiError(axiosErr({ status: 422, data: { error: { code: 'UNPROCESSABLE', message: 'Invalid location' } } }));
    expect(e).toBeInstanceOf(ApiClientError);
    expect([e.status, e.code, e.message]).toEqual([422, 'UNPROCESSABLE', 'Invalid location']);
  });
  it('gives friendly messages for network failures and timeouts', () => {
    expect(toApiError(axiosErr(undefined)).message).toMatch(/Cannot reach the server/);
    expect(toApiError(axiosErr(undefined, 'ECONNABORTED')).code).toBe('TIMEOUT');
  });
  it('exposes zod field errors from the server', () => {
    const e = toApiError(axiosErr({ status: 400, data: { error: { code: 'BAD_REQUEST', message: 'Validation failed', details: { fieldErrors: { title: ['Too short'] } } } } }));
    expect(e.fieldErrors).toEqual({ title: 'Too short' });
  });
  it('drops empty query params', () => {
    expect(clean({ a: '', b: undefined, c: 'x', d: null, e: 0 })).toEqual({ c: 'x', e: 0 });
  });
});

import { resolveApiBase } from '../services/api';
describe('API base URL resolution', () => {
  it('supports an absolute API URL, same-origin proxy mode ("/"), and a dev-only localhost default', () => {
    expect(resolveApiBase('https://api.example.edu.ph/', false)).toBe('https://api.example.edu.ph');
    expect(resolveApiBase('/', false)).toBe(''); // same origin: requests go to /api/v1/...
    expect(resolveApiBase(undefined, true)).toBe('http://localhost:4000');
    expect(resolveApiBase(undefined, false)).toBe(''); // never silently points a production build at localhost
  });
});
