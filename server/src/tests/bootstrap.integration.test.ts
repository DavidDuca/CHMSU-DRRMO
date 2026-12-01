import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import mongoose from 'mongoose';
import { connectDb, disconnectDb } from '../config/db';
import { AuditLog, User } from '../models';
import { promoteToAdmin } from '../services/adminBootstrap';

describe.skipIf(process.env.RUN_DB_TESTS !== 'true')('create-admin recovery (database)', () => {
  beforeAll(async () => { await connectDb(); });
  afterAll(async () => { await mongoose.connection.dropDatabase(); await disconnectDb(); });
  beforeEach(async () => { await Promise.all([User.deleteMany({}), AuditLog.deleteMany({})]); });

  it('promotes an existing, even suspended or unverified, account to an active verified administrator and audits it', async () => {
    await User.create({ googleId: 'g1', fullName: 'Ana', email: 'ana@example.com', role: 'student', verificationStatus: 'pending', accountStatus: 'suspended' });
    const r = await promoteToAdmin('  ANA@Example.com ');
    expect(r).toEqual({ ok: true, email: 'ana@example.com', alreadyAdmin: false });
    expect(await User.findOne({ email: 'ana@example.com' })).toMatchObject({ role: 'admin', verificationStatus: 'verified', accountStatus: 'active' });
    expect(await AuditLog.countDocuments({ action: 'user.promoted_to_admin' })).toBe(1);
  });
  it('is idempotent for an existing administrator', async () => {
    await User.create({ googleId: 'g2', fullName: 'Ada', email: 'ada@example.com', role: 'admin', verificationStatus: 'verified' });
    expect(await promoteToAdmin('ada@example.com')).toMatchObject({ ok: true, alreadyAdmin: true });
    expect(await AuditLog.countDocuments()).toBe(0);
  });
  it('explains what to do when the account does not exist or the email is invalid', async () => {
    const missing = await promoteToAdmin('nobody@example.com');
    expect(missing.ok).toBe(false);
    expect(missing.ok ? '' : missing.reason).toMatch(/sign in with Google once|BOOTSTRAP_ADMIN_EMAILS/);
    expect((await promoteToAdmin('not-an-email')).ok).toBe(false);
  });
});
