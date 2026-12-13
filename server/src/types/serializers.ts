import { ROLE_PERMISSIONS } from '../config/constants';
import type { UserDoc } from '../models/User';

export function serializeUser(u: UserDoc) {
  return {
    id: String(u._id),
    fullName: u.fullName,
    email: u.email,
    profileImage: u.profileImage ?? null,
    studentId: u.studentId ?? null,
    role: u.role,
    verificationStatus: u.verificationStatus,
    verificationNote: u.verificationNote ?? null,
    accountStatus: u.accountStatus,
    canSubmitReports: u.canSubmitReports,
    permissions: ROLE_PERMISSIONS[u.role],
    lastLogin: u.lastLogin ?? null,
    deletedInfo: u.deletedSnapshot ? { email: u.deletedSnapshot.email ?? null, studentId: u.deletedSnapshot.studentId ?? null, deletedAt: u.deletedSnapshot.deletedAt ?? null } : null,
    createdAt: (u as unknown as { createdAt?: Date }).createdAt ?? null,
  };
}
