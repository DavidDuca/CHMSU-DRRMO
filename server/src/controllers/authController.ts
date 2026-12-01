import { Request, Response } from 'express';
import { env } from '../config/env';
import { User } from '../models/User';
import { ApiError } from '../utils/ApiError';
import { ok, parse } from '../utils/http';
import { serializeUser } from '../utils/serializers';
import { googleLoginSchema, studentIdSchema } from '../validators/auth';
import { getGoogleVerifier, GoogleIdentity } from '../services/auth/googleVerifier';
import { clearSessionCookie, setSessionCookie, signSession } from '../services/auth/session';
import { evaluateRoster } from '../services/auth/studentVerification';
import { logAudit } from '../services/audit';

export async function googleLogin(req: Request, res: Response) {
  const { credential } = parse(googleLoginSchema, req.body);

  let identity: GoogleIdentity;
  try {
    identity = await getGoogleVerifier()(credential);
  } catch {
    throw ApiError.unauthorized('Invalid Google credential');
  }
  if (!identity.emailVerified) throw ApiError.unauthorized('Your Google email address is not verified');

  const email = identity.email.toLowerCase();
  if (env.ALLOWED_EMAIL_DOMAINS.length > 0) {
    const domain = email.split('@')[1];
    if (!env.ALLOWED_EMAIL_DOMAINS.map((d) => d.toLowerCase()).includes(domain)) {
      throw new ApiError(403, 'Please sign in with an authorized institutional Google account.', 'EMAIL_DOMAIN_NOT_ALLOWED');
    }
  }

  let user = await User.findOne({ googleId: identity.googleId });
  let isNew = false;

  if (!user) {
    if (await User.exists({ email })) {
      throw ApiError.conflict(
        'An account with this email already exists under a different Google identity. Please contact the administrator.',
      );
    }
    const bootstrapAdmin = env.BOOTSTRAP_ADMIN_EMAILS.map((e) => e.toLowerCase()).includes(email);
    user = await User.create({
      googleId: identity.googleId,
      fullName: identity.fullName,
      email,
      profileImage: identity.picture,
      role: bootstrapAdmin ? 'admin' : 'student',
      verificationStatus: bootstrapAdmin ? 'verified' : 'pending',
      verifiedAt: bootstrapAdmin ? new Date() : undefined,
    });
    isNew = true;
  }

  if (user.accountStatus !== 'active') {
    throw new ApiError(403, 'This account has been disabled. Contact the administrator.', 'ACCOUNT_DISABLED');
  }

  user.fullName = identity.fullName || user.fullName;
  if (identity.picture) user.profileImage = identity.picture;
  user.lastLogin = new Date();
  await user.save();

  setSessionCookie(res, signSession(String(user._id)));
  req.user = user;
  await logAudit(req, {
    action: isNew ? 'auth.register' : 'auth.login',
    entityType: 'User',
    entityId: String(user._id),
    summary: isNew ? `New account created via Google (${user.role})` : 'User signed in',
  });

  return ok(
    res,
    { user: serializeUser(user), needsStudentId: user.role === 'student' && !user.studentId, isNewAccount: isNew },
    undefined,
    isNew ? 201 : 200,
  );
}

export async function me(req: Request, res: Response) {
  const user = req.user!;
  return ok(res, { user: serializeUser(user), needsStudentId: user.role === 'student' && !user.studentId });
}

export async function logout(req: Request, res: Response) {
  clearSessionCookie(res);
  return ok(res, { loggedOut: true });
}

/**
 * Student submits their Student ID. Google login alone never proves ID ownership:
 *  - roster configured + match -> verified automatically
 *  - otherwise                 -> pending for administrator/DRRMO approval
 */
export async function submitStudentId(req: Request, res: Response) {
  const user = req.user!;
  if (user.role !== 'student') throw ApiError.forbidden('Only student accounts have a Student ID');
  if (user.verificationStatus === 'verified') {
    throw ApiError.conflict('Your Student ID is already verified. Contact the administrator to change it.');
  }
  const { studentId } = parse(studentIdSchema, req.body);

  const taken = await User.exists({ studentId, _id: { $ne: user._id } });
  if (taken) throw ApiError.conflict('This Student ID is already registered to another account.');

  const roster = await evaluateRoster(studentId, user.email);
  user.studentId = studentId;
  if (roster.matched) {
    user.verificationStatus = 'verified';
    user.verifiedAt = new Date();
    user.verificationNote = 'Automatically verified against the authorized student roster';
  } else {
    user.verificationStatus = 'pending';
    user.verificationNote = roster.reason ?? undefined;
  }
  await user.save();

  await logAudit(req, {
    action: roster.matched ? 'student.auto_verified' : 'student.id_submitted',
    entityType: 'User',
    entityId: String(user._id),
    summary: roster.matched ? 'Student ID verified against roster' : 'Student ID submitted, pending approval',
    metadata: { rosterConfigured: roster.configured },
  });

  return ok(res, { user: serializeUser(user), autoVerified: roster.matched });
}
