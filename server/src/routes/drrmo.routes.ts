import { Router } from 'express';
import { requireApproved, requireAuth, requirePermission } from '../middleware/auth';
import { uploadPhotos } from '../middleware/upload';
import { asyncHandler as h } from '../utils/http';
import * as d from '../controllers/drrmoController';
import * as n from '../controllers/notificationController';

const router = Router();
router.use(requireAuth, requireApproved);

router.get('/reports', requirePermission('report:view_all'), h(d.listAll));
router.get('/reports/:id', requirePermission('report:view_all'), h(d.getOne));

const review = requirePermission('report:review');
router.post('/reports/:id/review', review, h(d.review));
router.post('/reports/:id/verify', review, h(d.verify));
router.post('/reports/:id/reject', review, h(d.reject));
router.post('/reports/:id/request-info', review, h(d.requestInfo));
router.patch('/reports/:id/severity', review, h(d.severity));
router.patch('/reports/:id/unit', review, h(d.assignUnit));
router.patch('/reports/:id/status', review, h(d.changeStatus));
router.patch('/reports/:id/notes', review, h(d.notes));
router.post('/reports/:id/response-actions', review, uploadPhotos, h(d.recordResponse));
router.post('/reports/:id/resolve', review, h(d.resolve));
router.post('/reports/:id/close', review, h(d.close));
router.post('/reports/:id/publish', requirePermission('report:publish'), h(d.publish));
router.post('/reports/:id/withdraw', requirePermission('report:publish'), h(d.withdraw));

// Email delivery tracking and retry
router.get('/notifications', requirePermission('report:view_all'), h(n.listDeliveries));
router.get('/notifications/summary', requirePermission('report:view_all'), h(n.deliverySummary));
router.post('/notifications/retry-failed', review, h(n.retryFailed));
router.post('/notifications/:id/retry', review, h(n.retryOne));
export default router;
