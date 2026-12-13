import { AuditLog } from '../models/AuditLog';
import { AuthorizedStudent } from '../models/AuthorizedStudent';
import { Notification } from '../models/Notification';
import { User } from '../models/User';
import { logAudit } from './audit';

export type AnonymizeResult = { ok: true; id: string; notificationsDeleted: number } | { ok: false; reason: string };

/**
 * Honors a data-subject erasure/blocking request. The person's identifying data is removed or replaced and the
 * account is deactivated, while the hazard reports they filed stay as institutional safety records (their
 * reporter name now reads "Deleted user"). Removed: name, email, Google id, profile picture, Student ID,
 * their notification history, and their roster entry. Audit-log rows keep the action but lose the actor's email.
 */
export async function anonymizeUser(rawEmail: string): Promise<AnonymizeResult> {
  const email = rawEmail.trim().toLowerCase();
  // A deleted account no longer has its real email: it is found through the snapshot kept at deletion
  const user = await User.findOne({ $or: [{ email }, { 'deletedSnapshot.email': email }] });
  if (!user) return { ok: false, reason: `No account found for ${email}.` };
  if (user.role === 'admin' && user.accountStatus === 'active') {
    const others = await User.countDocuments({ role: 'admin', accountStatus: 'active', _id: { $ne: user._id } });
    if (others < 1) return { ok: false, reason: 'This is the last active administrator. Make another administrator first.' };
  }
  const id = String(user._id);
  const placeholder = `deleted-${id}@anonymized.invalid`;
  const studentId = user.studentId ?? user.deletedSnapshot?.studentId ?? undefined;

  await User.updateOne(
    { _id: user._id },
    {
      $set: { fullName: 'Deleted user', email: placeholder, googleId: `deleted:${id}`, accountStatus: user.accountStatus === 'deleted' ? 'deleted' : 'deactivated', canSubmitReports: false },
      $unset: { profileImage: '', studentId: '', verificationNote: '', deletedSnapshot: '' },
    },
  );
  const notifications = await Notification.deleteMany({ recipientId: user._id });
  await AuditLog.updateMany({ actorId: user._id }, { $set: { actorEmail: placeholder } });
  if (studentId) await AuthorizedStudent.deleteOne({ studentId });
  await logAudit(null, { action: 'user.anonymized', entityType: 'User', entityId: id, summary: `User ${id} anonymized on request` }, { email: 'system@cli', role: 'system' });
  return { ok: true, id, notificationsDeleted: notifications.deletedCount };
}
