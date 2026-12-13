import { Request, Response } from 'express';
import { FilterQuery } from 'mongoose';
import { User, UserAttrs } from '../models/User';
import { AuthorizedStudent } from '../models/AuthorizedStudent';
import { ApiError } from '../utils/ApiError';
import { escapeRegex, getPagination, ok, parse, requireObjectId } from '../utils/http';
import { serializeUser } from '../utils/serializers';
import {
  accountStatusSchema,
  rosterImportSchema,
  roleChangeSchema,
  userListQuerySchema,
  verificationDecisionSchema,
} from '../validators/admin';
import { logAudit } from '../services/audit';
import { hasPermission } from '../services/auth/permissions';
import { notifyAccountDecision } from '../services/notifications/service';
import { deleteAccount } from '../services/accountService';

async function activeAdminCountExcluding(userId: unknown) {
  return User.countDocuments({ role: 'admin', accountStatus: 'active', _id: { $ne: userId } });
}

export async function listUsers(req: Request, res: Response) {
  const actor = req.user!;
  const q = parse(userListQuerySchema, req.query);
  const { page, limit, skip } = getPagination(req.query as Record<string, unknown>, 15);

  const filter: FilterQuery<UserAttrs> = {};
  // DRRMO has *limited* user management: it may only see student accounts.
  if (!hasPermission(actor, 'user:manage')) filter.role = 'student';
  else if (q.role) filter.role = q.role;
  if (q.verificationStatus) filter.verificationStatus = q.verificationStatus;
  if (q.accountStatus) filter.accountStatus = q.accountStatus;
  if (q.q) {
    const rx = new RegExp(escapeRegex(q.q), 'i');
    filter.$or = [{ fullName: rx }, { email: rx }, { studentId: rx }];
  }

  const [items, total] = await Promise.all([
    User.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit),
    User.countDocuments(filter),
  ]);
  return ok(res, items.map(serializeUser), { page, limit, total, totalPages: Math.ceil(total / limit) });
}

export async function decideVerification(req: Request, res: Response) {
  const actor = req.user!;
  const target = await User.findById(requireObjectId(req.params.id, 'user id'));
  if (!target) throw ApiError.notFound('User not found');
  if (target.role !== 'student') throw ApiError.unprocessable('Only student accounts require ID verification');
  if (!target.studentId) throw ApiError.unprocessable('This student has not submitted a Student ID yet');
  if (target.accountStatus !== 'active') throw ApiError.unprocessable('This account is not active');
  // Only a pending account can be decided. A declined student must submit their Student ID again (which makes them pending).
  if (target.verificationStatus === 'verified') throw ApiError.unprocessable('This student is already approved');
  if (target.verificationStatus === 'rejected') throw ApiError.unprocessable('This student was already declined. They can submit their Student ID again to be reviewed.');

  const { action, note } = parse(verificationDecisionSchema, req.body);
  target.verificationStatus = action === 'approve' ? 'verified' : 'rejected';
  target.verificationNote = note || (action === 'approve' ? 'Approved by administrator' : undefined);
  target.verifiedAt = action === 'approve' ? new Date() : undefined;
  target.verifiedBy = action === 'approve' ? actor._id : undefined;
  await target.save();

  await logAudit(req, {
    action: action === 'approve' ? 'student.approved' : 'student.rejected',
    entityType: 'User',
    entityId: String(target._id),
    summary: `Student ${action === 'approve' ? 'approved' : 'rejected'}: ${target.email}`,
    metadata: { note },
  });
  await notifyAccountDecision(target, action === 'approve' ? 'approved' : 'rejected', note);
  return ok(res, serializeUser(target));
}

export async function changeRole(req: Request, res: Response) {
  const actor = req.user!;
  const target = await User.findById(requireObjectId(req.params.id, 'user id'));
  if (!target) throw ApiError.notFound('User not found');
  if (String(target._id) === String(actor._id)) throw ApiError.forbidden('You cannot change your own role');
  if (target.accountStatus === 'deleted') throw ApiError.unprocessable('This account was deleted');

  const { role, canSubmitReports } = parse(roleChangeSchema, req.body);
  if (target.role === 'admin' && role !== 'admin' && (await activeAdminCountExcluding(target._id)) < 1) {
    throw ApiError.unprocessable('Cannot remove the last active administrator');
  }

  const previousRole = target.role;
  target.role = role;
  if (role === 'student') {
    target.canSubmitReports = false;
    if (!target.studentId) target.verificationStatus = 'pending';
  } else {
    target.canSubmitReports = canSubmitReports ?? target.canSubmitReports;
    // Staff accounts do not go through student ID verification
    target.verificationStatus = 'verified';
    target.verifiedAt ??= new Date();
  }
  await target.save();

  await logAudit(req, {
    action: 'user.role_changed',
    entityType: 'User',
    entityId: String(target._id),
    summary: `Role changed ${previousRole} -> ${role} for ${target.email}`,
    metadata: { previousRole, role, canSubmitReports: target.canSubmitReports },
  });
  return ok(res, serializeUser(target));
}

export async function changeAccountStatus(req: Request, res: Response) {
  const actor = req.user!;
  const target = await User.findById(requireObjectId(req.params.id, 'user id'));
  if (!target) throw ApiError.notFound('User not found');
  if (String(target._id) === String(actor._id)) throw ApiError.forbidden('You cannot change your own account status');
  if (target.accountStatus === 'deleted') throw ApiError.unprocessable('This account was deleted');

  const { accountStatus } = parse(accountStatusSchema, req.body);
  if (
    target.role === 'admin' &&
    accountStatus !== 'active' &&
    (await activeAdminCountExcluding(target._id)) < 1
  ) {
    throw ApiError.unprocessable('Cannot disable the last active administrator');
  }
  const previous = target.accountStatus;
  target.accountStatus = accountStatus;
  await target.save();

  await logAudit(req, {
    action: 'user.status_changed',
    entityType: 'User',
    entityId: String(target._id),
    summary: `Account ${previous} -> ${accountStatus} for ${target.email}`,
  });
  return ok(res, serializeUser(target));
}

export async function deleteUser(req: Request, res: Response) {
  const actor = req.user!;
  const target = await User.findById(requireObjectId(req.params.id, 'user id'));
  if (!target) throw ApiError.notFound('User not found');
  if (String(target._id) === String(actor._id)) throw ApiError.forbidden('You cannot delete your own account');
  if (target.accountStatus === 'deleted') throw ApiError.conflict('This account is already deleted');
  if (target.role === 'admin' && target.accountStatus === 'active' && (await activeAdminCountExcluding(target._id)) < 1) {
    throw ApiError.unprocessable('Cannot delete the last active administrator');
  }
  const label = `${target.fullName} (${target.email}, ${target.role})`;
  await deleteAccount(target, actor._id);
  await logAudit(req, { action: 'user.deleted', entityType: 'User', entityId: String(target._id), summary: `Account deleted: ${label}` });
  return ok(res, serializeUser((await User.findById(target._id))!));
}

/** Imports/updates the authorized roster and auto-verifies pending students that match it. */
export async function importRoster(req: Request, res: Response) {
  const { students } = parse(rosterImportSchema, req.body);

  const result = await AuthorizedStudent.bulkWrite(
    students.map((s) => ({
      updateOne: {
        filter: { studentId: s.studentId },
        update: { $set: { ...s, email: s.email?.toLowerCase(), active: true } },
        upsert: true,
      },
    })),
  );

  let autoVerified = 0;
  const pending = await User.find({
    role: 'student',
    verificationStatus: { $ne: 'verified' },
    studentId: { $in: students.map((s) => s.studentId) },
  });
  const byId = new Map(students.map((s) => [s.studentId, s]));
  for (const u of pending) {
    const entry = byId.get(u.studentId!);
    if (!entry) continue;
    if (entry.email && entry.email.toLowerCase() !== u.email) continue;
    u.verificationStatus = 'verified';
    u.verifiedAt = new Date();
    u.verificationNote = 'Automatically verified against the authorized student roster';
    await u.save();
    await notifyAccountDecision(u, 'approved');
    autoVerified += 1;
  }

  await logAudit(req, {
    action: 'roster.imported',
    entityType: 'AuthorizedStudent',
    summary: `Roster import: ${students.length} rows, ${autoVerified} pending students auto-verified`,
    metadata: { upserted: result.upsertedCount, modified: result.modifiedCount, autoVerified },
  });
  return ok(res, { received: students.length, upserted: result.upsertedCount, modified: result.modifiedCount, autoVerified });
}
