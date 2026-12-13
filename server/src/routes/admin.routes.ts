import { Router } from 'express';
import { requireApproved, requireAuth, requirePermission } from '../middleware/auth';
import { asyncHandler } from '../utils/http';
import * as c from '../controllers/catalogController';
import * as sys from '../controllers/systemController';
import {
  changeAccountStatus,
  changeRole,
  decideVerification,
  deleteUser,
  importRoster,
  listUsers,
} from '../controllers/adminUserController';

const router = Router();
router.use(requireAuth, requireApproved);

// DRRMO has limited access (approve students); admins have full user management.
router.get('/users', requirePermission('user:approve_students'), asyncHandler(listUsers));
router.patch('/users/:id/verification', requirePermission('user:approve_students'), asyncHandler(decideVerification));
router.patch('/users/:id/role', requirePermission('user:manage'), asyncHandler(changeRole));
router.delete('/users/:id', requirePermission('user:manage'), asyncHandler(deleteUser));
router.patch('/users/:id/status', requirePermission('user:manage'), asyncHandler(changeAccountStatus));
router.post('/roster', requirePermission('user:manage'), asyncHandler(importRoster));

// Locations: DRRMO is authorized. Categories and responsible units: administrators only.
const loc = requirePermission('location:manage');
const cfg = requirePermission('config:manage');
router.post('/buildings', loc, asyncHandler(c.createBuilding));
router.patch('/buildings/:id', loc, asyncHandler(c.updateBuilding));
router.delete('/buildings/:id', loc, asyncHandler(c.deleteBuilding));
router.post('/floors', loc, asyncHandler(c.createFloor));
router.patch('/floors/:id', loc, asyncHandler(c.updateFloor));
router.delete('/floors/:id', loc, asyncHandler(c.deleteFloor));
router.post('/rooms', loc, asyncHandler(c.createRoom));
router.patch('/rooms/:id', loc, asyncHandler(c.updateRoom));
router.delete('/rooms/:id', loc, asyncHandler(c.deleteRoom));
router.post('/categories', cfg, asyncHandler(c.createCategory));
router.patch('/categories/:id', cfg, asyncHandler(c.updateCategory));
router.delete('/categories/:id', cfg, asyncHandler(c.deleteCategory));
router.post('/units', cfg, asyncHandler(c.createUnit));
router.patch('/units/:id', cfg, asyncHandler(c.updateUnit));
router.delete('/units/:id', cfg, asyncHandler(c.deleteUnit));

router.get('/audit-logs', requirePermission('audit:view'), asyncHandler(sys.listAuditLogs));
router.get('/settings', cfg, asyncHandler(sys.getSettings));
router.patch('/settings', cfg, asyncHandler(sys.updateSettings));

export default router;
