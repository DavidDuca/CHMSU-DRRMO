import { RequestHandler } from 'express';
import { env } from '../config/env';
import { Permission, Role } from '../config/constants';
import { User } from '../models/User';
import { ApiError } from '../utils/ApiError';
import { asyncHandler } from '../utils/http';
import { verifySession } from '../services/auth/session';
import { hasPermission } from '../services/auth/permissions';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * CSRF defence for cookie auth. Cross-site pages cannot set custom headers without a CORS preflight,
 * which our strict origin allowlist rejects, so requiring this header on state-changing requests blocks CSRF.
 */
export const csrfGuard: RequestHandler = (req, _res, next) => {
  if (SAFE_METHODS.has(req.method)) return next();
  if (req.get('X-Requested-With') !== 'XMLHttpRequest') {
    return next(new ApiError(403, 'Missing or invalid CSRF header', 'CSRF_REJECTED'));
  }
  next();
};

/** Loads the current user from the session cookie. Role/status are always read from the database. */
export const requireAuth: RequestHandler = asyncHandler(async (req, _res, next) => {
  const token = req.cookies?.[env.COOKIE_NAME];
  if (!token) throw ApiError.unauthorized();
  const { sub } = verifySession(token);
  const user = await User.findById(sub);
  if (!user) throw ApiError.unauthorized('Account no longer exists');
  if (user.accountStatus !== 'active') {
    throw new ApiError(403, 'This account has been disabled. Contact the administrator.', 'ACCOUNT_DISABLED');
  }
  req.user = user;
  next();
});

/** Students must complete Student ID verification before using portal features. */
export const requireApproved: RequestHandler = (req, _res, next) => {
  const u = req.user;
  if (!u) return next(ApiError.unauthorized());
  if (u.role === 'student' && u.verificationStatus !== 'verified') {
    return next(
      new ApiError(403, 'Your account is awaiting Student ID verification.', 'ACCOUNT_PENDING', {
        verificationStatus: u.verificationStatus,
      }),
    );
  }
  next();
};

export const requireRole =
  (...roles: Role[]): RequestHandler =>
  (req, _res, next) => {
    if (!req.user) return next(ApiError.unauthorized());
    if (!roles.includes(req.user.role)) return next(ApiError.forbidden());
    next();
  };

/** Requires ALL listed permissions. */
export const requirePermission =
  (...perms: Permission[]): RequestHandler =>
  (req, _res, next) => {
    if (!req.user) return next(ApiError.unauthorized());
    if (!perms.every((p) => hasPermission(req.user!, p))) return next(ApiError.forbidden());
    next();
  };
