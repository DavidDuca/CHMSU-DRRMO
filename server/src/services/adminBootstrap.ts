import { User } from '../models/User';
import { logAudit } from './audit';

export type PromoteResult = { ok: true; email: string; alreadyAdmin: boolean } | { ok: false; reason: string };

/**
 * Makes an existing account a System Administrator (verified and active). Used by `npm run create-admin`
 * for recovery when no administrator can sign in. The person must have signed in with Google once so the
 * account exists; otherwise use BOOTSTRAP_ADMIN_EMAILS before their first sign-in.
 */
export async function promoteToAdmin(rawEmail: string): Promise<PromoteResult> {
  const email = rawEmail.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { ok: false, reason: `"${rawEmail}" is not a valid email address.` };
  const user = await User.findOne({ email });
  if (!user) return { ok: false, reason: `No account for ${email}. Ask them to sign in with Google once first, or list them in BOOTSTRAP_ADMIN_EMAILS before their first sign-in.` };
  const alreadyAdmin = user.role === 'admin' && user.verificationStatus === 'verified' && user.accountStatus === 'active';
  if (!alreadyAdmin) {
    user.role = 'admin';
    user.verificationStatus = 'verified';
    user.verifiedAt ??= new Date();
    user.accountStatus = 'active';
    await user.save();
    await logAudit(null, { action: 'user.promoted_to_admin', entityType: 'User', entityId: String(user._id), summary: `${email} made System Administrator from the command line` }, { email: 'system@cli', role: 'system' });
  }
  return { ok: true, email, alreadyAdmin };
}
