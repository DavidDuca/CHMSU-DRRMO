import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { env, isTest } from '../config/env';
import { requireAuth } from '../middleware/auth';
import { asyncHandler } from '../utils/http';
import { googleLogin, logout, me, submitStudentId } from '../controllers/authController';

const authLimiter = rateLimit({
  windowMs: env.RATE_LIMIT_WINDOW_MS,
  max: env.AUTH_RATE_LIMIT_MAX,
  standardHeaders: true,
  legacyHeaders: false,
  skip: () => isTest,
  message: { success: false, error: { code: 'RATE_LIMITED', message: 'Too many attempts. Please try again later.' } },
});

const router = Router();
router.post('/google', authLimiter, asyncHandler(googleLogin));
router.get('/me', requireAuth, asyncHandler(me));
router.post('/logout', asyncHandler(logout));
router.post('/student-id', authLimiter, requireAuth, asyncHandler(submitStudentId));
export default router;
