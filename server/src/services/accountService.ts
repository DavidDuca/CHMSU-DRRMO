import { Notification } from '../models/Notification';
import { User, UserDoc } from '../models/User';

/**
 * Deletes an account in a way that keeps the admin list honest and lets the person come back:
 *  - the account stays in the list with status "Deleted" (name, former email and Student ID kept in `deletedSnapshot`)
 *  - email, Google id and Student ID are released, so signing in again with the same Google account and the same
 *    Student ID creates a brand-new account that is "Pending" like any new registration
 *  - the account can no longer sign in, and its queued emails are cancelled
 *  - the hazard reports it filed are kept (they are safety records)
 * For a permanent removal of personal data on request, use `npm run anonymize-user`.
 */
export async function deleteAccount(target: UserDoc, deletedBy: unknown): Promise<void> {
  const id = String(target._id);
  await User.updateOne(
    { _id: target._id },
    {
      $set: {
        accountStatus: 'deleted',
        email: `deleted-${id}@deleted.invalid`,
        googleId: `deleted:${id}`,
        canSubmitReports: false,
        deletedSnapshot: { fullName: target.fullName, email: target.email, studentId: target.studentId, role: target.role, deletedAt: new Date(), deletedBy },
      },
      $unset: { profileImage: '', studentId: '' },
    },
  );
  await Notification.updateMany({ recipientId: target._id, status: 'pending' }, { $set: { status: 'cancelled', lastError: 'Account deleted' } });
}
