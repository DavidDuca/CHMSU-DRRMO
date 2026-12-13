import type { User } from '../types/api';

/**
 * One status per account, as shown to administrators:
 *  Pending (not verified yet) · Declined · Active · Suspended · Deactivated · Deleted
 */
export type UserStatusKey = 'pending' | 'declined' | 'active' | 'suspended' | 'deactivated' | 'deleted';

export const USER_STATUS_LABEL: Record<UserStatusKey, string> = {
  pending: 'Pending',
  declined: 'Declined',
  active: 'Active',
  suspended: 'Suspended',
  deactivated: 'Deactivated',
  deleted: 'Deleted',
};

type StatusFields = Pick<User, 'accountStatus' | 'verificationStatus'>;

export function userStatus(u: StatusFields): UserStatusKey {
  if (u.accountStatus !== 'active') return u.accountStatus; // suspended, deactivated or deleted wins over everything else
  if (u.verificationStatus === 'pending') return 'pending';
  if (u.verificationStatus === 'rejected') return 'declined';
  return 'active';
}

/** Query parameters for the Status filter of the user list. */
export function statusFilterParams(key: string): { verificationStatus?: string; accountStatus?: string } {
  switch (key) {
    case 'pending': return { verificationStatus: 'pending', accountStatus: 'active' };
    case 'declined': return { verificationStatus: 'rejected', accountStatus: 'active' };
    case 'active': return { verificationStatus: 'verified', accountStatus: 'active' };
    case 'suspended': case 'deactivated': case 'deleted': return { accountStatus: key };
    default: return {};
  }
}

/** Approve / Decline are offered ONLY while a student is waiting for a decision. */
export function canDecide(u: Pick<User, 'role' | 'studentId' | 'accountStatus' | 'verificationStatus'>): boolean {
  return u.role === 'student' && !!u.studentId && u.accountStatus === 'active' && u.verificationStatus === 'pending';
}

/** "Manage" (role, status, delete) is offered only for approved accounts, never for pending, declined or deleted ones. */
export function canManage(u: Pick<User, 'id' | 'accountStatus' | 'verificationStatus'>, currentUserId?: string): boolean {
  return u.verificationStatus === 'verified' && u.accountStatus !== 'deleted' && u.id !== currentUserId;
}
