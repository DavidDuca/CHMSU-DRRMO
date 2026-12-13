import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { env, isTest } from '../config/env';
import { requireApproved, requireAuth, requirePermission } from '../middleware/auth';
import { uploadPhoto, uploadPhotos } from '../middleware/upload';
import { asyncHandler as h } from '../utils/http';
import * as r from '../controllers/reportController';

const submitLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: env.REPORT_RATE_LIMIT_MAX,
  keyGenerator: (req) => String(req.user?._id ?? req.ip),
  skip: () => isTest,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, error: { code: 'RATE_LIMITED', message: 'You have submitted too many reports. Please try again later.' } },
});

const analyzeLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 5,
  keyGenerator: (req) => String(req.user?._id ?? req.ip),
  skip: () => isTest,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, error: { code: 'RATE_LIMITED', message: 'You have used the AI analysis limit. Please try again later.' } },
});

export const reportsRouter = Router();
reportsRouter.use(requireAuth, requireApproved);
reportsRouter.post('/', requirePermission('report:submit'), submitLimiter, uploadPhotos, h(r.submitReport));
reportsRouter.post('/analyze', requirePermission('report:submit'), analyzeLimiter, uploadPhoto, h(r.analyzeHazardPhoto));
reportsRouter.get('/mine', h(r.listMine));
reportsRouter.get('/dashboard', h(r.studentDashboard));
reportsRouter.get('/mine/:id', h(r.getMine));
reportsRouter.post('/mine/:id/info', uploadPhotos, h(r.answerInfoRequest));

export const hazardsRouter = Router();
hazardsRouter.use(requireAuth, requireApproved);
hazardsRouter.get('/', h(r.listPublished));
hazardsRouter.get('/:id', h(r.getPublished));
