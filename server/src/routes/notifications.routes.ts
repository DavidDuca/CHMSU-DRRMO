import { Router } from 'express';
import { requireApproved, requireAuth } from '../middleware/auth';
import { asyncHandler as h } from '../utils/http';
import * as n from '../controllers/notificationController';

const router = Router();
router.use(requireAuth, requireApproved);
router.get('/', h(n.listMine));
router.post('/read-all', h(n.markAllRead));
router.patch('/:id/read', h(n.markRead));
export default router;
