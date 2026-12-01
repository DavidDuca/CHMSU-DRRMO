import { signSession } from '../services/auth/session';
import { env } from '../config/env';

export const CSRF = { 'X-Requested-With': 'XMLHttpRequest' };
export const sessionCookie = (userId: string) => `${env.COOKIE_NAME}=${signSession(userId)}`;

export function fakeUser(overrides: Record<string, unknown> = {}) {
  return {
    _id: '507f1f77bcf86cd799439011',
    role: 'student',
    verificationStatus: 'verified',
    accountStatus: 'active',
    canSubmitReports: false,
    email: 'student@example.com',
    fullName: 'Test Student',
    ...overrides,
  };
}

// 1x1 PNG, a minimal valid JPEG header, and a minimal WebP header (enough for signature checks)
export const PNG_BYTES = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);
export const JPEG_BYTES = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(32)]);
export const WEBP_BYTES = Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WEBP'), Buffer.alloc(8)]);
