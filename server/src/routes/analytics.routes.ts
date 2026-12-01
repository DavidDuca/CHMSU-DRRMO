import { Router } from 'express';
import { requireApproved, requireAuth, requirePermission } from '../middleware/auth';
import { asyncHandler as h } from '../utils/http';
import * as a from '../controllers/analyticsController';

const router = Router();
router.use(requireAuth, requireApproved, requirePermission('analytics:view'));
router.get('/overview', h(a.getOverview));
router.get('/summary', h(a.getSummary));
router.get('/severity', h(a.getSeverity));
router.get('/categories', h(a.getCategory));
router.get('/buildings', h(a.getBuilding));
router.get('/status', h(a.getStatus));
router.get('/monthly', h(a.getMonthly));
router.get('/resolution', h(a.getResolution));
export default router;
