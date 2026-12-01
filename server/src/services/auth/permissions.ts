import { Permission, ROLE_PERMISSIONS } from '../../config/constants';
import type { UserDoc } from '../../models/User';

type Actor = Pick<UserDoc, 'role'>;

export function hasPermission(user: Actor, permission: Permission): boolean {
  return ROLE_PERMISSIONS[user.role]?.includes(permission) ?? false;
}

/** Students must be verified; DRRMO/admin only when explicitly authorized (spec section 8). */
export function canSubmitReport(user: Pick<UserDoc, 'role' | 'verificationStatus' | 'canSubmitReports'>): boolean {
  if (user.role === 'student') return user.verificationStatus === 'verified';
  return user.canSubmitReports === true;
}
